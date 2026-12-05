import { ENGINE_VERSION } from "@krausenbrew/brew-calc";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newRecipeBody } from "../recipe/body";
import { computeNumbers } from "../recipe/calc";
import { computeWater } from "../recipe/water";
import { validateBatchBody } from "./body";
import { EQUIPMENT, WATER, recipe } from "./fixture";
import { buildBatchBody } from "./snapshot";

const build = (current = recipe(), equipment = EQUIPMENT, water = WATER) =>
  buildBatchBody({ recipeId: "r1", recipe: current, equipment, waterProfiles: water });

describe("buildBatchBody", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("freezes the recipe, its equipment and the water profiles it references", () => {
    const body = build()!;
    expect(body.recipe_snapshot.recipe).toEqual(recipe());
    expect(body.recipe_snapshot.equipment).toEqual(EQUIPMENT[0]);
    expect(body.recipe_snapshot.water).toEqual({ source: WATER[0], target: WATER[1] });
    expect(body).toMatchObject({ recipeId: "r1", status: "planned", notes: "", engineVersion: ENGINE_VERSION });
    expect(validateBatchBody(body)).toBe(true);
  });

  it("dates the batch with the local calendar day, not the UTC one", () => {
    vi.stubEnv("TZ", "Pacific/Auckland");
    vi.useFakeTimers({ now: new Date("2026-12-04T23:30:00Z") });
    expect(new Date().getDate()).toBe(5);
    const body = build()!;
    expect(body.brewDate).toBe("2026-12-05");
    expect(validateBatchBody(body)).toBe(true);
  });

  it("stores the engine's numbers and water results unchanged", () => {
    const body = build()!;
    const numbers = computeNumbers(recipe(), EQUIPMENT[0].body)!;
    expect(body.calc_snapshot.numbers).toEqual(numbers);
    expect(body.calc_snapshot.water).toEqual(JSON.parse(JSON.stringify(computeWater(recipe(), WATER, numbers))));
  });

  it("stores no water results and null profiles when the recipe has no source water", () => {
    const body = build({ ...recipe(), water: { ...recipe().water, sourceProfileId: null, targetProfileId: null } })!;
    expect(body.recipe_snapshot.water).toEqual({ source: null, target: null });
    expect(body.calc_snapshot.water).toBeNull();
  });

  it("is a deep copy: changing the sources afterwards leaves the snapshot alone", () => {
    const source = recipe();
    const equipment = structuredClone(EQUIPMENT);
    const water = structuredClone(WATER);
    const body = build(source, equipment, water)!;
    const before = structuredClone(body);
    source.fermentables[0].massKg = 99;
    source.name = "Changed";
    equipment[0].body.efficiency = 0.1;
    water[0].body.calciumPpm = 999;
    expect(body).toEqual(before);
  });

  it("returns null when the numbers cannot be computed", () => {
    expect(build(newRecipeBody("Empty"))).toBeNull();
    expect(build(recipe(), [])).toBeNull();
    expect(build({ ...recipe(), equipmentProfileId: "gone" })).toBeNull();
  });
});
