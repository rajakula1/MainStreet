import { existsSync, readFileSync } from "node:fs";
import { DEMO_SCENARIOS } from "../lib/config";
import { defaultDeps, orchestrate } from "../lib/pipeline/orchestrator";

function loadEnv(file: string) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match || process.env[match[1]]) continue;
    process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
}

loadEnv(".env.local");
loadEnv(".env");

if (!process.env.ANTHROPIC_API_KEY || !process.env.TAVILY_API_KEY) {
  console.error("Missing ANTHROPIC_API_KEY or TAVILY_API_KEY. Add them to .env.local and rerun npm run seed.");
  process.exit(1);
}

async function main() {
  const deps = defaultDeps();
  for (const scenario of DEMO_SCENARIOS) {
    console.log(`Seeding ${scenario.id}: ${scenario.label}`);
    await orchestrate(
      {
        business: scenario.business,
        location: scenario.location,
        stage: scenario.stage,
        useCache: false,
      },
      (event, data) => {
        if (event === "trace") console.log(`  ${String(data.message)}`);
        if (event === "error") console.log(`  error: ${String(data.message)}`);
        if (event === "done") console.log(`  done in ${String(data.ms)} ms`);
      },
      deps,
    );
  }
  console.log("Seeded cache/briefs for scenarios A, B, and C.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Seed failed");
  process.exit(1);
});
