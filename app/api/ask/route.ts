import { connection } from "next/server";
import { loadBrief } from "@/lib/cache";
import { completeTool } from "@/lib/clients/claude";
import { ASK_SYSTEM } from "@/lib/prompts/synth";
import { askOutputSchema, askRequestSchema } from "@/lib/schemas";
import { evidenceText, fitSpokenText } from "@/lib/text";

export const maxDuration = 60;

export async function POST(request: Request) {
  await connection();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ message: "Expected a JSON body." }, { status: 400 });
  }
  const parsed = askRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ message: "Ask a question about a finished brief." }, { status: 400 });
  }
  const brief = parsed.data.brief ?? (parsed.data.briefId ? await loadBrief(parsed.data.briefId) : null);
  if (!brief) return Response.json({ message: "Brief not found" }, { status: 404 });

  const lang = parsed.data.lang || "en-US";
  const sources = brief.sources
    .map(
      (source) =>
        `<source id="${source.id}" type="${source.domainType}">${evidenceText(source.text).slice(0, 1200)}</source>`,
    )
    .join("\n");
  const languageNote = lang.toLowerCase().startsWith("en")
    ? "Write the answer and spokenText in English."
    : `Write spokenText in ${lang}. Start spokenText with "Machine translated." Do not claim a person reviewed the translation.`;

  try {
    const result = await completeTool({
      toolName: "emit_answer",
      schema: askOutputSchema,
      system: ASK_SYSTEM,
      user: `${languageNote}\nQuestion: ${parsed.data.question}\n\nBrief:\n${JSON.stringify({
        headline: brief.headline,
        compliance: brief.compliance,
        competitors: brief.competitors,
        demand: brief.demand,
        gap: brief.gap,
        actions: brief.actions,
      })}\n\nSources:\n${sources}`,
      maxTokens: 1200,
    });
    const spokenText = fitSpokenText(result.covered ? result.spokenText : result.spokenText);
    return Response.json({
      answer: result.covered
        ? result.answer
        : result.answer || "That is not covered in this brief.",
      spokenText,
      sourceIds: result.sourceIds.filter((id) => brief.sources.some((source) => source.id === id)),
    });
  } catch {
    return Response.json({ message: "Could not answer from this brief." }, { status: 502 });
  }
}
