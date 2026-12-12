import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { logEvent } from "./log";
import type { Brief, LaneName, LaneStatus, Profile, Source } from "./schemas";

export function digest(parts: string[]): string {
  return createHash("sha256")
    .update(parts.map((part) => part.trim().toLowerCase().replace(/\s+/g, " ")).join("|"))
    .digest("hex")
    .slice(0, 20);
}

export function requestKey(business: string, location: string, stage: string) {
  return digest([business, location, stage]);
}

export function profileKey(profile: Profile) {
  return digest([
    profile.businessCategory,
    profile.neighborhood ?? "",
    profile.city,
    profile.stage,
  ]);
}

function bundledDir() {
  return path.join(process.cwd(), "cache");
}

function writableDir() {
  if (process.env.CACHE_DIR) return process.env.CACHE_DIR;
  // Vercel functions can write only to /tmp, and that disk is not shared across instances.
  if (process.env.VERCEL) return path.join("/tmp", "copilot-cache");
  return bundledDir();
}

async function ensure(dir: string) {
  await mkdir(dir, { recursive: true });
}

type BriefFile = { savedAt: string; requestKey: string; brief: Brief };
type LaneFile = {
  savedAt: string;
  profileKey: string;
  lane: LaneName;
  status: LaneStatus;
  data: unknown;
  sources: Source[];
  message?: string;
};
type RunFile = { savedAt: string; brief: Brief };

async function readJson<T>(file: string): Promise<T | null> {
  try {
    const raw = await readFile(file, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function readFirst<T>(relative: string): Promise<T | null> {
  const primary = await readJson<T>(path.join(writableDir(), relative));
  if (primary) return primary;
  if (path.resolve(writableDir()) === path.resolve(bundledDir())) return null;
  return readJson<T>(path.join(bundledDir(), relative));
}

async function writeJson(file: string, payload: unknown) {
  try {
    await ensure(path.dirname(file));
    await writeFile(file, JSON.stringify(payload, null, 2));
  } catch (error) {
    logEvent({
      stage: "cache",
      error: error instanceof Error ? error.message : "cache write failed",
    });
  }
}

export async function readCachedBrief(key: string): Promise<Brief | null> {
  if (!/^[a-f0-9]{20}$/.test(key)) return null;
  const file = await readFirst<BriefFile>(path.join("briefs", `${key}.json`));
  if (!file?.brief) return null;
  return { ...file.brief, fromCache: true, generatedAt: file.savedAt };
}

export async function writeCachedBrief(key: string, brief: Brief) {
  if (!/^[a-f0-9]{20}$/.test(key)) return;
  const payload: BriefFile = { savedAt: new Date().toISOString(), requestKey: key, brief };
  await writeJson(path.join(writableDir(), "briefs", `${key}.json`), payload);
}

export async function readLaneCache(key: string, lane: LaneName): Promise<LaneFile | null> {
  if (!/^[a-f0-9]{20}$/.test(key)) return null;
  return readFirst<LaneFile>(path.join("lanes", `${key}-${lane}.json`));
}

export async function writeLaneCache(key: string, lane: LaneName, file: Omit<LaneFile, "savedAt" | "profileKey" | "lane">) {
  if (!/^[a-f0-9]{20}$/.test(key)) return;
  const payload: LaneFile = {
    savedAt: new Date().toISOString(),
    profileKey: key,
    lane,
    ...file,
  };
  await writeJson(path.join(writableDir(), "lanes", `${key}-${lane}.json`), payload);
}

export async function writeRun(brief: Brief) {
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(brief.id)) return;
  const payload: RunFile = { savedAt: new Date().toISOString(), brief };
  await writeJson(path.join(writableDir(), "runs", `${brief.id}.json`), payload);
}

export async function readRun(id: string): Promise<Brief | null> {
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(id)) return null;
  const file = await readFirst<RunFile>(path.join("runs", `${id}.json`));
  return file?.brief ?? null;
}

const runs = new Map<string, Brief>();

export function rememberRun(brief: Brief) {
  runs.set(brief.id, brief);
}

export function recallRun(id: string): Brief | undefined {
  return runs.get(id);
}

export async function loadBrief(id: string): Promise<Brief | null> {
  return recallRun(id) ?? (await readRun(id));
}

export async function listCacheEntries(): Promise<string[]> {
  const names = new Set<string>();
  for (const dir of [writableDir(), bundledDir()]) {
    try {
      const entries = await readdir(path.join(dir, "briefs"));
      for (const name of entries) {
        if (name.endsWith(".json")) names.add(name);
      }
    } catch {
      // That cache directory is absent.
    }
  }
  return [...names];
}
