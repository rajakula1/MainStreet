import type { Brief } from "./schemas";

const KEYWORDS = [
  "fee",
  "permit",
  "form",
  "hour",
  "price",
  "license",
  "application",
  "$",
];

const INJECTION =
  /ignore\s+(all\s+|any\s+|the\s+)?(previous|prior|above)\s+instructions/i;

const LITERALS: RegExp[] = [
  /https?:\/\/[^\s)]+/gi,
  /\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}/g,
  /\$\s?\d[\d,]*(?:\.\d{2})?/g,
  /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4})\b/gi,
];

export function trimSourceText(text: string, max = 6000): string {
  const cleaned = text.replace(/\u0000/g, "").trim();
  if (cleaned.length <= max) return cleaned;
  const paragraphs = cleaned.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const ranked = paragraphs
    .map((paragraph, index) => ({
      paragraph,
      index,
      score: KEYWORDS.reduce(
        (n, word) => n + (paragraph.toLowerCase().includes(word) ? 1 : 0),
        0,
      ),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index);

  let out = "";
  const used = new Set<number>();
  for (const item of ranked) {
    if (item.score === 0) continue;
    if (out.length + item.paragraph.length + 2 > max) continue;
    out += (out ? "\n\n" : "") + item.paragraph;
    used.add(item.index);
  }
  for (const item of ranked) {
    if (used.has(item.index)) continue;
    if (out.length + item.paragraph.length + 2 > max) continue;
    out += (out ? "\n\n" : "") + item.paragraph;
  }
  return (out || cleaned).slice(0, max);
}

export function hasInjection(text: string): boolean {
  return INJECTION.test(text);
}

export function evidenceText(text: string): string {
  return text
    .split(/\n+/)
    .filter((line) => !INJECTION.test(line))
    .join("\n");
}

export function extractLiterals(text: string): string[] {
  const found: string[] = [];
  for (const pattern of LITERALS) {
    pattern.lastIndex = 0;
    const matches = text.match(pattern) ?? [];
    for (const match of matches) {
      found.push(match.replace(/[.,;:]+$/g, ""));
    }
  }
  return found;
}

export function normalizeLiteral(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

export function literalSupported(literal: string, evidence: string): boolean {
  const needle = normalizeLiteral(literal);
  if (!needle) return true;
  return normalizeLiteral(evidence).includes(needle);
}

export function stripLiterals(text: string, failing: string[]): string {
  let out = text;
  for (const literal of failing) {
    out = out.split(literal).join("");
  }
  return out.replace(/\s{2,}/g, " ").replace(/\s+([,.;])/g, "$1").trim();
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function parseLooseDate(value: string | undefined): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed);
}

export function isStaleDemandDate(value: string | undefined, now = new Date()): boolean {
  const date = parseLooseDate(value);
  if (!date) return false;
  if (date.getTime() > now.getTime()) return false;
  const ageMs = now.getTime() - date.getTime();
  return ageMs > 30 * 24 * 60 * 60 * 1000;
}

export function fitSpokenText(text: string): string {
  const ending = "Details are on screen.";
  const withoutLinks = text.replace(/https?:\/\/\S+/g, "").replace(/[#*_`]/g, "");
  let words = withoutLinks.split(/\s+/).filter(Boolean);
  if (words.length > 75) words = words.slice(0, 70);
  let spoken = words.join(" ").trim();
  if (!/details are on screen\.?$/i.test(spoken)) {
    spoken = `${spoken} ${ending}`.trim();
  }
  return spoken;
}

export function briefToPlainText(brief: Brief): string {
  const lines: string[] = [];
  lines.push(brief.headline || "Main Street brief");
  lines.push(`Generated: ${brief.generatedAt}`);
  if (brief.fromCache) lines.push(`Cached result from ${brief.generatedAt}`);
  lines.push("");
  lines.push("Compliance");
  if (brief.compliance.length === 0) {
    lines.push(brief.complianceMessage || "No compliance steps.");
  }
  for (const step of brief.compliance) {
    const bits = [
      `${step.order}. ${step.agency}: ${step.requirement}`,
      step.status === "confirmed" ? "confirmed" : "not confirmed",
      step.fee ? `fee ${step.fee}` : "",
      step.timing ? step.timing : "",
      step.sourceIds.join(" "),
    ].filter(Boolean);
    lines.push(bits.join(" | "));
  }
  lines.push("");
  lines.push("Competitors");
  if (brief.competitorMessage) lines.push(brief.competitorMessage);
  for (const competitor of brief.competitors) {
    lines.push(
      `${competitor.name}: ${competitor.offer} ${competitor.sourceIds.join(" ")}`.trim(),
    );
  }
  lines.push("");
  lines.push("Demand");
  for (const item of brief.demand) {
    lines.push(
      `${item.item} ${item.date ?? ""} ${item.effect} ${item.sourceIds.join(" ")}`.trim(),
    );
  }
  lines.push("");
  lines.push(`Gap: ${brief.gap.text}`);
  lines.push("Actions");
  for (const action of brief.actions) {
    lines.push(`- ${action.action} Because: ${action.because} ${action.sourceIds.join(" ")}`);
  }
  lines.push("");
  lines.push("Sources");
  for (const source of brief.sources) {
    lines.push(`${source.id} ${source.title} ${source.url}`);
  }
  return lines.join("\n");
}
