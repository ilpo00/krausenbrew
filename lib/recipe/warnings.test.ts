import { starters } from "@krausenbrew/catalog";
import { describe, expect, it } from "vitest";
import { PRESET } from "../equipment/preset";
import { newRecipeBody, type RecipeBody } from "./body";
import { computeNumbers } from "./calc";
import { starterToBody } from "./starter";
import { recipeWarnings } from "./warnings";

const warn = (body: RecipeBody) => recipeWarnings(body, PRESET, computeNumbers(body, PRESET)).map((w) => w.id);
const base = starterToBody(starters[0]);

describe("recipeWarnings", () => {
  it.each(starters.map((starter) => [starter.name, starter] as const))("is quiet for the starter %s", (_, starter) => {
    expect(warn(starterToBody(starter))).toEqual([]);
  });

  it("is quiet for an empty recipe", () => {
    expect(warn(newRecipeBody("New"))).toEqual([]);
  });

  it("flags a hop added before the boil starts, on its line", () => {
    const hops = [{ ...base.hops[0], use: "boil" as const, timeMin: 90 }];
    const [found] = recipeWarnings({ ...base, hops }, PRESET, null);
    expect(found).toMatchObject({ id: `hop-time-${hops[0].id}`, lineId: hops[0].id });
    expect(found.text).toContain("boil is only 60 min");
  });

  it("flags odd process settings", () => {
    expect(warn({ ...base, boilTimeMin: 10, hops: [] })).toContain("boil-short");
    expect(warn({ ...base, mashSteps: [{ id: "m", temperatureC: 78, timeMin: 60 }] })).toContain("mash-temperature");
    expect(warn({ ...base, mashSteps: [{ id: "m", temperatureC: 66, timeMin: 10 }] })).toContain("mash-short");
    expect(warn({ ...base, fermentationSteps: [{ id: "f", name: "Primary", temperatureC: 35, days: 2 }] })).toEqual(
      expect.arrayContaining(["primary-hot", "primary-short"]),
    );
  });

  it("flags volumes above what the equipment takes, only when a limit is set", () => {
    const big = { ...base, batchSizeL: 40 };
    expect(warn({ ...base, batchSizeL: 23 })).not.toContain("pre-boil-volume");
    expect(warn(big)).toContain("pre-boil-volume");
    const unlimited = { ...PRESET };
    delete unlimited.maxPreBoilL;
    expect(recipeWarnings(big, unlimited, computeNumbers(big, unlimited)).map((w) => w.id)).not.toContain("pre-boil-volume");
    const small = { ...PRESET, maxPreBoilL: 10 };
    expect(recipeWarnings(base, small, computeNumbers(base, small)).map((w) => w.id)).toEqual(
      expect.arrayContaining(["pre-boil-volume", "mash-volume"]),
    );
  });

  it("flags quantities far outside normal use", () => {
    const hop = base.hops[0];
    expect(warn({ ...base, hops: [{ ...hop, use: "dryHop", massG: 1000 }] })).toContain("dry-hop");
    expect(warn({ ...base, hops: [{ ...hop, use: "boil", timeMin: 60, massG: 500 }] })).toContain("ibu");
    expect(warn({ ...base, batchSizeL: 60 })).toContain("batch-size");
    expect(warn({ ...base, water: { ...base.water, mashSalts: { ...base.water.mashSalts, gypsum: 100 } } })).toContain("salts");
  });
});
