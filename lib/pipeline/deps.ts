import type { z } from "zod";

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

export type Deps = {
  search: (query: string, options?: SearchOptions) => Promise<SearchHit[]>;
  extract: (
    urls: string[],
    options?: { query?: string },
  ) => Promise<Array<{ url: string; title: string; text: string }>>;
  complete: <T>(args: {
    toolName: string;
    schema: z.ZodType<T>;
    system: string;
    user: string;
    maxTokens: number;
  }) => Promise<T>;
};

export type Emit = (event: string, data: Record<string, unknown>) => void;

export type LaneResult<T> = {
  status: "ok" | "partial" | "failed";
  data: T;
  message?: string;
  retryable?: boolean;
};

export function withTimeout<T>(
  work: (signal: AbortSignal) => Promise<T>,
  ms: number,
  onTimeout: () => T,
): Promise<T> {
  const controller = new AbortController();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      resolve(onTimeout());
    }, ms);
    work(controller.signal).then(
      (value) => {
        if (controller.signal.aborted) return;
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
