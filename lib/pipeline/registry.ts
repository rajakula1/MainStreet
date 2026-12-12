import { classifyHost } from "../domains";
import type { Source } from "../schemas";
import { hasInjection, hostOf, trimSourceText } from "../text";

export type Hit = {
  url: string;
  title: string;
  content: string;
  publishedDate?: string;
};

export class SourceRegistry {
  private n = 0;
  private sources: Source[] = [];
  private byUrl = new Map<string, Source>();

  adopt(sources: Source[]) {
    for (const source of sources) {
      if (this.byUrl.has(source.url)) continue;
      const idTaken = this.sources.some((item) => item.id === source.id);
      if (idTaken) {
        this.add(source);
        continue;
      }
      const copy = { ...source };
      this.sources.push(copy);
      this.byUrl.set(copy.url, copy);
      const num = Number(copy.id.replace(/^s/, ""));
      if (Number.isFinite(num) && num > this.n) this.n = num;
    }
  }

  restore(sources: Source[]) {
    this.sources = sources.map((source) => ({ ...source }));
    this.byUrl = new Map(this.sources.map((source) => [source.url, source]));
    const nums = this.sources
      .map((source) => Number(source.id.replace(/^s/, "")))
      .filter((num) => Number.isFinite(num));
    this.n = nums.length ? Math.max(...nums) : 0;
  }

  add(input: Omit<Source, "id">): Source {
    const existing = this.byUrl.get(input.url);
    const text = trimSourceText(input.text);
    if (existing) {
      if (text.length > existing.text.length) existing.text = text;
      if (!existing.publishedDate && input.publishedDate) {
        existing.publishedDate = input.publishedDate;
      }
      return existing;
    }
    const source: Source = { ...input, id: `s${++this.n}`, text };
    this.sources.push(source);
    this.byUrl.set(source.url, source);
    return source;
  }

  addHit(hit: Hit, retrievedAt: string): Source | null {
    const host = hostOf(hit.url);
    if (!host || !/^https?:\/\//i.test(hit.url)) return null;
    return this.add({
      url: hit.url,
      title: hit.title || host,
      host,
      domainType: classifyHost(host),
      retrievedAt,
      publishedDate: hit.publishedDate,
      text: hit.content || "",
    });
  }

  replaceText(url: string, title: string, text: string) {
    const existing = this.byUrl.get(url);
    if (!existing) return;
    const trimmed = trimSourceText(text);
    if (trimmed.length > 0) existing.text = trimmed;
    if (title) existing.title = title;
  }

  get(id: string): Source | undefined {
    return this.sources.find((source) => source.id === id);
  }

  all(): Source[] {
    return this.sources;
  }

  injectionFlags(): string[] {
    return this.sources.filter((source) => hasInjection(source.text)).map((source) => source.id);
  }
}
