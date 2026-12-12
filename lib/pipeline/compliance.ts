import { isAggregator, officialHostsFor } from "../domains";
import { COMPLIANCE_SYSTEM } from "../prompts/lanes";
import { complianceOutputSchema } from "../schemas";
import type { ComplianceStep, Profile } from "../schemas";
import { logEvent } from "../log";
import type { Deps, Emit, LaneResult } from "./deps";
import { withTimeout } from "./deps";
import { formatSources, profileBlock } from "./format";
import type { SourceRegistry } from "./registry";
import { sanitizeCompliance } from "./verify";

const HINTS = ["fee", "permit", "form", "license", "application", "step"];

export async function runCompliance(args: {
  profile: Profile;
  registry: SourceRegistry;
  emit: Emit;
  deps: Deps;
  timeoutMs: number;
  runId: string;
}): Promise<LaneResult<ComplianceStep[]>> {
  const bucket: { steps: ComplianceStep[]; stages: number } = { steps: [], stages: 0 };
  try {
    return await withTimeout(
      (signal) => work(args, bucket, signal),
      args.timeoutMs,
      () => ({
        status: bucket.stages > 0 ? "partial" : "failed",
        data: bucket.steps,
        message:
          bucket.stages > 0
            ? "Compliance lane timed out after partial results"
            : "Compliance lane timed out",
        retryable: true,
      }),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Compliance lane failed";
    logEvent({ runId: args.runId, stage: "compliance", error: message });
    return {
      status: bucket.stages > 0 ? "partial" : "failed",
      data: bucket.steps,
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
  bucket: { steps: ComplianceStep[]; stages: number },
  signal: AbortSignal,
): Promise<LaneResult<ComplianceStep[]>> {
  const { profile, registry, emit, deps } = args;
  const seen = new Set(registry.all().map((source) => source.id));
  const mine = () => registry.all().filter((source) => !seen.has(source.id));
  const retrievedAt = new Date().toISOString();
  emit("trace", {
    lane: "compliance",
    stage: "search",
    message: "Searching official city pages",
    ts: retrievedAt,
  });
  const preset = officialHostsFor(profile.city, profile.state);
  const openSearch = deps.search(
    `${profile.city} ${profile.state} business license requirements ${profile.businessCategory}`,
    {
      searchDepth: preset.length > 0 ? "basic" : "advanced",
      topic: "general",
      maxResults: 6,
      ...(preset.length > 0
        ? { includeDomains: preset, includeDomainsMode: "prefer" as const }
        : {}),
    },
  );
  const officialSearch = preset.length
    ? deps
        .search(`${profile.businessCategory} permit fees application ${profile.city}`, {
          searchDepth: "basic",
          topic: "general",
          maxResults: 4,
          includeDomains: preset,
          includeDomainsMode: "restrict",
        })
        .catch((error: unknown) => {
          logEvent({
            runId: args.runId,
            stage: "compliance.search",
            error: error instanceof Error ? error.message : "search failed",
          });
          return [];
        })
    : Promise.resolve([]);
  const [discovery, officialHits] = await Promise.all([openSearch, officialSearch]);
  if (signal.aborted) throw new Error("aborted");
  for (const hit of [...discovery, ...officialHits]) registry.addHit(hit, retrievedAt);
  bucket.stages = 1;

  const hosts = preset.length > 0 ? [] : topOfficialHosts(mine());
  if (hosts.length > 0) {
    emit("trace", {
      lane: "compliance",
      stage: "search",
      message: `Restricting search to ${hosts.join(", ")}`,
      ts: new Date().toISOString(),
    });
    const queries = [
      `${profile.businessCategory} permit fees application`,
      `${profile.county || profile.city} county health department ${profile.businessCategory} permit`,
      `${profile.state} ${profile.businessCategory} registration license`,
    ];
    await Promise.all(
      queries.map(async (query) => {
        try {
          const hits = await deps.search(query, {
            searchDepth: "basic",
            topic: "general",
            maxResults: 4,
            includeDomains: hosts,
            includeDomainsMode: "restrict",
          });
          for (const hit of hits) registry.addHit(hit, retrievedAt);
        } catch (error) {
          logEvent({
            runId: args.runId,
            stage: "compliance.search",
            error: error instanceof Error ? error.message : "search failed",
          });
        }
      }),
    );
  }
  if (signal.aborted) throw new Error("aborted");
  bucket.stages = 2;

  const official = mine()
    .filter((source) => source.domainType === "official")
    .sort((a, b) => score(b) - score(a))
    .slice(0, 3);
  if (official.length > 0) {
    emit("trace", {
      lane: "compliance",
      stage: "extract",
      message: "Reading official permit pages",
      ts: new Date().toISOString(),
    });
    try {
      const pages = await deps.extract(
        official.map((source) => source.url),
        { query: `${profile.businessCategory} permit fees application steps` },
      );
      for (const page of pages) registry.replaceText(page.url, page.title, page.text);
    } catch (error) {
      logEvent({
        runId: args.runId,
        stage: "compliance.extract",
        error: error instanceof Error ? error.message : "extract failed",
      });
    }
  }
  if (signal.aborted) throw new Error("aborted");
  bucket.stages = 3;

  const sources = mine().filter((source) => source.domainType === "official");
  const fallback = mine().filter((source) => !isAggregator(source.host)).slice(0, 5);
  const packet = sources.length > 0 ? sources : fallback;
  if (packet.length === 0) {
    return {
      status: "partial",
      data: [],
      message: "Could not confirm official requirements. No public pages were retrieved.",
      retryable: true,
    };
  }

  emit("trace", {
    lane: "compliance",
    stage: "analyze",
    message: "Checking license and permit steps",
    ts: new Date().toISOString(),
  });
  const output = await deps.complete({
    toolName: "emit_compliance",
    schema: complianceOutputSchema,
    system: COMPLIANCE_SYSTEM,
    user: `${profileBlock(profile)}\n\n${formatSources(packet)}`,
    maxTokens: 2500,
  });
  const sanitized = sanitizeCompliance(output.steps, registry);
  bucket.steps = sanitized.steps;
  const noOfficial = sources.length === 0;
  return {
    status: noOfficial ? "partial" : "ok",
    data: sanitized.steps,
    message: noOfficial
      ? "Could not confirm official requirements. These notes are general and not confirmed."
      : undefined,
  };
}

function topOfficialHosts(sources: ReturnType<SourceRegistry["all"]>): string[] {
  const counts = new Map<string, number>();
  for (const source of sources) {
    if (source.domainType !== "official") continue;
    counts.set(source.host, (counts.get(source.host) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([host]) => host);
}

function score(source: { title: string; text: string }) {
  const blob = `${source.title} ${source.text}`.toLowerCase();
  return HINTS.reduce((n, hint) => n + (blob.includes(hint) ? 1 : 0), 0);
}
