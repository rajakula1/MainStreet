import { SYNTH_SYSTEM } from "../prompts/synth";
import { synthOutputSchema } from "../schemas";
import type { Brief, Profile, Source } from "../schemas";
import type { Deps } from "./deps";
import { formatSources, profileBlock } from "./format";
import type { SourceRegistry } from "./registry";

export async function synthesize(
  profile: Profile,
  draft: Pick<Brief, "compliance" | "competitors" | "observedGaps" | "demand">,
  registry: SourceRegistry,
  complete: Deps["complete"],
) {
  const payload = {
    compliance: draft.compliance,
    competitors: draft.competitors,
    observedGaps: draft.observedGaps,
    demand: draft.demand,
  };
  const cited = citedSources(draft, registry);
  return complete({
    toolName: "emit_brief",
    schema: synthOutputSchema,
    system: SYNTH_SYSTEM,
    user: `${profileBlock(profile)}\n\nLane results:\n${JSON.stringify(payload)}\n\nSources:\n${formatSources(cited, 700)}`,
    maxTokens: 1600,
  });
}

function citedSources(
  draft: Pick<Brief, "compliance" | "competitors" | "observedGaps" | "demand">,
  registry: SourceRegistry,
): Source[] {
  const ids = new Set<string>();
  for (const step of draft.compliance) step.sourceIds.forEach((id) => ids.add(id));
  for (const competitor of draft.competitors) competitor.sourceIds.forEach((id) => ids.add(id));
  for (const gap of draft.observedGaps) gap.sourceIds.forEach((id) => ids.add(id));
  for (const item of draft.demand) item.sourceIds.forEach((id) => ids.add(id));
  return [...ids].flatMap((id) => {
    const source = registry.get(id);
    return source ? [source] : [];
  });
}
