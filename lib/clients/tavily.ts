import { tavily, TavilyRequestError } from "@tavily/core";
import { config } from "../config";
import { logEvent } from "../log";

export type SearchHit = {
  url: string;
  title: string;
  content: string;
  publishedDate?: string;
};

export type SearchOptions = {
  searchDepth?: "basic" | "advanced";
  topic?: "general" | "news";
  timeRange?: "year" | "month" | "week" | "day";
  maxResults?: number;
  includeDomains?: string[];
  excludeDomains?: string[];
  includeDomainsMode?: "restrict" | "prefer";
};

type ExtractedPage = {
  url: string;
  title: string;
  text: string;
};

let client: ReturnType<typeof tavily> | null = null;

function getClient() {
  if (!client) {
    client = tavily({ apiKey: process.env.TAVILY_API_KEY });
  }
  return client;
}

function statusOf(error: unknown): number | undefined {
  if (error instanceof TavilyRequestError) return error.status;
  if (typeof error === "object" && error && "status" in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === "number") return status;
  }
  return undefined;
}

function retryable(error: unknown): boolean {
  const status = statusOf(error);
  return status === 429 || (status !== undefined && status >= 500);
}

async function withRetry<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const started = Date.now();
  try {
    return await fn();
  } catch (error) {
    if (!retryable(error)) throw error;
    const wait = 1000 + Math.floor(Math.random() * 400);
    logEvent({
      stage: label,
      retry: true,
      status: statusOf(error) ?? null,
      waitMs: wait,
    });
    await new Promise((resolve) => setTimeout(resolve, wait));
    const result = await fn();
    logEvent({ stage: label, retrySucceeded: true, ms: Date.now() - started });
    return result;
  }
}

export async function search(query: string, options: SearchOptions = {}): Promise<SearchHit[]> {
  const timeout = Math.max(1, Math.round(config.tavilyTimeoutMs / 1000));
  const started = Date.now();
  const response = await withRetry("tavily.search", () =>
    getClient().search(query, {
      searchDepth: options.searchDepth ?? "basic",
      topic: options.topic ?? "general",
      timeRange: options.timeRange,
      maxResults: options.maxResults ?? 6,
      includeDomains: options.includeDomains,
      excludeDomains: options.excludeDomains,
      includeDomainsMode: options.includeDomainsMode,
      includeAnswer: false,
      includeRawContent: false,
      includeUsage: true,
      timeout,
    }),
  );
  logEvent({
    stage: "tavily.search",
    ms: Date.now() - started,
    results: response.results.length,
    credits: response.usage?.credits ?? null,
  });
  return response.results.map((result) => ({
    url: result.url,
    title: result.title,
    content: result.content,
    publishedDate: result.publishedDate || undefined,
  }));
}

export async function extract(
  urls: string[],
  options: { query?: string } = {},
): Promise<ExtractedPage[]> {
  if (urls.length === 0) return [];
  const timeout = Math.max(1, Math.round(config.tavilyTimeoutMs / 1000));
  const started = Date.now();
  const response = await withRetry("tavily.extract", () =>
    getClient().extract(urls.slice(0, 20), {
      extractDepth: "basic",
      format: "markdown",
      query: options.query,
      includeUsage: true,
      timeout,
    }),
  );
  logEvent({
    stage: "tavily.extract",
    ms: Date.now() - started,
    results: response.results.length,
    failed: response.failedResults.length,
    credits: response.usage?.credits ?? null,
  });
  return response.results.map((result) => ({
    url: result.url,
    title: result.title || result.url,
    text: result.rawContent || "",
  }));
}
