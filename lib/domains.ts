import type { DomainType } from "./schemas";

const OFFICIAL_HOSTS = [
  "austintexas.gov",
  "traviscountytx.gov",
  "dallascityhall.com",
  "dallascounty.org",
  "texas.gov",
];

const NEWS_HOSTS = [
  "statesman.com",
  "kxan.com",
  "kvue.com",
  "austinchronicle.com",
  "dallasnews.com",
  "wfaa.com",
  "nbcnews.com",
  "reuters.com",
  "apnews.com",
  "texastribune.org",
  "communityimpact.com",
  "culturemap.com",
  "kut.org",
  "keranews.org",
];

const AGGREGATOR_HOSTS = [
  "yelp.com",
  "tripadvisor.com",
  "google.com",
  "facebook.com",
  "instagram.com",
  "yellowpages.com",
  "mapquest.com",
  "bing.com",
  "apple.com",
  "doordash.com",
  "ubereats.com",
  "grubhub.com",
  "opentable.com",
  "foursquare.com",
  "bbb.org",
  "linkedin.com",
  "tiktok.com",
  "x.com",
  "twitter.com",
  "nextdoor.com",
  "wikipedia.org",
  "reddit.com",
  "medium.com",
  "quora.com",
  "youtube.com",
  "eater.com",
  "timeout.com",
  "zagat.com",
];

function matchesHost(host: string, root: string): boolean {
  return host === root || host.endsWith(`.${root}`);
}

export function classifyHost(host: string): DomainType {
  const normalized = host.toLowerCase().replace(/^www\./, "");
  if (
    normalized.endsWith(".gov") ||
    normalized.endsWith(".us") ||
    OFFICIAL_HOSTS.some((root) => matchesHost(normalized, root))
  ) {
    return "official";
  }
  if (NEWS_HOSTS.some((root) => matchesHost(normalized, root))) return "news";
  if (AGGREGATOR_HOSTS.some((root) => matchesHost(normalized, root))) return "other";
  return "business";
}

export function isAggregator(host: string): boolean {
  const normalized = host.toLowerCase().replace(/^www\./, "");
  return AGGREGATOR_HOSTS.some((root) => matchesHost(normalized, root));
}

export function officialHostsFor(city: string, state: string): string[] {
  const hosts: string[] = [];
  const normalizedCity = city.trim().toLowerCase();
  const normalizedState = state.trim().toLowerCase();
  if (normalizedState === "tx" || normalizedState === "texas") hosts.push("texas.gov");
  if (normalizedCity === "austin") hosts.push("austintexas.gov", "traviscountytx.gov");
  if (normalizedCity === "dallas") hosts.push("dallascityhall.com", "dallascounty.org");
  return hosts;
}
