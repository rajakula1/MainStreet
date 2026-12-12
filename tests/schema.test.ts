import assert from "node:assert/strict";
import test from "node:test";
import { complianceStepSchema, profileSchema } from "../lib/schemas";

test("schema rejects a compliance step with no sources", () => {
  const parsed = complianceStepSchema.safeParse({
    order: 1,
    agency: "City",
    requirement: "Get a license",
    status: "confirmed",
    sourceIds: [],
  });
  assert.equal(parsed.success, false);
});

test("schema rejects an unknown confirmation status", () => {
  const parsed = complianceStepSchema.safeParse({
    order: 1,
    agency: "City",
    requirement: "Get a license",
    status: "maybe",
    sourceIds: ["s1"],
  });
  assert.equal(parsed.success, false);
});

test("schema rejects a profile with an unknown confidence", () => {
  const parsed = profileSchema.safeParse({
    businessCategory: "cafe",
    businessDescription: "cafe",
    city: "Austin",
    state: "TX",
    stage: "opening",
    confidence: "medium",
  });
  assert.equal(parsed.success, false);
});
