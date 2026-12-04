import { calculateRecipe } from "@krausenbrew/brew-calc";
import { fermentables, hops, yeasts } from "@krausenbrew/catalog";
import { describe, expect, it } from "vitest";
import { toEngineEquipment } from "../equipment/body";
import { PRESET } from "../equipment/preset";
import {
  DEFAULT_MASH_STEP_ID,
  DEFAULT_MASH_TEMPERATURE_C,
  defaultMashStep,
  newRecipeBody,
  newWater,
  toEngineRecipe,
  validateRecipeBody,
  withMashSteps,
  withWater,
  type RecipeBody,
} from "./body";
import { computeNumbers } from "./calc";
import { addLine, newLine } from "./edit";
import { parseLimited } from "./fields";

function filled(): RecipeBody {
  let body = newRecipeBody("Pale ale");
  const malt = newLine({ type: "fermentable", ...fermentables[0] }, "f-1", 60);
  const hop = newLine({ type: "hop", ...hops[0] }, "h-1", 60);
  const yeast = newLine({ type: "yeast", ...yeasts[0] }, "y-1", 60);
  body = addLine(body, "fermentables", { ...malt, massKg: 5 });
  body = addLine(body, "hops", { ...hop, massG: 30 });
  body = addLine(body, "yeasts", yeast);
  return body;
}

describe("recipe body", () => {
  it("accepts a filled body and a fresh one", () => {
    expect(validateRecipeBody(filled())).toBe(true);
    expect(validateRecipeBody(newRecipeBody("x"))).toBe(true);
  });

  it("rejects wrong types, unknown enums and duplicate line ids", () => {
    const body = filled();
    expect(validateRecipeBody(null)).toBe(false);
    expect(validateRecipeBody([])).toBe(false);
    expect(validateRecipeBody({ ...body, name: 4 })).toBe(false);
    expect(validateRecipeBody({ ...body, batchSizeL: "23" })).toBe(false);
    expect(validateRecipeBody({ ...body, fermentables: [{ ...body.fermentables[0], use: "boil" }] })).toBe(false);
    expect(validateRecipeBody({ ...body, hops: [{ ...body.hops[0], form: "powder" }] })).toBe(false);
    expect(validateRecipeBody({ ...body, yeasts: [{ ...body.yeasts[0], ref: { kind: "other", id: "x" } }] })).toBe(false);
    expect(validateRecipeBody({ ...body, hops: [{ ...body.hops[0], id: body.fermentables[0].id }] })).toBe(false);
    expect(validateRecipeBody({ ...body, name: "x".repeat(101) })).toBe(false);
  });

  it("maps a body and the equipment body to the engine inputs", () => {
    const recipe = toEngineRecipe(filled(), PRESET);
    expect(recipe.efficiency).toBe(PRESET.efficiency);
    expect(recipe.mashSteps).toEqual([{ temperatureC: DEFAULT_MASH_TEMPERATURE_C }]);
    expect(recipe.fermentables[0]).toEqual({
      massKg: 5,
      potentialPpg: fermentables[0].potentialPpg,
      colourLovibond: fermentables[0].colourLovibond,
      use: "mash",
      fermentable: fermentables[0].fermentable,
    });
    expect(recipe.hops[0]).toMatchObject({ massG: 30, alphaAcidPercent: hops[0].alphaAcidPercent, use: "boil", form: "pellet" });
    expect(recipe.yeasts).toEqual([{ attenuation: yeasts[0].attenuation }]);
  });

  it("computes the numbers with the engine and nothing else", () => {
    const body = filled();
    const direct = calculateRecipe(toEngineRecipe(body, PRESET), toEngineEquipment(PRESET));
    expect(computeNumbers(body, PRESET)).toEqual({
      og: direct.og,
      fg: direct.fg,
      abv: direct.abv,
      ibu: direct.ibu,
      ebc: direct.ebc,
      ...direct.volumes,
    });
  });

  it("shows no numbers for an incomplete recipe", () => {
    expect(computeNumbers(newRecipeBody("x"), PRESET)).toBeNull();
    expect(computeNumbers(filled(), null)).toBeNull();
    expect(computeNumbers({ ...filled(), batchSizeL: 0 }, PRESET)).toBeNull();
  });
});

describe("recipe water", () => {
  const salted = { ...newWater(), sourceProfileId: "a", targetProfileId: null, mashSalts: { ...newWater().mashSalts, gypsum: 3.5 } };

  it("defaults to no profiles and no salts", () => {
    expect(newRecipeBody("x").water).toEqual({
      sourceProfileId: null,
      targetProfileId: null,
      mashSalts: { gypsum: 0, calciumChloride: 0, epsomSalt: 0, canningSalt: 0, bakingSoda: 0, slakedLime: 0 },
      spargeSalts: { gypsum: 0, calciumChloride: 0, epsomSalt: 0, canningSalt: 0, bakingSoda: 0, slakedLime: 0 },
    });
  });

  it("accepts a body saved before water existed and gives it the default", () => {
    const old: Partial<RecipeBody> = filled();
    delete old.water;
    expect("water" in old).toBe(false);
    expect(validateRecipeBody(old)).toBe(true);
    expect(withWater(old as RecipeBody).water).toEqual(newWater());
  });

  it("accepts a well-formed water section and keeps it", () => {
    const body = { ...filled(), water: salted };
    expect(validateRecipeBody(body)).toBe(true);
    expect(withWater(body)).toBe(body);
  });

  it("rejects malformed water", () => {
    const body = filled();
    const bad = [
      null,
      "x",
      { ...salted, sourceProfileId: 4 },
      { ...salted, targetProfileId: undefined },
      { ...salted, mashSalts: null },
      { ...salted, mashSalts: { ...salted.mashSalts, gypsum: -1 } },
      { ...salted, mashSalts: { ...salted.mashSalts, gypsum: 1001 } },
      { ...salted, spargeSalts: { ...salted.spargeSalts, slakedLime: "2" } },
      { ...salted, spargeSalts: { ...salted.spargeSalts, epsomSalt: NaN } },
      { ...salted, spargeSalts: { gypsum: 1 } },
    ];
    for (const water of bad) expect(validateRecipeBody({ ...body, water })).toBe(false);
  });

  it("accepts the gram edges 0 and 1000", () => {
    const edges = { ...salted, spargeSalts: { ...salted.spargeSalts, canningSalt: 1000, gypsum: 0 } };
    expect(validateRecipeBody({ ...filled(), water: edges })).toBe(true);
  });
});

describe("field parsing", () => {
  it("accepts decimals with a comma and enforces the range", () => {
    expect(parseLimited("5,5", "massKg")).toEqual({ ok: true, value: 5.5 });
    expect(parseLimited("0", "batchSizeL").ok).toBe(false);
    expect(parseLimited("abc", "massG").ok).toBe(false);
    expect(parseLimited("75", "attenuation")).toEqual({ ok: true, value: 0.75 });
    expect(parseLimited("101", "attenuation").ok).toBe(false);
  });

  it("names the range with a non-breaking space before the unit", () => {
    const result = parseLimited("", "massKg");
    expect(result).toEqual({ ok: false, error: "Enter a number from 0 to 1000 kg." });
  });
});

describe("mash steps in the body", () => {
  const step = (id: string, temperatureC = 66, timeMin: number | null = null) => ({ id, temperatureC, timeMin });
  const withSteps = (mashSteps: unknown) => ({ ...filled(), mashSteps });
  const legacy: Partial<RecipeBody> = { ...filled() };
  delete legacy.mashSteps;

  it("accepts a body without mashSteps and defaults it on load", () => {
    expect(validateRecipeBody(legacy)).toBe(true);
    expect(withMashSteps(legacy as RecipeBody).mashSteps).toEqual([
      { id: DEFAULT_MASH_STEP_ID, temperatureC: DEFAULT_MASH_TEMPERATURE_C, timeMin: null },
    ]);
    expect(newRecipeBody("x").mashSteps).toEqual([defaultMashStep()]);
  });

  it("accepts one to ten steps within the limits", () => {
    expect(validateRecipeBody(withSteps([step("a", 30, 0)]))).toBe(true);
    expect(validateRecipeBody(withSteps([step("a", 80, 300)]))).toBe(true);
    expect(validateRecipeBody(withSteps(Array.from({ length: 10 }, (_, i) => step(`s${i}`))))).toBe(true);
  });

  it("rejects empty and eleven steps, duplicate or empty ids", () => {
    expect(validateRecipeBody(withSteps([]))).toBe(false);
    expect(validateRecipeBody(withSteps(Array.from({ length: 11 }, (_, i) => step(`s${i}`))))).toBe(false);
    expect(validateRecipeBody(withSteps([step("a"), step("a", 67)]))).toBe(false);
    expect(validateRecipeBody(withSteps([step("")]))).toBe(false);
    expect(validateRecipeBody(withSteps("nope"))).toBe(false);
  });

  it("rejects out-of-range, non-finite and malformed values", () => {
    expect(validateRecipeBody(withSteps([step("a", 29.9)]))).toBe(false);
    expect(validateRecipeBody(withSteps([step("a", 80.1)]))).toBe(false);
    expect(validateRecipeBody(withSteps([step("a", Number.NaN)]))).toBe(false);
    expect(validateRecipeBody(withSteps([step("a", Number.POSITIVE_INFINITY)]))).toBe(false);
    expect(validateRecipeBody(withSteps([step("a", 66, -1)]))).toBe(false);
    expect(validateRecipeBody(withSteps([step("a", 66, 301)]))).toBe(false);
    expect(validateRecipeBody(withSteps([step("a", 66, Number.NaN)]))).toBe(false);
    expect(validateRecipeBody(withSteps([{ id: "a", temperatureC: 66 }]))).toBe(false);
    expect(validateRecipeBody(withSteps([{ id: "a", temperatureC: "66", timeMin: null }]))).toBe(false);
  });

  it("gives the engine the same input for a body without steps as before", () => {
    expect(toEngineRecipe(legacy as RecipeBody, PRESET).mashSteps).toEqual([{ temperatureC: 66 }]);
    const explicit = toEngineRecipe({ ...filled(), mashSteps: [step("a", 66, 60)] }, PRESET);
    expect(explicit).toEqual(toEngineRecipe(legacy as RecipeBody, PRESET));
  });
});
