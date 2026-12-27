import { calculateRecipe } from "@krausenbrew/brew-calc";
import { starters, type Starter } from "@krausenbrew/catalog";
import { describe, expect, it } from "vitest";
import { PRESET } from "../equipment/preset";
import { DEFAULT_MASH_STEP_ID, toEngineInputs, validateRecipeBody } from "./body";
import { computeNumbers } from "./calc";
import { starterToBody } from "./starter";

const cases = starters.map((starter) => [starter.slug, starter] as const);

function numbers(starter: Starter) {
  const { recipe, equipment } = toEngineInputs(starterToBody(starter), PRESET);
  return calculateRecipe(recipe, equipment);
}

describe("starterToBody", () => {
  it.each(cases)("%s: gives a valid body with the starter's lines, mash temperature and 60 min mash", (_slug, starter) => {
    const body = starterToBody(starter);
    expect(validateRecipeBody(body)).toBe(true);
    expect(body.name).toBe(starter.name);
    expect(body.fermentables.map((line) => [line.ref, line.massKg, line.use])).toEqual(
      starter.fermentables.map((line) => [{ kind: "catalog", id: line.id }, line.massKg, line.use ?? "mash"]),
    );
    expect(body.hops.map((line) => [line.ref, line.massG, line.use, line.timeMin])).toEqual(
      starter.hops.map((line) => [{ kind: "catalog", id: line.id }, line.massG, line.use, line.timeMin]),
    );
    expect(body.yeasts.map((line) => line.ref)).toEqual([{ kind: "catalog", id: starter.yeast }]);
    expect(body.mashSteps).toEqual([{ id: DEFAULT_MASH_STEP_ID, temperatureC: starter.mashTemperatureC, timeMin: 60 }]);
    const ids = [...body.fermentables, ...body.hops, ...body.yeasts].map((line) => line.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(cases)("%s: copies the fermentation steps with ids x-1 to x-n", (_slug, starter) => {
    const body = starterToBody(starter);
    expect(body.fermentationSteps).toEqual(starter.fermentationSteps!.map((step, index) => ({ id: `x-${index + 1}`, ...step })));
    expect(validateRecipeBody(body)).toBe(true);
  });

  it.each(cases)("%s: the fermentation steps change no calculated number", (_slug, starter) => {
    const body = starterToBody(starter);
    const { fermentationSteps: _steps, ...without } = body;
    expect(computeNumbers(body, PRESET)).toEqual(computeNumbers(without, PRESET));
  });

  it("sets no fermentation steps for a starter without a plan", () => {
    const { fermentationSteps: _steps, ...bare } = starters[0];
    expect("fermentationSteps" in starterToBody(bare)).toBe(false);
  });

  it.each(cases)("%s: the engine gives OG, IBU and ABV in starter bounds", (_slug, starter) => {
    const result = numbers(starter);
    expect(Number.isFinite(result.og) && Number.isFinite(result.ibu) && Number.isFinite(result.abv)).toBe(true);
    expect(result.og).toBeGreaterThanOrEqual(1.03);
    expect(result.og).toBeLessThanOrEqual(1.09);
    expect(result.ibu).toBeGreaterThanOrEqual(5);
    expect(result.ibu).toBeLessThanOrEqual(90);
    expect(result.abv).toBeGreaterThanOrEqual(3);
    expect(result.abv).toBeLessThanOrEqual(9);
  });

  it("counts the saison's late sugar at full extract", () => {
    const saison = starters.find((starter) => starter.slug === "farmhouse-saison")!;
    const mashed: Starter = { ...saison, fermentables: saison.fermentables.map(({ id, massKg }) => ({ id, massKg })) };
    expect(numbers(saison).og).toBeGreaterThan(numbers(mashed).og);
  });

  it("throws for a fermentable, hop or yeast id not in the catalogue", () => {
    const [starter] = starters;
    expect(() => starterToBody({ ...starter, fermentables: [{ id: "no-such-malt", massKg: 1 }] })).toThrow("no-such-malt");
    expect(() => starterToBody({ ...starter, hops: [{ id: "no-such-hop", massG: 1, use: "boil", timeMin: 60 }] })).toThrow("no-such-hop");
    expect(() => starterToBody({ ...starter, yeast: "no-such-yeast" })).toThrow("no-such-yeast");
    expect(() => starterToBody({ ...starter, yeast: "citra" })).toThrow("citra");
  });
});
