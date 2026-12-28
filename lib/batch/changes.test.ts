import { describe, expect, it } from "vitest";
import { validateBatchBody, type BatchBody } from "./body";
import { generateSteps } from "./brew-day";
import { bitterness, brewedRecipe, gramsToPlan, hopChanges, resetHop, setHop, suggestions } from "./changes";
import { EQUIPMENT, WATER, recipe } from "./fixture";
import { buildBatchBody } from "./snapshot";

const base = recipe();
const hop = { ...base.hops[0], id: "early", name: "Magnum", use: "boil" as const, massG: 30, alphaAcidPercent: 12, timeMin: 60 };
const late = { ...hop, id: "late", name: "Cascade", alphaAcidPercent: 5.5, timeMin: 10 };
const BODY = buildBatchBody({
  recipeId: "r1",
  recipe: { ...base, boilTimeMin: 60, hops: [hop, late] },
  equipment: EQUIPMENT,
  waterProfiles: WATER,
})!;
const SHORT = setHop(BODY, { ...hop, massG: 20 });
const ibu = (body: BatchBody) => bitterness(body)!;

describe("brewed hop changes", () => {
  it("keeps the plan and records what was brewed", () => {
    expect(SHORT.recipe_snapshot).toBe(BODY.recipe_snapshot);
    expect(SHORT.brewedHops!.map((line) => line.massG)).toEqual([20, 30]);
    expect(hopChanges(SHORT)).toEqual([{ id: "early", planned: hop, brewed: { ...hop, massG: 20 } }]);
    expect(validateBatchBody(SHORT)).toBe(true);
    expect(ibu(SHORT).brewed).toBeLessThan(ibu(SHORT).planned);
  });

  it("drops brewedHops when everything is back to the plan", () => {
    expect(resetHop(SHORT, "early").brewedHops).toBeUndefined();
    const added = setHop(BODY, { ...late, id: "added-2-0" });
    expect(hopChanges(added)[0].planned).toBeNull();
    expect(resetHop(added, "added-2-0").brewedHops).toBeUndefined();
  });

  it("rejects a brewed hop outside the limits", () => {
    expect(validateBatchBody({ ...BODY, brewedHops: [{ ...hop, massG: -1 }] })).toBe(false);
    expect(validateBatchBody({ ...BODY, brewedHops: [hop, hop] })).toBe(false);
  });

  it("works out the grams of another hop that restore the planned bitterness", () => {
    const extra = { ...hop, id: "added-2-0", name: "East Kent Goldings", alphaAcidPercent: 5.5, massG: 0 };
    const grams = gramsToPlan(SHORT, extra)!;
    expect(ibu(setHop(SHORT, { ...extra, massG: grams })).brewed).toBeCloseTo(ibu(SHORT).planned, 0);
  });

  it("suggests changes only to additions that are not ticked, within the boil left", () => {
    const found = suggestions(SHORT, 60);
    expect(found.map((s) => [s.kind, s.line.id])).toEqual([["mass", "late"], ["time", "late"]].slice(0, found.length));
    expect(found.length).toBeGreaterThan(0);
    for (const item of found.filter((s) => s.kind === "mass")) {
      expect(ibu(setHop(SHORT, item.line)).brewed).toBeCloseTo(ibu(SHORT).planned, 0);
    }
    expect(suggestions({ ...SHORT, ticked: ["hop-late"] }, 60)).toEqual([]);
    expect(suggestions(SHORT, 5)).toEqual([]);
    expect(suggestions(BODY, 60)).toEqual([]);
  });

  it("suggests less of a later hop after too much went in", () => {
    const [first] = suggestions(setHop(BODY, { ...hop, massG: 33 }), 60);
    expect(first).toMatchObject({ kind: "mass", line: { id: "late" }, from: 30 });
    expect(first.to).toBeLessThan(30);
  });

  it("shows the brewed hops on brew day and says to leave out a hop at 0 g", () => {
    const body = setHop(BODY, { ...late, massG: 0 });
    const steps = generateSteps(brewedRecipe(body), body.calc_snapshot);
    expect(steps.find((step) => step.id === "hop-late")).toMatchObject({ title: "Leave out Cascade" });
  });
});
