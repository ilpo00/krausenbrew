import { describe, expect, it } from "vitest";
import { MAX_NOTES_LENGTH, MAX_TICKED, STATUSES, validDate, validateBatchBody, withStatus } from "./body";
import { EQUIPMENT, WATER, recipe } from "./fixture";
import { buildBatchBody } from "./snapshot";

const valid = () => structuredClone(buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER })!);

describe("validateBatchBody", () => {
  it("accepts a new batch, a dated one and one without a recipe", () => {
    expect(validateBatchBody(valid())).toBe(true);
    expect(validateBatchBody({ ...valid(), brewDate: "2026-12-04", notes: "Mashed in at 66" })).toBe(true);
    expect(validateBatchBody({ ...valid(), recipeId: null })).toBe(true);
  });

  it.each([
    ["not an object", []],
    ["unknown status", { ...valid(), status: "boiling" }],
    ["bad brew date", { ...valid(), brewDate: "2026-02-30" }],
    ["brew date with a time", { ...valid(), brewDate: "2026-12-04T10:00:00Z" }],
    ["missing engine version", { ...valid(), engineVersion: "" }],
    ["notes not text", { ...valid(), notes: 5 }],
    ["notes too long", { ...valid(), notes: "x".repeat(MAX_NOTES_LENGTH + 1) }],
    ["recipe id not text", { ...valid(), recipeId: 4 }],
    ["missing recipe snapshot", { ...valid(), recipe_snapshot: undefined }],
    ["invalid recipe in snapshot", { ...valid(), recipe_snapshot: { ...valid().recipe_snapshot, recipe: { name: 1 } } }],
    ["invalid equipment in snapshot", { ...valid(), recipe_snapshot: { ...valid().recipe_snapshot, equipment: { id: "e", name: "x", body: {} } } }],
    ["missing numbers", { ...valid(), calc_snapshot: { numbers: { og: 1.05 }, water: null } }],
    ["non-finite number", { ...valid(), calc_snapshot: { ...valid().calc_snapshot, numbers: { ...valid().calc_snapshot.numbers, og: Infinity } } }],
  ])("rejects %s", (_name, input) => {
    expect(validateBatchBody(input)).toBe(false);
  });

  it("accepts ticked step ids, an empty list and a missing field", () => {
    expect(validateBatchBody({ ...valid(), ticked: ["mash-water", "hop-h1"] })).toBe(true);
    expect(validateBatchBody({ ...valid(), ticked: [] })).toBe(true);
    expect(validateBatchBody({ ...valid(), ticked: Array.from({ length: MAX_TICKED }, (_, i) => `s${i}`) })).toBe(true);
    expect("ticked" in valid()).toBe(false);
  });

  it.each([
    ["ticked not an array", "mash"],
    ["ticked with a non-string member", ["mash", 4]],
    ["ticked over the cap", Array.from({ length: MAX_TICKED + 1 }, (_, i) => `s${i}`)],
    ["ticked null", null],
  ])("rejects %s", (_name, ticked) => {
    expect(validateBatchBody({ ...valid(), ticked })).toBe(false);
  });

  it("accepts notes of exactly the maximum length", () => {
    expect(validateBatchBody({ ...valid(), notes: "x".repeat(MAX_NOTES_LENGTH) })).toBe(true);
  });
});

describe("validDate", () => {
  it("accepts real calendar dates only", () => {
    expect(validDate("2028-02-29")).toBe(true);
    expect(validDate("2027-02-29")).toBe(false);
    expect(validDate("12/04/2026")).toBe(false);
    expect(validDate(null)).toBe(false);
  });
});

describe("withStatus", () => {
  it.each(STATUSES.flatMap((from) => STATUSES.map((to) => [from, to] as const)))("goes from %s to %s and changes only status", (from, to) => {
    const before = { ...valid(), status: from, brewDate: "2026-12-04", notes: "n", ticked: ["mash-water"] };
    const after = withStatus(before, to);
    expect(after).toEqual({ ...before, status: to });
    expect(validateBatchBody(after)).toBe(true);
  });
});
