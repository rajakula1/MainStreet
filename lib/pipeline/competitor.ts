import { isAggregator } from "../domains";
import { logEvent } from "../log";
import { COMPETITOR_SYSTEM } from "../prompts/lanes";
import { competitorOutputSchema } from "../schemas";
import type { Claim, Competitor, Profile } from "../schemas";
import type { Deps, Emit, LaneResult } from "./deps";
import { withTimeout } from "./deps";
import { formatSources, profileBlock } from "./format";
import type { SourceRegistry } from "./registry";
import { sanitizeClaim, sanitizeCompetitors } from "./verify";

export type CompetitorData = { competitors: Competitor[]; observedGaps: Claim[] };

export async function runCompetitor(args: {
  profile: Profile;
  registry: SourceRegistry;
  emit: Emit;
  deps: Deps;
  timeoutMs: number;
  runId: string;
}): Promise<LaneResult<CompetitorData>> {
  const bucket: { data: CompetitorData; stages: number } = {
    data: { competitors: [], observedGaps: [] },
    stages: 0,
  };
  try {
    return await withTimeout(
      (signal) => work(args, bucket, signal),
      args.timeoutMs,
      () => ({
        status: bucket.stages > 0 ? "partial" : "failed",
        data: bucket.data,
        message:
          bucket.stages > 0
            ? "Competitor lane timed out after partial results"
            : "Competitor lane timed out",
        retryable: true,
      }),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Competitor lane failed";
    logEvent({ runId: args.runId, stage: "competitor", error: message });
    return {
      status: bucket.stages > 0 ? "partial" : "failed",
      data: bucket.data,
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
  bucket: { data: CompetitorData; stages: number },
  signal: AbortSignal,
): Promise<LaneResult<CompetitorData>> {
  const { profile, registry, emit, deps } = args;
  const seen = new Set(registry.all().map((source) => source.id));
  const mine = () => registry.all().filter((source) => !seen.has(source.id));
  const place = `${profile.neighborhood ?? ""} ${profile.city}`.trim();
  const retrievedAt = new Date().toISOString();
  emit("trace", {
    lane: "competitor",
    stage: "search",
    message: "Searching nearby businesses",
    ts: retrievedAt,
  });
  const queries: Array<{ query: string; topic: "general" | "news" }> = [
    { query: `${profile.businessCategory} near ${place}`, topic: "general" },
    { query: `${profile.businessCategory} ${place} menu prices`, topic: "general" },
    { query: `new ${profile.businessCategory} opening ${place}`, topic: "news" },
  ];
  const settled = await Promise.allSettled(
    queries.map((item) =>
      deps.search(item.query, { searchDepth: "basic", topic: item.topic, maxResults: 8 }),
    ),
  );
  if (signal.aborted) throw new Error("aborted");
  const hits = settled.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
  if (hits.length === 0 && settled.every((result) => result.status === "rejected")) {
    throw new Error("Competitor search failed");
  }
  for (const hit of hits) registry.addHit(hit, retrievedAt);
  bucket.stages = 1;

  const businessUrls = uniqueBusinessUrls(mine()).slice(0, 4);
  if (businessUrls.length > 0) {
    emit("trace", {
      lane: "competitor",
      stage: "extract",
      message: "Reading business sites for offer and price",
      ts: new Date().toISOString(),
    });
    try {
      const pages = await deps.extract(businessUrls, {
        query: `${profile.businessCategory} offer prices hours promotions`,
      });
      for (const page of pages) registry.replaceText(page.url, page.title, page.text);
    } catch (error) {
      logEvent({
        runId: args.runId,
        stage: "competitor.extract",
        error: error instanceof Error ? error.message : "extract failed",
      });
    }
  }
  if (signal.aborted) throw new Error("aborted");
  bucket.stages = 2;

  const sources = mine()
    .filter((source) => source.domainType === "business" || source.domainType === "news")
    .slice(0, 8);
  if (sources.length === 0) {
    return {
      status: "partial",
      data: { competitors: [], observedGaps: [] },
      message: "Limited public data for this neighborhood.",
    };
  }
  emit("trace", {
    lane: "competitor",
    stage: "analyze",
    message: "Comparing nearby offers",
    ts: new Date().toISOString(),
  });
  const output = await deps.complete({
    toolName: "emit_competitors",
    schema: competitorOutputSchema,
    system: COMPETITOR_SYSTEM,
    user: `${profileBlock(profile)}\n\n${formatSources(sources)}`,
    maxTokens: 2500,
  });
  const competitors = sanitizeCompetitors(output.competitors, registry);
  const gaps = output.gaps.flatMap((gap) => {
    const checked = sanitizeClaim(gap, registry);
    return checked.value ? [checked.value] : [];
  });
  const data = { competitors: competitors.competitors, observedGaps: gaps };
  bucket.data = data;
  const limited = data.competitors.length < 5;
  return {
    status: limited ? "partial" : "ok",
    data,
    message: limited
      ? "Limited public data for this neighborhood. Showing businesses with their own sites."
      : undefined,
  };
}

function uniqueBusinessUrls(sources: ReturnType<SourceRegistry["all"]>): string[] {
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const source of sources) {
    if (source.domainType !== "business") continue;
    if (isAggregator(source.host)) continue;
    if (seen.has(source.host)) continue;
    seen.add(source.host);
    urls.push(source.url);
  }
  return urls;
}
