"use client";

import { useEffect, useState } from "react";
import { ActionPlan } from "@/components/ActionPlan";
import { AgentTrace } from "@/components/AgentTrace";
import { DisclaimerBanner } from "@/components/DisclaimerBanner";
import { IntakeForm } from "@/components/IntakeForm";
import { LaneCard } from "@/components/LaneCard";
import { SourcePanel } from "@/components/SourcePanel";
import { VerificationBadge } from "@/components/VerificationBadge";
import { VoiceControls } from "@/components/VoiceControls";
import type { Brief, LaneName } from "@/lib/schemas";
import { briefToPlainText } from "@/lib/text";

type Phase = "idle" | "running" | "partial" | "complete" | "error";
type LaneUi = "waiting" | "working" | "ok" | "partial" | "failed";

type TraceItem = { id: string; message: string };
type Health = {
  anthropic: boolean;
  tavily: boolean;
  modelId: string;
  workspace: boolean;
  tavilyFeatures?: string;
};

const EMPTY_LANES: Record<LaneName, LaneUi> = {
  compliance: "waiting",
  competitor: "waiting",
  demand: "waiting",
};

export function CopilotApp() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [health, setHealth] = useState<Health | null>(null);
  const [traces, setTraces] = useState<TraceItem[]>([]);
  const [lanes, setLanes] = useState(EMPTY_LANES);
  const [laneData, setLaneData] = useState<Record<string, unknown>>({});
  const [laneMessage, setLaneMessage] = useState<Record<string, string | undefined>>({});
  const [brief, setBrief] = useState<Brief | null>(null);
  const [question, setQuestion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeSource, setActiveSource] = useState<string | null>(null);
  const [form, setForm] = useState({
    business: "cafe",
    location: "East Austin, Austin, TX",
    stage: "opening" as "opening" | "existing",
  });
  const [lang, setLang] = useState("en-US");
  const [answer, setAnswer] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((response) => response.json())
      .then((body: Health) => setHealth(body))
      .catch(() => setHealth(null));
  }, []);

  function openSource(id: string) {
    setActiveSource(id);
    document.getElementById(`source-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function run(extra: Record<string, unknown> = {}) {
    setPhase("running");
    setError(null);
    setQuestion(null);
    setAnswer(null);
    setBrief(null);
    setTraces([]);
    setLanes({ compliance: "waiting", competitor: "waiting", demand: "waiting" });
    setLaneData({});
    setLaneMessage({});
    const onlyLane = extra.onlyLane as LaneName | undefined;
    if (onlyLane) {
      setLanes((current) => ({ ...current, [onlyLane]: "working" }));
    }

    let runId = "";
    let gotTerminal = false;
    try {
      const response = await fetch("/api/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, lang, ...extra }),
      });
      if (!response.ok || !response.body) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message || "The request was rejected.");
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const parsed = takeEvents(buffer);
        buffer = parsed.rest;
        for (const event of parsed.events) {
          if (typeof event.data.runId === "string") runId = event.data.runId;
          gotTerminal = applyEvent(event, gotTerminal) || gotTerminal;
        }
      }
    } catch (err) {
      if (!gotTerminal && runId) {
        const recovered = await recover(runId);
        if (recovered) return;
      }
      setPhase("error");
      setError(err instanceof Error ? err.message : "The connection dropped.");
    }
  }

  function applyEvent(
    event: { event: string; data: Record<string, unknown> },
    gotTerminal: boolean,
  ) {
    if (event.event === "trace") {
      const message = String(event.data.message ?? "");
      const lane = event.data.lane;
      if (lane === "compliance" || lane === "competitor" || lane === "demand") {
        setLanes((current) =>
          current[lane] === "waiting" || current[lane] === "working"
            ? { ...current, [lane]: "working" }
            : current,
        );
      }
      setTraces((current) => [...current, { id: `${current.length}-${message}`, message }]);
    }
    if (event.event === "needs_clarification") {
      setQuestion(String(event.data.question ?? "Which city and state should I use?"));
      setPhase("idle");
      return true;
    }
    if (event.event === "lane_result") {
      const lane = String(event.data.lane) as LaneName;
      const status = event.data.status;
      if (status === "ok" || status === "partial" || status === "failed") {
        setLanes((current) => ({ ...current, [lane]: status }));
      }
      setLaneData((current) => ({ ...current, [lane]: event.data.data }));
      setLaneMessage((current) => ({
        ...current,
        [lane]: typeof event.data.message === "string" ? event.data.message : undefined,
      }));
    }
    if (event.event === "brief") {
      const next = (event.data.brief ?? null) as Brief | null;
      setBrief(next);
      const failed = next
        ? Object.values(next.laneStatus).some((status) => status !== "ok")
        : false;
      setPhase(failed || next?.summarySkipped ? "partial" : "complete");
      return true;
    }
    if (event.event === "error" && !event.data.lane) {
      setError(String(event.data.message ?? "Something went wrong."));
      setPhase("error");
    }
    if (event.event === "done" && !gotTerminal) {
      setPhase((current) => (current === "running" ? "complete" : current));
      return true;
    }
    return gotTerminal;
  }

  async function recover(runId: string) {
    const response = await fetch(`/api/brief?id=${encodeURIComponent(runId)}`);
    if (!response.ok) return false;
    const body = (await response.json()) as { brief?: Brief };
    if (!body.brief) return false;
    setBrief(body.brief);
    setPhase("partial");
    setError("Reconnected and loaded the saved brief.");
    return true;
  }

  async function ask(text: string) {
    if (!brief) return null;
    const response = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brief, question: text, lang }),
    });
    const body = (await response.json()) as {
      answer?: string;
      spokenText?: string;
      message?: string;
      sourceIds?: string[];
    };
    if (!response.ok) throw new Error(body.message || "Could not answer.");
    setAnswer(body.answer ?? "");
    return { answer: body.answer ?? "", spokenText: body.spokenText ?? "" };
  }

  const keysReady = health ? health.anthropic && health.tavily : true;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium tracking-wide text-amber-900">Main Street</p>
          <h1 className="text-3xl font-semibold tracking-tight">Co-pilot</h1>
          <p className="mt-1 max-w-xl text-sm text-stone-600">
            A sourced opening brief: permits, nearby competitors, and what is happening on the block.
          </p>
        </div>
        {health && (
          <div className="text-right text-xs leading-5 text-stone-500">
            <p>Model {health.modelId}</p>
            <p>Tavily {health.tavilyFeatures ?? "search, extract"}</p>
          </div>
        )}
      </header>

      {!keysReady && (
        <p className="rounded-md border border-amber-700 bg-amber-50 px-3 py-2 text-sm text-amber-950" role="status">
          Add ANTHROPIC_API_KEY and TAVILY_API_KEY to .env.local, then restart the dev server.
        </p>
      )}
      {health?.anthropic && !health.workspace && (
        <p className="rounded-md border border-amber-700 bg-amber-50 px-3 py-2 text-sm text-amber-950" role="status">
          This Claude key needs a workspace. Add ANTHROPIC_WORKSPACE_ID (it starts with wrkspc_) to .env.local and restart the dev server.
        </p>
      )}

      <IntakeForm
        business={form.business}
        location={form.location}
        stage={form.stage}
        disabled={phase === "running"}
        onChange={setForm}
        onSubmit={() => run({ useCache: true })}
      />

      {question && (
        <form
          className="flex flex-col gap-2 rounded-md border border-stone-300 bg-white p-3"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const clarification = String(data.get("clarification") ?? "").trim();
            if (clarification) void run({ clarification, useCache: false });
          }}
        >
          <label htmlFor="clarification" className="text-sm font-medium">
            {question}
          </label>
          <div className="flex gap-2">
            <input
              id="clarification"
              name="clarification"
              maxLength={300}
              className="flex-1 rounded-md border border-stone-300 px-3 py-2"
              required
            />
            <button className="rounded-md bg-stone-900 px-3 py-2 text-sm text-stone-50" type="submit">
              Continue
            </button>
          </div>
        </form>
      )}

      {error && (
        <p className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900" role="alert">
          {error}
        </p>
      )}

      <AgentTrace items={traces} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-3">
            <LaneCard
              title="Compliance"
              lane="compliance"
              state={phase === "idle" ? "waiting" : lanes.compliance}
              message={laneMessage.compliance ?? brief?.complianceMessage}
              canRetry={Boolean(brief)}
              onRetry={() => run({ onlyLane: "compliance", briefId: brief?.id, useCache: false })}
              onOpen={openSource}
              steps={Array.isArray(laneData.compliance) ? laneData.compliance : brief?.compliance}
            />
            <LaneCard
              title="Competitors"
              lane="competitor"
              state={phase === "idle" ? "waiting" : lanes.competitor}
              message={laneMessage.competitor ?? brief?.competitorMessage}
              canRetry={Boolean(brief)}
              onRetry={() => run({ onlyLane: "competitor", briefId: brief?.id, useCache: false })}
              onOpen={openSource}
              competitors={competitorPayload(laneData.competitor, brief)}
              gaps={gapPayload(laneData.competitor, brief)}
            />
            <LaneCard
              title="Demand"
              lane="demand"
              state={phase === "idle" ? "waiting" : lanes.demand}
              message={laneMessage.demand ?? brief?.demandMessage}
              canRetry={Boolean(brief)}
              onRetry={() => run({ onlyLane: "demand", briefId: brief?.id, useCache: false })}
              onOpen={openSource}
              demand={Array.isArray(laneData.demand) ? laneData.demand : brief?.demand}
            />
          </div>

          {brief && (
            <>
              {brief.fromCache && (
                <p className="text-sm font-medium text-amber-900">
                  Cached result from {new Date(brief.generatedAt).toLocaleString()}
                </p>
              )}
              <VerificationBadge verification={brief.verification} />
              <ActionPlan brief={brief} onOpen={openSource} />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="rounded-md border border-stone-400 px-3 py-2 text-sm"
                  onClick={() => navigator.clipboard.writeText(briefToPlainText(brief))}
                >
                  Copy brief
                </button>
                <label className="flex items-center gap-2 text-sm">
                  Language
                  <select
                    className="rounded-md border border-stone-300 bg-white px-2 py-2"
                    value={lang}
                    onChange={(event) => setLang(event.target.value)}
                  >
                    <option value="en-US">English</option>
                    <option value="es-US">Spanish, machine translated</option>
                  </select>
                </label>
              </div>
              <form
                className="flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  const text = String(data.get("question") ?? "").trim();
                  if (text) void ask(text);
                  event.currentTarget.reset();
                }}
              >
                <label className="sr-only" htmlFor="question">
                  Ask about this brief
                </label>
                <input
                  id="question"
                  name="question"
                  maxLength={300}
                  placeholder="Ask about this brief"
                  className="flex-1 rounded-md border border-stone-300 px-3 py-2"
                />
                <button className="rounded-md bg-stone-900 px-3 py-2 text-sm text-stone-50" type="submit">
                  Ask
                </button>
              </form>
              {answer && <p className="text-sm text-stone-800">{answer}</p>}
              <VoiceControls onAsk={ask} />
            </>
          )}
        </div>
        <SourcePanel
          sources={brief?.sources ?? []}
          activeId={activeSource}
          onOpen={openSource}
        />
      </div>
      <DisclaimerBanner />
    </div>
  );
}

function competitorPayload(data: unknown, brief: Brief | null) {
  if (data && typeof data === "object" && "competitors" in data) {
    return (data as { competitors: Brief["competitors"] }).competitors;
  }
  return brief?.competitors;
}

function gapPayload(data: unknown, brief: Brief | null) {
  if (data && typeof data === "object" && "observedGaps" in data) {
    return (data as { observedGaps: Brief["observedGaps"] }).observedGaps;
  }
  return brief?.observedGaps;
}

function takeEvents(buffer: string) {
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";
  const events: Array<{ event: string; data: Record<string, unknown> }> = [];
  for (const part of parts) {
    let event = "message";
    const lines: string[] = [];
    for (const line of part.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) lines.push(line.slice(5).trim());
    }
    if (!lines.length) continue;
    try {
      events.push({ event, data: JSON.parse(lines.join("\n")) as Record<string, unknown> });
    } catch {
      events.push({ event, data: {} });
    }
  }
  return { events, rest };
}
