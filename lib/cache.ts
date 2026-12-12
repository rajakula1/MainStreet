import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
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

function rootDir() {
  return process.env.CACHE_DIR || path.join(process.cwd(), "cache");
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

export async function readCachedBrief(key: string): Promise<Brief | null> {
  const file = await readJson<BriefFile>(path.join(rootDir(), "briefs", `${key}.json`));
  if (!file?.brief) return null;
  return { ...file.brief, fromCache: true, generatedAt: file.savedAt };
}

export async function writeCachedBrief(key: string, brief: Brief) {
  const dir = path.join(rootDir(), "briefs");
  await ensure(dir);
  const payload: BriefFile = { savedAt: new Date().toISOString(), requestKey: key, brief };
  await writeFile(path.join(dir, `${key}.json`), JSON.stringify(payload, null, 2));
}

export async function readLaneCache(key: string, lane: LaneName): Promise<LaneFile | null> {
  return readJson<LaneFile>(path.join(rootDir(), "lanes", `${key}-${lane}.json`));
}

export async function writeLaneCache(key: string, lane: LaneName, file: Omit<LaneFile, "savedAt" | "profileKey" | "lane">) {
  const dir = path.join(rootDir(), "lanes");
  await ensure(dir);
  const payload: LaneFile = {
    savedAt: new Date().toISOString(),
    profileKey: key,
    lane,
    ...file,
  };
  await writeFile(path.join(dir, `${key}-${lane}.json`), JSON.stringify(payload, null, 2));
}

export async function writeRun(brief: Brief) {
  const dir = path.join(rootDir(), "runs");
  await ensure(dir);
  const payload: RunFile = { savedAt: new Date().toISOString(), brief };
  await writeFile(path.join(dir, `${brief.id}.json`), JSON.stringify(payload, null, 2));
}

export async function readRun(id: string): Promise<Brief | null> {
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(id)) return null;
  const file = await readJson<RunFile>(path.join(rootDir(), "runs", `${id}.json`));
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
  const dir = path.join(rootDir(), "briefs");
  try {
    const names = await readdir(dir);
    return names.filter((name) => name.endsWith(".json"));
  } catch {
    return [];
  }
}
