import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { profileKey, readCachedBrief, requestKey, writeCachedBrief } from "../lib/cache";
import type { Brief } from "../lib/schemas";

test("cache round-trips a brief by request key", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "ms-cache-"));
  process.env.CACHE_DIR = dir;
  const brief = sampleBrief();
  const key = requestKey("cafe", "East Austin, Austin, TX", "opening");
  await writeCachedBrief(key, brief);
  const loaded = await readCachedBrief(key);
  assert.equal(loaded?.fromCache, true);
  assert.equal(loaded?.profile.city, "Austin");
  assert.equal(profileKey(brief.profile).length, 20);
  await rm(dir, { recursive: true, force: true });
});

function sampleBrief(): Brief {
  return {
    id: "brief-1",
    generatedAt: "2026-12-12T00:00:00.000Z",
    fromCache: false,
    profile: {
      businessCategory: "cafe",
      businessDescription: "cafe",
      neighborhood: "East Austin",
      city: "Austin",
      state: "TX",
      stage: "opening",
      confidence: "high",
    },
    compliance: [],
    competitors: [],
    observedGaps: [],
    demand: [],
    gap: { text: "Gap", sourceIds: [] },
    actions: [],
    sources: [],
    laneStatus: { compliance: "ok", competitor: "ok", demand: "ok" },
    verification: { confirmed: 0, unconfirmed: 0, removed: 0, conflicts: [] },
  };
}
