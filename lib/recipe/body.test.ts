import { calculateRecipe } from "@krausenbrew/brew-calc";
import { fermentables, hops, yeasts } from "@krausenbrew/catalog";
import { describe, expect, it } from "vitest";
import { toEngineEquipment } from "../equipment/body";
import { PRESET } from "../equipment/preset";
import {
  CLONE_OF_MAX,
  NOTES_MAX,
  TASTE_KEYS,
  DEFAULT_MASH_STEP_ID,
  DEFAULT_MASH_TEMPERATURE_C,
  FERMENTATION_DAYS_MAX,
  FERMENTATION_NAME_MAX,
  FERMENTATION_STEPS_MAX,
  FERMENTATION_TEMPERATURE_MAX_C,
  MISC_AMOUNT_MAX,
  MISC_MAX_LINES,
  MISC_NAME_MAX,
  MISC_NOTES_MAX,
  MISC_STAGES,
  MISC_TIME_MAX_MIN,
  MISC_UNITS,
  withFermentationSteps,
  withMisc,
  type MiscLine,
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

  it("accepts a preset id and a vanished preset id as the target", () => {
    for (const targetProfileId of ["preset:ipa", "preset:gone"]) {
      const body = { ...filled(), water: { ...salted, targetProfileId } };
      expect(validateRecipeBody(body)).toBe(true);
      expect(withWater(body)).toBe(body);
    }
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
      { id: DEFAULT_MASH_STEP_ID, temperatureC: DEFAULT_MASH_TEMPERATURE_C, timeMin: 60 },
    ]);
    expect(newRecipeBody("x").mashSteps).toEqual([defaultMashStep()]);
  });

  it("starts a new recipe with one 66 C step of 60 min", () => {
    expect(newRecipeBody("x").mashSteps).toEqual([{ id: DEFAULT_MASH_STEP_ID, temperatureC: 66, timeMin: 60 }]);
    expect(withMashSteps(legacy as RecipeBody).mashSteps).toEqual(newRecipeBody("x").mashSteps);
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

describe("misc validation", () => {
  const line = (patch: Partial<MiscLine> = {}): MiscLine => ({
    id: "m1",
    name: "Whirlfloc",
    amount: 1,
    unit: "g",
    stage: "boil",
    timeMin: null,
    notes: "",
    ...patch,
  });
  const ok = (...misc: unknown[]) => validateRecipeBody({ ...newRecipeBody("x"), misc });
  const raw = (misc: unknown) => validateRecipeBody({ ...newRecipeBody("x"), misc });

  it("accepts a body with no misc, and gives it an empty list on load", () => {
    expect(validateRecipeBody(newRecipeBody("x"))).toBe(true);
    expect(withMisc(newRecipeBody("x")).misc).toEqual([]);
  });

  it("accepts every unit and every stage", () => {
    for (const unit of MISC_UNITS) expect(ok(line({ unit }))).toBe(true);
    for (const stage of MISC_STAGES) expect(ok(line({ stage }))).toBe(true);
    expect(ok()).toBe(true);
  });

  it("checks the amount", () => {
    for (const amount of [0, -1, MISC_AMOUNT_MAX + 1, NaN, Infinity]) expect(ok(line({ amount }))).toBe(false);
    expect(ok(line({ amount: MISC_AMOUNT_MAX }))).toBe(true);
    expect(ok({ ...line(), amount: "1" })).toBe(false);
  });

  it("checks the name", () => {
    for (const name of ["", "   ", " padded", "padded ", "x".repeat(MISC_NAME_MAX + 1)]) expect(ok(line({ name }))).toBe(false);
    expect(ok(line({ name: "x".repeat(MISC_NAME_MAX) }))).toBe(true);
    expect(ok({ ...line(), name: 3 })).toBe(false);
  });

  it("checks the notes", () => {
    expect(ok(line({ notes: "x".repeat(MISC_NOTES_MAX + 1) }))).toBe(false);
    expect(ok(line({ notes: "x".repeat(MISC_NOTES_MAX) }))).toBe(true);
    expect(ok({ ...line(), notes: null })).toBe(false);
  });

  it("rejects unknown units and stages", () => {
    expect(ok({ ...line(), unit: "oz" })).toBe(false);
    expect(ok({ ...line(), stage: "lagering" })).toBe(false);
  });

  it("checks the time", () => {
    for (const stage of ["mash", "boil"] as const) {
      for (const timeMin of [0, MISC_TIME_MAX_MIN]) expect(ok(line({ stage, timeMin }))).toBe(true);
      for (const timeMin of [MISC_TIME_MAX_MIN + 1, -1, 1.5]) expect(ok(line({ stage, timeMin }))).toBe(false);
    }
    for (const stage of ["whirlpool", "fermentation", "packaging"] as const) {
      expect(ok(line({ stage, timeMin: 10 }))).toBe(false);
      expect(ok(line({ stage, timeMin: 0 }))).toBe(false);
      expect(ok(line({ stage, timeMin: null }))).toBe(true);
    }
  });

  it("rejects duplicate or empty ids, non-arrays, non-objects and too many lines", () => {
    expect(ok(line({ id: "a" }), line({ id: "a" }))).toBe(false);
    expect(ok(line({ id: "" }))).toBe(false);
    expect(raw("nope")).toBe(false);
    expect(raw(null)).toBe(false);
    expect(ok("line")).toBe(false);
    expect(ok(null)).toBe(false);
    const many = (count: number) => Array.from({ length: count }, (_, i) => line({ id: `m${i}` }));
    expect(raw(many(MISC_MAX_LINES))).toBe(true);
    expect(raw(many(MISC_MAX_LINES + 1))).toBe(false);
  });

  it("lets misc ids repeat ids of other lines", () => {
    const body = { ...filled(), misc: [line({ id: "f-1" })] };
    expect(validateRecipeBody(body)).toBe(true);
  });
});

describe("fermentation steps validation", () => {
  const step = (patch: Record<string, unknown> = {}) => ({ id: "f1", name: "Primary", temperatureC: 20, days: 7, ...patch });
  const valid = (...steps: unknown[]) => validateRecipeBody({ ...newRecipeBody("x"), fermentationSteps: steps });

  it("accepts a body without the field and defaults it to an empty list", () => {
    expect(validateRecipeBody(newRecipeBody("x"))).toBe(true);
    expect(newRecipeBody("x")).not.toHaveProperty("fermentationSteps");
    expect(withFermentationSteps(newRecipeBody("x")).fermentationSteps).toEqual([]);
  });

  it("accepts 0, 1 and the maximum number of steps", () => {
    expect(valid()).toBe(true);
    expect(valid(step())).toBe(true);
    expect(valid(...Array.from({ length: FERMENTATION_STEPS_MAX }, (_, i) => step({ id: `f${i}` })))).toBe(true);
    expect(valid(...Array.from({ length: FERMENTATION_STEPS_MAX + 1 }, (_, i) => step({ id: `f${i}` })))).toBe(false);
  });

  it("rejects a non-array", () => {
    expect(validateRecipeBody({ ...newRecipeBody("x"), fermentationSteps: {} })).toBe(false);
    expect(validateRecipeBody({ ...newRecipeBody("x"), fermentationSteps: null })).toBe(false);
  });

  it("rejects duplicate or empty ids", () => {
    expect(valid(step(), step())).toBe(false);
    expect(valid(step({ id: "" }))).toBe(false);
  });

  it("checks the name", () => {
    expect(valid(step({ name: "" }))).toBe(false);
    expect(valid(step({ name: " Primary" }))).toBe(false);
    expect(valid(step({ name: "Primary " }))).toBe(false);
    expect(valid(step({ name: "a".repeat(FERMENTATION_NAME_MAX) }))).toBe(true);
    expect(valid(step({ name: "a".repeat(FERMENTATION_NAME_MAX + 1) }))).toBe(false);
  });

  it("checks the temperature at the edges", () => {
    expect(valid(step({ temperatureC: 0 }))).toBe(true);
    expect(valid(step({ temperatureC: FERMENTATION_TEMPERATURE_MAX_C }))).toBe(true);
    expect(valid(step({ temperatureC: -0.1 }))).toBe(false);
    expect(valid(step({ temperatureC: 40.1 }))).toBe(false);
    expect(valid(step({ temperatureC: Number.NaN }))).toBe(false);
    expect(valid(step({ temperatureC: "20" }))).toBe(false);
  });

  it("checks days as a whole number at the edges", () => {
    expect(valid(step({ days: 1 }))).toBe(true);
    expect(valid(step({ days: FERMENTATION_DAYS_MAX }))).toBe(true);
    expect(valid(step({ days: 0 }))).toBe(false);
    expect(valid(step({ days: FERMENTATION_DAYS_MAX + 1 }))).toBe(false);
    expect(valid(step({ days: 1.5 }))).toBe(false);
  });
});

describe("clone keys", () => {
  it("accepts a body without the keys, with a clone source and with a null one", () => {
    expect(validateRecipeBody(newRecipeBody("x"))).toBe(true);
    expect(validateRecipeBody({ ...newRecipeBody("x"), clone: true, cloneOf: "Guinness Draught" })).toBe(true);
    expect(validateRecipeBody({ ...newRecipeBody("x"), clone: true, cloneOf: null })).toBe(true);
    expect(validateRecipeBody({ ...newRecipeBody("x"), clone: true, cloneOf: "a".repeat(CLONE_OF_MAX) })).toBe(true);
  });

  it.each([
    ["clone as a string", { clone: "yes" }],
    ["cloneOf as a number", { clone: true, cloneOf: 5 }],
    ["an empty cloneOf", { clone: true, cloneOf: "" }],
    ["an untrimmed cloneOf", { clone: true, cloneOf: " Guinness" }],
    ["a 101-character cloneOf", { clone: true, cloneOf: "a".repeat(CLONE_OF_MAX + 1) }],
  ])("rejects %s", (_, patch) => {
    expect(validateRecipeBody({ ...newRecipeBody("x"), ...patch })).toBe(false);
  });
});

describe("notes key", () => {
  it("accepts a body without notes, with empty notes and with the longest notes", () => {
    expect(validateRecipeBody(newRecipeBody("x"))).toBe(true);
    expect(validateRecipeBody({ ...newRecipeBody("x"), notes: "" })).toBe(true);
    expect(validateRecipeBody({ ...newRecipeBody("x"), notes: "a".repeat(NOTES_MAX) })).toBe(true);
  });

  it.each([
    ["notes of 2001 characters", "a".repeat(NOTES_MAX + 1)],
    ["notes as a number", 5],
    ["notes as null", null],
  ])("rejects %s", (_, notes) => {
    expect(validateRecipeBody({ ...newRecipeBody("x"), notes })).toBe(false);
  });
});

describe("taste key", () => {
  it("accepts a body without taste, with an empty taste and with each scale set to 1 to 5", () => {
    expect(validateRecipeBody(newRecipeBody("x"))).toBe(true);
    expect(validateRecipeBody({ ...newRecipeBody("x"), taste: {} })).toBe(true);
    for (const key of TASTE_KEYS) {
      for (const value of [1, 2, 3, 4, 5]) {
        expect(validateRecipeBody({ ...newRecipeBody("x"), taste: { [key]: value } })).toBe(true);
      }
    }
    const all = { bitterness: 1, sweetness: 2, body: 3, fruitiness: 4, roast: 5 };
    expect(validateRecipeBody({ ...newRecipeBody("x"), taste: all })).toBe(true);
  });

  it("rejects a scale of 0, 6, 2.5 or a non-number", () => {
    for (const value of [0, 6, 2.5, -1, "3", null, true, Number.NaN]) {
      expect(validateRecipeBody({ ...newRecipeBody("x"), taste: { sweetness: value } })).toBe(false);
    }
  });

  it("rejects an unknown taste key and a taste that is not an object", () => {
    expect(validateRecipeBody({ ...newRecipeBody("x"), taste: { sourness: 3 } })).toBe(false);
    for (const taste of [null, 3, "x", [3]]) {
      expect(validateRecipeBody({ ...newRecipeBody("x"), taste })).toBe(false);
    }
  });
});
