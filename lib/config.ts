export const config = {
  modelId: process.env.MODEL_ID || "claude-opus-5-5",
  tavilyFeatures: "search, extract",
  laneTimeoutMs: Number(process.env.LANE_TIMEOUT_MS || 35000),
  tavilyTimeoutMs: Number(process.env.TAVILY_TIMEOUT_MS || 12000),
  demoCache: process.env.DEMO_CACHE === "1",
  maxInputChars: 300,
  workspaceId: process.env.ANTHROPIC_WORKSPACE_ID || "",
};

export const DEMO_SCENARIOS = [
  {
    id: "A",
    label: "Cafe, East Austin",
    business: "cafe",
    location: "East Austin, Austin, TX",
    stage: "opening",
  },
  {
    id: "B",
    label: "Food truck, Deep Ellum",
    business: "food truck",
    location: "Deep Ellum, Dallas, TX",
    stage: "opening",
  },
  {
    id: "C",
    label: "Boutique retail, East Austin",
    business: "boutique retail",
    location: "East Austin, Austin, TX",
    stage: "opening",
  },
] as const;

export type Stage = "opening" | "existing";
