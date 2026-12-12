import { connection } from "next/server";
import { loadBrief } from "@/lib/cache";
import { briefRequestSchema } from "@/lib/schemas";
import { defaultDeps, orchestrate } from "@/lib/pipeline/orchestrator";

export const maxDuration = 120;

export async function GET(request: Request) {
  await connection();
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const brief = await loadBrief(id);
  if (!brief) return Response.json({ message: "Brief not found" }, { status: 404 });
  return Response.json({ brief });
}

export async function POST(request: Request) {
  await connection();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ message: "Expected a JSON body." }, { status: 400 });
  }
  const parsed = briefRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { message: "Enter a business, a location, and whether you are opening or already open." },
      { status: 400 },
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: string, data: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      try {
        await orchestrate(parsed.data, emit, defaultDeps());
      } catch {
        emit("error", { message: "The brief could not be completed.", retryable: true });
        emit("done", { ms: 0 });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
