import type { Source } from "../schemas";
import { escapeXml, evidenceText } from "../text";

export function formatSources(sources: Source[], maxChars = 1400): string {
  return sources
    .map((source) => {
      const published = source.publishedDate
        ? ` published="${escapeXml(source.publishedDate)}"`
        : "";
      const body = escapeXml(evidenceText(source.text).slice(0, maxChars));
      return `<source id="${escapeXml(source.id)}" type="${source.domainType}" title="${escapeXml(source.title)}" url="${escapeXml(source.url)}" retrieved="${escapeXml(source.retrievedAt)}"${published}>${body}</source>`;
    })
    .join("\n");
}

export function profileBlock(profile: {
  businessCategory: string;
  businessDescription: string;
  neighborhood?: string;
  city: string;
  county?: string;
  state: string;
  stage: string;
}) {
  return [
    `Category: ${profile.businessCategory}`,
    `Description: ${profile.businessDescription}`,
    `Neighborhood: ${profile.neighborhood ?? ""}`,
    `City: ${profile.city}`,
    `County: ${profile.county ?? ""}`,
    `State: ${profile.state}`,
    `Stage: ${profile.stage}`,
  ].join("\n");
}
