import type {
  Action,
  Brief,
  Claim,
  ComplianceStep,
  Competitor,
  DemandItem,
  VerdictOutput,
} from "../schemas";
import { verdictOutputSchema } from "../schemas";
import {
  escapeXml,
  evidenceText,
  extractLiterals,
  isStaleDemandDate,
  literalSupported,
  parseLooseDate,
  stripLiterals,
} from "../text";
import type { Deps } from "./deps";
import { VERIFY_SYSTEM } from "../prompts/synth";
import type { SourceRegistry } from "./registry";

type CheckResult<T> = { value: T | null; removed: boolean; downgraded: boolean };

function citedEvidence(ids: string[], registry: SourceRegistry): string {
  return ids
    .map((id) => registry.get(id))
    .filter((source) => source !== undefined)
    .map((source) => evidenceText(source.text))
    .join("\n");
}

function keepIds(ids: string[], registry: SourceRegistry): string[] {
  return ids.filter((id) => registry.get(id));
}

function failingLiterals(text: string, evidence: string): string[] {
  return extractLiterals(text).filter((literal) => !literalSupported(literal, evidence));
}

function hasOfficial(ids: string[], registry: SourceRegistry): boolean {
  return ids.some((id) => registry.get(id)?.domainType === "official");
}

export function sanitizeCompliance(
  steps: ComplianceStep[],
  registry: SourceRegistry,
): { steps: ComplianceStep[]; removed: number } {
  let removed = 0;
  const kept: ComplianceStep[] = [];
  for (const step of [...steps].sort((a, b) => a.order - b.order)) {
    const sourceIds = keepIds(step.sourceIds, registry);
    if (sourceIds.length === 0) {
      removed += 1;
      continue;
    }
    const evidence = citedEvidence(sourceIds, registry);
    let status = step.status;
    let fee = blankToUndefined(step.fee);
    let timing = blankToUndefined(step.timing);
    let link = blankToUndefined(step.link);
    let requirement = step.requirement;

    const feeFail = fee ? failingLiterals(fee, evidence) : [];
    const timingFail = timing ? failingLiterals(timing, evidence) : [];
    const linkFail = link ? failingLiterals(link, evidence) : [];
    const requirementFail = failingLiterals(requirement, evidence);
    if (feeFail.length) {
      fee = undefined;
      status = "not_confirmed";
    }
    if (timingFail.length) {
      timing = undefined;
      status = "not_confirmed";
    }
    if (linkFail.length) {
      link = undefined;
      status = "not_confirmed";
    }
    if (requirementFail.length) {
      requirement = stripLiterals(requirement, requirementFail);
      status = "not_confirmed";
    }
    if (requirement.trim().length < 8) {
      removed += 1;
      continue;
    }
    if (status === "confirmed" && !hasOfficial(sourceIds, registry)) {
      status = "not_confirmed";
    }
    kept.push({
      ...step,
      requirement: requirement.trim(),
      fee,
      timing,
      link,
      status,
      sourceIds,
    });
  }
  return { steps: kept, removed };
}

export function sanitizeCompetitors(
  competitors: Competitor[],
  registry: SourceRegistry,
): { competitors: Competitor[]; removed: number } {
  let removed = 0;
  const kept: Competitor[] = [];
  for (const competitor of competitors) {
    const sourceIds = keepIds(competitor.sourceIds, registry);
    if (sourceIds.length === 0) {
      removed += 1;
      continue;
    }
    const evidence = citedEvidence(sourceIds, registry);
    let offer = competitor.offer;
    const offerFail = failingLiterals(offer, evidence);
    if (offerFail.length) offer = stripLiterals(offer, offerFail);
    let priceBand = blankToUndefined(competitor.priceBand);
    if (priceBand && failingLiterals(priceBand, evidence).length) priceBand = undefined;
    let promotions = blankToUndefined(competitor.promotions);
    if (promotions && failingLiterals(promotions, evidence).length) promotions = undefined;
    let website = blankToUndefined(competitor.website);
    if (website && failingLiterals(website, evidence).length) website = undefined;
    if (offer.trim().length < 8) {
      removed += 1;
      continue;
    }
    kept.push({ ...competitor, offer: offer.trim(), priceBand, promotions, website, sourceIds });
  }
  return { competitors: kept, removed };
}

export function sanitizeDemand(
  items: DemandItem[],
  registry: SourceRegistry,
  now = new Date(),
): { items: DemandItem[]; removed: number } {
  let removed = 0;
  const kept: DemandItem[] = [];
  for (const item of items) {
    const sourceIds = keepIds(item.sourceIds, registry);
    if (sourceIds.length === 0) {
      removed += 1;
      continue;
    }
    const evidence = citedEvidence(sourceIds, registry);
    let text = item.item;
    const textFail = failingLiterals(text, evidence);
    if (textFail.length) text = stripLiterals(text, textFail);
    let date = blankToUndefined(item.date);
    let effect = item.effect;
    if (date && (failingLiterals(date, evidence).length || !parseLooseDate(date))) {
      date = undefined;
      effect = "unknown";
    }
    if (!date || !parseLooseDate(date)) effect = "unknown";
    if (date && isStaleDemandDate(date, now)) {
      removed += 1;
      continue;
    }
    if (text.trim().length < 8) {
      removed += 1;
      continue;
    }
    kept.push({ ...item, item: text.trim(), date, effect, sourceIds });
  }
  return { items: kept, removed };
}

export function sanitizeClaim(
  claim: Claim,
  registry: SourceRegistry,
): CheckResult<Claim> {
  const sourceIds = keepIds(claim.sourceIds, registry);
  if (sourceIds.length === 0) return { value: null, removed: true, downgraded: false };
  const evidence = citedEvidence(sourceIds, registry);
  const failing = failingLiterals(claim.text, evidence);
  const text = failing.length ? stripLiterals(claim.text, failing) : claim.text;
  if (text.trim().length < 8) return { value: null, removed: true, downgraded: false };
  return {
    value: { text: text.trim(), sourceIds },
    removed: false,
    downgraded: failing.length > 0,
  };
}

function sanitizeAction(action: Action, registry: SourceRegistry): CheckResult<Action> {
  const claim = sanitizeClaim(
    { text: `${action.action} ${action.because}`, sourceIds: action.sourceIds },
    registry,
  );
  if (!claim.value) return { value: null, removed: true, downgraded: false };
  const sourceIds = claim.value.sourceIds;
  const evidence = citedEvidence(sourceIds, registry);
  let actionText = action.action;
  let because = action.because;
  const actionFail = failingLiterals(actionText, evidence);
  const becauseFail = failingLiterals(because, evidence);
  if (actionFail.length) actionText = stripLiterals(actionText, actionFail);
  if (becauseFail.length) because = stripLiterals(because, becauseFail);
  if (actionText.trim().length < 8) return { value: null, removed: true, downgraded: false };
  return {
    value: { action: actionText.trim(), because: because.trim(), sourceIds },
    removed: false,
    downgraded: actionFail.length + becauseFail.length > 0,
  };
}

function blankToUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export function applyDeterministic(brief: Brief, registry: SourceRegistry): Brief {
  const compliance = sanitizeCompliance(brief.compliance, registry);
  const competitors = sanitizeCompetitors(brief.competitors, registry);
  const demand = sanitizeDemand(brief.demand, registry);
  let removed = compliance.removed + competitors.removed + demand.removed;
  const gap = sanitizeClaim(brief.gap, registry);
  if (gap.removed) removed += 1;
  const actions: Action[] = [];
  for (const action of brief.actions) {
    const checked = sanitizeAction(action, registry);
    if (checked.removed || !checked.value) removed += 1;
    else actions.push(checked.value);
  }
  const observed: Claim[] = [];
  for (const gapNote of brief.observedGaps) {
    const checked = sanitizeClaim(gapNote, registry);
    if (checked.removed || !checked.value) removed += 1;
    else observed.push(checked.value);
  }
  const confirmed = compliance.steps.filter((step) => step.status === "confirmed").length;
  const unconfirmed = compliance.steps.filter((step) => step.status === "not_confirmed").length;
  return {
    ...brief,
    compliance: compliance.steps,
    competitors: competitors.competitors,
    demand: demand.items,
    observedGaps: observed,
    gap: gap.value ?? {
      text: "No supported gap was left after source checks.",
      sourceIds: [],
    },
    actions,
    verification: {
      confirmed,
      unconfirmed,
      removed: brief.verification.removed + removed,
      conflicts: brief.verification.conflicts,
    },
  };
}

type ClaimRef = {
  id: string;
  kind: "compliance" | "competitor" | "demand" | "gap" | "action";
  index: number;
  text: string;
  sourceIds: string[];
};

function collectClaims(brief: Brief): ClaimRef[] {
  const claims: ClaimRef[] = [];
  brief.compliance.forEach((step, index) => {
    claims.push({
      id: `c${index}`,
      kind: "compliance",
      index,
      text: `${step.agency}: ${step.requirement}${step.fee ? ` Fee ${step.fee}.` : ""}`,
      sourceIds: step.sourceIds,
    });
  });
  brief.competitors.forEach((competitor, index) => {
    claims.push({
      id: `k${index}`,
      kind: "competitor",
      index,
      text: `${competitor.name}: ${competitor.offer}`,
      sourceIds: competitor.sourceIds,
    });
  });
  brief.demand.forEach((item, index) => {
    claims.push({
      id: `d${index}`,
      kind: "demand",
      index,
      text: item.item,
      sourceIds: item.sourceIds,
    });
  });
  if (brief.gap.sourceIds.length) {
    claims.push({
      id: "g0",
      kind: "gap",
      index: 0,
      text: brief.gap.text,
      sourceIds: brief.gap.sourceIds,
    });
  }
  brief.actions.forEach((action, index) => {
    claims.push({
      id: `a${index}`,
      kind: "action",
      index,
      text: `${action.action} Because: ${action.because}`,
      sourceIds: action.sourceIds,
    });
  });
  return claims;
}

export async function verifyBrief(
  brief: Brief,
  registry: SourceRegistry,
  complete: Deps["complete"],
  onChecked?: (brief: Brief) => void,
): Promise<Brief> {
  const checked = applyDeterministic(brief, registry);
  const claims = collectClaims(checked);
  if (claims.length === 0) return checked;
  onChecked?.(checked);
  const seen = new Set<string>();
  const sources = claims
    .flatMap((claim) => claim.sourceIds)
    .flatMap((id) => {
      if (seen.has(id)) return [];
      seen.add(id);
      const source = registry.get(id);
      if (!source) return [];
      const text = escapeXml(evidenceText(source.text).slice(0, 700));
      return [
        `<source id="${escapeXml(source.id)}" title="${escapeXml(source.title)}">${text}</source>`,
      ];
    })
    .join("\n");
  const lines = claims
    .map((claim) => `${claim.id} [${claim.sourceIds.join(",")}] ${claim.text}`)
    .join("\n");
  const packet = `Sources:\n${sources}\n\nClaims:\n${lines}`;
  let verdicts: VerdictOutput;
  try {
    verdicts = await complete({
      toolName: "emit_verdicts",
      schema: verdictOutputSchema,
      system: VERIFY_SYSTEM,
      user: packet,
      maxTokens: 1400,
    });
  } catch {
    return {
      ...checked,
      verification: {
        ...checked.verification,
        conflicts: [
          ...checked.verification.conflicts,
          "Model verification did not finish. Showing source checks only.",
        ],
      },
    };
  }
  return applyVerdicts(checked, verdicts);
}

function applyVerdicts(brief: Brief, verdicts: VerdictOutput): Brief {
  const byId = new Map(verdicts.verdicts.map((verdict) => [verdict.claimId, verdict.verdict]));
  let removed = 0;
  let partials = 0;
  const compliance = brief.compliance.flatMap((step, index) => {
    const verdict = byId.get(`c${index}`) ?? "supported";
    if (verdict === "unsupported") {
      removed += 1;
      return [];
    }
    if (verdict === "partial") {
      return [{ ...step, status: "not_confirmed" as const }];
    }
    return [step];
  });
  const competitors = brief.competitors.flatMap((competitor, index) => {
    const verdict = byId.get(`k${index}`) ?? "supported";
    if (verdict === "unsupported") {
      removed += 1;
      return [];
    }
    if (verdict === "partial") partials += 1;
    return [competitor];
  });
  const demand = brief.demand.flatMap((item, index) => {
    const verdict = byId.get(`d${index}`) ?? "supported";
    if (verdict === "unsupported") {
      removed += 1;
      return [];
    }
    if (verdict === "partial") {
      partials += 1;
      return [{ ...item, effect: "unknown" as const }];
    }
    return [item];
  });
  let gap = brief.gap;
  const gapVerdict = byId.get("g0");
  if (gapVerdict === "unsupported") {
    removed += 1;
    gap = { text: "No supported gap was left after verification.", sourceIds: [] };
  } else if (gapVerdict === "partial") {
    partials += 1;
    gap = { ...gap, text: `Partially supported: ${gap.text}` };
  }
  const actions = brief.actions.flatMap((action, index) => {
    const verdict = byId.get(`a${index}`) ?? "supported";
    if (verdict === "unsupported") {
      removed += 1;
      return [];
    }
    if (verdict === "partial") {
      partials += 1;
      return [{ ...action, action: `Partially supported: ${action.action}` }];
    }
    return [action];
  });
  const confirmed = compliance.filter((step) => step.status === "confirmed").length;
  const unconfirmed =
    compliance.filter((step) => step.status === "not_confirmed").length + partials;
  return {
    ...brief,
    compliance,
    competitors,
    demand,
    gap,
    actions,
    verification: {
      confirmed,
      unconfirmed,
      removed: brief.verification.removed + removed,
      conflicts: [...brief.verification.conflicts, ...verdicts.conflicts],
    },
  };
}
