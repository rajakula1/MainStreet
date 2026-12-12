import { logEvent } from "../log";
import { DEMAND_SYSTEM } from "../prompts/lanes";
import { demandOutputSchema } from "../schemas";
import type { DemandItem, Profile } from "../schemas";
import type { Deps, Emit, LaneResult } from "./deps";
import { withTimeout } from "./deps";
import { formatSources, profileBlock } from "./format";
import type { SourceRegistry } from "./registry";
import { sanitizeDemand } from "./verify";

export async function runDemand(args: {
  profile: Profile;
  registry: SourceRegistry;
  emit: Emit;
  deps: Deps;
  timeoutMs: number;
  runId: string;
}): Promise<LaneResult<DemandItem[]>> {
  const bucket: { items: DemandItem[]; stages: number } = { items: [], stages: 0 };
  try {
    return await withTimeout(
      (signal) => work(args, bucket, signal),
      args.timeoutMs,
      () => ({
        status: bucket.stages > 0 ? "partial" : "failed",
        data: bucket.items,
        message:
          bucket.stages > 0
            ? "Demand lane timed out after partial results"
            : "Demand lane timed out",
        retryable: true,
      }),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Demand lane failed";
    logEvent({ runId: args.runId, stage: "demand", error: message });
    return {
      status: bucket.stages > 0 ? "partial" : "failed",
      data: bucket.items,
      message,
      retryable: true,
    };
  }
}

async function work(
  args: {
    profile: Profile;
    registry: SourceRegistry;
    emit: Emit;
    deps: Deps;
    runId: string;
  },
  bucket: { items: DemandItem[]; stages: number },
  signal: AbortSignal,
): Promise<LaneResult<DemandItem[]>> {
  const { profile, registry, emit, deps } = args;
  const seen = new Set(registry.all().map((source) => source.id));
  const mine = () => registry.all().filter((source) => !seen.has(source.id));
  const place = `${profile.neighborhood ?? ""} ${profile.city}`.trim();
  const retrievedAt = new Date().toISOString();
  emit("trace", {
    lane: "demand",
    stage: "search",
    message: "Searching local news for events and closures",
    ts: retrievedAt,
  });
  const queries: Array<{ query: string; timeRange: "month" | "week" }> = [
    { query: `${place} events`, timeRange: "month" },
    { query: `${place} road closure construction`, timeRange: "week" },
    { query: `${profile.city} new development ${profile.neighborhood ?? ""}`.trim(), timeRange: "month" },
  ];
  const settled = await Promise.allSettled(
    queries.map((item) =>
      deps.search(item.query, {
        searchDepth: "basic",
        topic: "news",
        timeRange: item.timeRange,
        maxResults: 6,
      }),
    ),
  );
  if (signal.aborted) throw new Error("aborted");
  const hits = settled.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
  if (hits.length === 0 && settled.every((result) => result.status === "rejected")) {
    throw new Error("Demand search failed");
  }
  for (const hit of hits) registry.addHit(hit, retrievedAt);
  bucket.stages = 1;

  const sources = mine().filter((source) => source.domainType === "news").slice(0, 8);
  const packet = sources.length > 0 ? sources : mine().slice(0, 6);
  if (packet.length === 0) {
    return {
      status: "partial",
      data: [],
      message: "No dated local items were found.",
    };
  }
  emit("trace", {
    lane: "demand",
    stage: "analyze",
    message: "Classifying local demand signals",
    ts: new Date().toISOString(),
  });
  const output = await deps.complete({
    toolName: "emit_demand",
    schema: demandOutputSchema,
    system: DEMAND_SYSTEM,
    user: `${profileBlock(profile)}\n\n${formatSources(packet)}`,
    maxTokens: 2500,
  });
  const sanitized = sanitizeDemand(output.items, registry);
  bucket.items = sanitized.items;
  bucket.stages = 2;
  return {
    status: sanitized.items.length > 0 ? "ok" : "partial",
    data: sanitized.items,
    message: sanitized.items.length === 0 ? "No dated local items were found in the last 30 days." : undefined,
  };
}
