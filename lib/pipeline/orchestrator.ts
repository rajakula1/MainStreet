import { randomUUID } from "node:crypto";
import {
  profileKey,
  readCachedBrief,
  readLaneCache,
  readRun,
  recallRun,
  rememberRun,
  requestKey,
  writeCachedBrief,
  writeLaneCache,
  writeRun,
} from "../cache";
import { config } from "../config";
import { logEvent } from "../log";
import { hasInjection } from "../text";
import type { Brief, BriefRequest, LaneName, Profile, Source } from "../schemas";
import { runCompliance } from "./compliance";
import type { CompetitorData } from "./competitor";
import { runCompetitor } from "./competitor";
import { runDemand } from "./demand";
import type { Deps, Emit } from "./deps";
import { normalizeIntake } from "./intake";
import { SourceRegistry } from "./registry";
import { synthesize } from "./synthesize";
import { verifyBrief } from "./verify";

const emptyVerification = { confirmed: 0, unconfirmed: 0, removed: 0, conflicts: [] as string[] };

export async function orchestrate(input: BriefRequest, emit: Emit, deps: Deps) {
  const started = Date.now();
  const runId = randomUUID();
  const send: Emit = (event, data) => emit(event, { ...data, runId });
  send("trace", {
    lane: "intake",
    stage: "start",
    message: "Reading your business details",
    ts: new Date().toISOString(),
  });

  const useCache = input.useCache !== false;
  const key = requestKey(input.business, input.location, input.stage);
  if (useCache && !input.onlyLane && !input.clarification) {
    const cached = await readCachedBrief(key);
    if (cached) {
      await emitCached(send, { ...cached, id: cached.id || runId });
      send("done", { ms: Date.now() - started });
      return;
    }
  }

  let profile: Profile;
  const registry = new SourceRegistry();
  let compliance: Brief["compliance"] = [];
  let competitors: Brief["competitors"] = [];
  let observedGaps: Brief["observedGaps"] = [];
  let demand: Brief["demand"] = [];
  let laneStatus: Brief["laneStatus"] = {
    compliance: "failed",
    competitor: "failed",
    demand: "failed",
  };
  let complianceMessage: string | undefined;
  let competitorMessage: string | undefined;
  let demandMessage: string | undefined;

  if (input.onlyLane && input.briefId) {
    const previous = recallRun(input.briefId) ?? (await readRun(input.briefId));
    if (!previous) {
      send("error", { message: "That brief is no longer available. Run it again.", retryable: true });
      send("done", { ms: Date.now() - started });
      return;
    }
    profile = previous.profile;
    registry.restore(previous.sources);
    compliance = previous.compliance;
    competitors = previous.competitors;
    observedGaps = previous.observedGaps;
    demand = previous.demand;
    laneStatus = { ...previous.laneStatus };
    complianceMessage = previous.complianceMessage;
    competitorMessage = previous.competitorMessage;
    demandMessage = previous.demandMessage;
  } else {
    try {
      profile = await normalizeIntake(
        {
          business: input.business,
          location: input.location,
          stage: input.stage,
          clarification: input.clarification,
        },
        deps.complete,
      );
    } catch (error) {
      logEvent({
        runId,
        stage: "intake",
        error: error instanceof Error ? error.message : "intake failed",
      });
      send("error", { message: intakeFailureMessage(error), retryable: true });
      send("done", { ms: Date.now() - started });
      return;
    }
    logEvent({
      runId,
      stage: "intake",
      category: profile.businessCategory,
      city: profile.city,
      confidence: profile.confidence,
    });
    if (profile.confidence === "low") {
      send("needs_clarification", {
        question:
          profile.clarificationQuestion || "Which city and state should I use for this business?",
      });
      send("done", { ms: Date.now() - started });
      return;
    }
  }

  const lanes: LaneName[] = input.onlyLane
    ? [input.onlyLane]
    : ["compliance", "competitor", "demand"];
  const pKey = profileKey(profile);
  const filled = new Set<LaneName>();

  if (useCache && !input.onlyLane) {
    for (const lane of lanes) {
      const cached = await readLaneCache(pKey, lane);
      if (!cached) continue;
      filled.add(lane);
      registry.adopt(cached.sources);
      if (lane === "compliance") {
        compliance = cached.data as Brief["compliance"];
        complianceMessage = cached.message;
      } else if (lane === "competitor") {
        const data = cached.data as CompetitorData;
        competitors = data.competitors;
        observedGaps = data.observedGaps;
        competitorMessage = cached.message;
      } else {
        demand = cached.data as Brief["demand"];
        demandMessage = cached.message;
      }
      laneStatus[lane] = cached.status;
      send("trace", {
        lane,
        stage: "cache",
        message: `Using cached ${lane} result`,
        ts: new Date().toISOString(),
      });
      send("lane_result", {
        lane,
        status: cached.status,
        data: cached.data,
        message: cached.message,
      });
    }
  }

  const live = lanes.filter((lane) => !filled.has(lane));

  const results = await Promise.allSettled(
    live.map(async (lane) => {
      const result = await runLane(lane, {
        profile,
        registry,
        emit: send,
        deps,
        timeoutMs: config.laneTimeoutMs,
        runId,
      });
      laneStatus[lane] = result.status;
      if (lane === "compliance") {
        compliance = result.data as Brief["compliance"];
        complianceMessage = result.message;
      } else if (lane === "competitor") {
        const data = result.data as CompetitorData;
        competitors = data.competitors;
        observedGaps = data.observedGaps;
        competitorMessage = result.message;
      } else {
        demand = result.data as Brief["demand"];
        demandMessage = result.message;
      }
      send("lane_result", {
        lane,
        status: result.status,
        data: result.data,
        message: result.message,
      });
      if (result.status === "failed") {
        send("error", { lane, message: result.message ?? "Lane failed", retryable: true });
      }
      if (result.status !== "failed") {
        await writeLaneCache(pKey, lane, {
          status: result.status,
          data: result.data,
          sources: citedSources(result.data, registry),
          message: result.message,
        });
      }
      return result;
    }),
  );

  for (const result of results) {
    if (result.status === "rejected") {
      logEvent({
        runId,
        stage: "lane",
        error: result.reason instanceof Error ? result.reason.message : "lane rejected",
      });
    }
  }
  flagInjections(registry, send);

  const base: Brief = {
    id: input.briefId && input.onlyLane ? input.briefId : runId,
    generatedAt: new Date().toISOString(),
    fromCache: false,
    profile,
    compliance,
    complianceMessage,
    competitors,
    observedGaps,
    competitorMessage,
    demand,
    demandMessage,
    gap: { text: "", sourceIds: [] },
    actions: [],
    sources: registry.all(),
    laneStatus,
    verification: emptyVerification,
  };

  let brief = base;
  try {
    send("trace", {
      lane: "synth",
      stage: "analyze",
      message: "Writing the action plan",
      ts: new Date().toISOString(),
    });
    const synth = await synthesize(profile, base, registry, deps.complete);
    brief = { ...base, headline: synth.headline, gap: synth.gap, actions: synth.actions };
    brief = await verifyBrief(brief, registry, deps.complete, (ready) => {
      send("brief", { brief: { ...ready, sources: registry.all() } });
    });
  } catch (error) {
    logEvent({
      runId,
      stage: "synth",
      error: error instanceof Error ? error.message : "synth failed",
    });
    brief = {
      ...base,
      summarySkipped: true,
      gap: {
        text: "Lane results are ready, but the summary could not be written.",
        sourceIds: [],
      },
      verification: {
        ...emptyVerification,
        conflicts: ["Summary was skipped because synthesis failed."],
      },
    };
    send("error", {
      message: "Showing lane results without a synthesized summary.",
      retryable: true,
    });
  }

  brief.sources = registry.all();
  rememberRun(brief);
  await writeRun(brief);
  if (!input.onlyLane) await writeCachedBrief(key, brief);
  send("brief", { brief });
  send("done", { ms: Date.now() - started });
  logEvent({
    runId,
    stage: "done",
    ms: Date.now() - started,
    confirmed: brief.verification.confirmed,
    removed: brief.verification.removed,
    category: profile.businessCategory,
    city: profile.city,
  });
}

function intakeFailureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (/workspace/i.test(message)) {
    return "This Claude key is not tied to a workspace. Add ANTHROPIC_WORKSPACE_ID from the Claude console (it starts with wrkspc_) to .env.local, then restart the dev server.";
  }
  return "Could not read the business details.";
}

function citedSources(data: unknown, registry: SourceRegistry): Source[] {
  const ids = new Set<string>();
  const walk = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.sourceIds)) {
      for (const id of record.sourceIds) {
        if (typeof id === "string") ids.add(id);
      }
    }
    for (const child of Object.values(record)) walk(child);
  };
  walk(data);
  return registry.all().filter((source) => ids.has(source.id));
}

async function emitCached(send: Emit, brief: Brief) {
  rememberRun(brief);
  send("trace", {
    lane: "intake",
    stage: "cache",
    message: `Cached result from ${brief.generatedAt}`,
    ts: new Date().toISOString(),
  });
  send("lane_result", {
    lane: "compliance",
    status: brief.laneStatus.compliance,
    data: brief.compliance,
    message: brief.complianceMessage,
  });
  send("lane_result", {
    lane: "competitor",
    status: brief.laneStatus.competitor,
    data: { competitors: brief.competitors, observedGaps: brief.observedGaps },
    message: brief.competitorMessage,
  });
  send("lane_result", {
    lane: "demand",
    status: brief.laneStatus.demand,
    data: brief.demand,
    message: brief.demandMessage,
  });
  send("brief", { brief });
}

function flagInjections(registry: SourceRegistry, send: Emit) {
  for (const source of registry.all()) {
    if (!hasInjection(source.text)) continue;
    send("trace", {
      lane: "verify",
      stage: "injection",
      message: `Ignored instruction-like text in ${source.id}`,
      ts: new Date().toISOString(),
    });
  }
}

async function runLane(
  lane: LaneName,
  args: {
    profile: Profile;
    registry: SourceRegistry;
    emit: Emit;
    deps: Deps;
    timeoutMs: number;
    runId: string;
  },
) {
  if (lane === "compliance") return runCompliance(args);
  if (lane === "competitor") return runCompetitor(args);
  return runDemand(args);
}

export function defaultDeps(): Deps {
  return {
    search: async (query, options) => {
      const tavily = await import("../clients/tavily");
      return tavily.search(query, options ?? {});
    },
    extract: async (urls, options) => {
      const tavily = await import("../clients/tavily");
      return tavily.extract(urls, options ?? {});
    },
    complete: async (args) => {
      const claude = await import("../clients/claude");
      return claude.completeTool(args);
    },
  };
}
