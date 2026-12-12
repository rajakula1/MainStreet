import { connection } from "next/server";
import { listCacheEntries } from "@/lib/cache";
import { config } from "@/lib/config";

export async function GET() {
  await connection();
  const entries = await listCacheEntries();
  return Response.json({
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
    tavily: Boolean(process.env.TAVILY_API_KEY),
    workspace: Boolean(config.workspaceId),
    modelId: config.modelId,
    tavilyFeatures: config.tavilyFeatures,
    demoCache: config.demoCache,
    cacheEntries: entries,
  });
}
