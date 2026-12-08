import { describe, expect, it } from "vitest";
import {
  calculateRecipe,
  originalGravity,
  scaleFermentablesForColour,
  scaleFermentablesForOg,
  scaleHopsForIbu,
  type Equipment,
  type Fermentable,
  type Hop,
  type Recipe,
} from "../../src/index";
import { userRecipes } from "../adapters/fixtures";
import { toEquipment, toRecipe } from "../adapters/grainfather";

const equipment: Equipment = {
  lossesL: 3,
  boilOffLPerHour: 4,
  mashRatioLPerKg: 3,
  mashDeadSpaceL: 1,
  grainAbsorptionLPerKg: 1,
};

const hop = (over: Partial<Hop>): Hop => ({
  form: "pellet",
  massG: 20,
  alphaAcidPercent: 8,
  use: "boil",
  timeMin: 60,
  temperatureC: null,
  ...over,
});

const malt = (over: Partial<Fermentable>): Fermentable => ({
  massKg: 4,
  potentialPpg: 37,
  colourLovibond: 2,
  use: "mash",
  fermentable: true,
  ...over,
});

const recipe = (over: Partial<Recipe>): Recipe => ({
  batchSizeL: 20,
  boilTimeMin: 60,
  efficiency: 0.72,
  fermentables: [malt({}), malt({ massKg: 0.4, potentialPpg: 34, colourLovibond: 60 })],
  hops: [
    hop({}),
    hop({ use: "hopStand", timeMin: 20, temperatureC: 80, massG: 40 }),
    hop({ use: "firstWort", timeMin: 0, massG: 15, form: "leaf" }),
    hop({ use: "dryHop", timeMin: 0, massG: 60 }),
  ],
  yeasts: [{ attenuation: 0.77 }],
  mashSteps: [{ temperatureC: 66 }],
  ...over,
});

const hopped = recipe({});
const grist = recipe({
  fermentables: [
    malt({}),
    malt({ massKg: 0.3, potentialPpg: 34, colourLovibond: 40, use: "steep" }),
    malt({ massKg: 0.5, potentialPpg: 44, colourLovibond: 4, use: "extract" }),
    malt({ massKg: 0.25, potentialPpg: 46, colourLovibond: 1, use: "late" }),
  ],
});
const coloured = recipe({
  fermentables: [
    malt({ massKg: 4.5 }),
    malt({ massKg: 0.4, potentialPpg: 34, colourLovibond: 60 }),
    malt({ massKg: 0.1, potentialPpg: 25, colourLovibond: 500, use: "steep" }),
  ],
});

const calc = (r: Recipe) => calculateRecipe(r, equipment);
const points = (r: Recipe) =>
  r.fermentables.map((f) => originalGravity([f], r.efficiency, r.batchSizeL + equipment.lossesL) - 1);
const shares = (values: number[]) => {
  const total = values.reduce((a, b) => a + b, 0);
  return values.map((v) => v / total);
};

describe("scaleHopsForIbu", () => {
  it.each([0, 10, 45, 120])("hits %s IBU with OG and the dry hop held", (target) => {
    const result = scaleHopsForIbu(hopped, equipment, target)!;
    expect(Math.abs(calc(result).ibu - target)).toBeLessThan(0.01);
    expect(calc(result).og).toBe(calc(hopped).og);
    expect(result.hops[3].massG).toBe(60);
  });

  it("keeps each line's share of the bitterness", () => {
    const before = calc(hopped);
    const after = calc(scaleHopsForIbu(hopped, equipment, 37)!);
    [0, 1, 2].forEach((i) => {
      expect(Math.abs(after.hopIbu[i] / after.ibu - before.hopIbu[i] / before.ibu)).toBeLessThan(1e-9);
    });
  });

  it("splits the target equally when every bittering line weighs 0 g", () => {
    const zero = recipe({ hops: hopped.hops.map((h) => (h.use === "dryHop" ? h : { ...h, massG: 0 })) });
    const result = calc(scaleHopsForIbu(zero, equipment, 30)!);
    expect(Math.abs(result.ibu - 30)).toBeLessThan(0.01);
    [0, 1, 2].forEach((i) => expect(Math.abs(result.hopIbu[i] - 10)).toBeLessThan(1e-9));
  });

  it.each<[string, Recipe, number]>([
    ["no hops", recipe({ hops: [] }), 30],
    ["only dry hops", recipe({ hops: [hop({ use: "dryHop" })] }), 30],
    ["only 0 % alpha hops", recipe({ hops: [hop({ alphaAcidPercent: 0 })] }), 30],
    ["a target of -1", hopped, -1],
    ["a NaN target", hopped, NaN],
    ["an infinite target", hopped, Infinity],
  ])("returns null for %s", (_name, r, target) => {
    expect(scaleHopsForIbu(r, equipment, target)).toBeNull();
  });
});

describe("scaleFermentablesForOg", () => {
  it.each([1.03, 1.055, 1.1])("hits OG %s and keeps each line's share of the points", (target) => {
    const result = scaleFermentablesForOg(grist, equipment, target)!;
    expect(Math.abs(calc(result).og - target)).toBeLessThan(0.0001);
    const before = shares(points(grist));
    shares(points(result)).forEach((s, i) => expect(Math.abs(s - before[i])).toBeLessThan(1e-9));
  });

  it.each<[string, Recipe, number]>([
    ["no fermentables", recipe({ fermentables: [] }), 1.05],
    ["all-zero masses", recipe({ fermentables: [malt({ massKg: 0 }), malt({ massKg: 0 })] }), 1.05],
    ["a target of 1.000", grist, 1],
    ["a target of 0.99", grist, 0.99],
    ["a NaN target", grist, NaN],
    ["an infinite target", grist, Infinity],
  ])("returns null for %s", (_name, r, target) => {
    expect(scaleFermentablesForOg(r, equipment, target)).toBeNull();
  });
});

describe("scaleFermentablesForColour", () => {
  const before = calc(coloured);

  it.each([0.7, 1.4])("reaches %s x the current EBC at the same OG, changing only the roast line's factor", (k) => {
    const target = before.ebc * k;
    const result = scaleFermentablesForColour(coloured, equipment, target)!;
    const after = calc(result);
    expect(Math.abs(after.ebc - target)).toBeLessThan(0.1);
    expect(Math.abs(after.og - before.og)).toBeLessThan(0.001);
    const factors = result.fermentables.map((f, i) => f.massKg / coloured.fermentables[i].massKg);
    expect(Math.abs(factors[0] - factors[1])).toBeLessThan(1e-12);
    expect(Math.abs(factors[2] - factors[0])).toBeGreaterThan(0.01);
  });

  it.each<[string, Recipe, number]>([
    ["no fermentables", recipe({ fermentables: [] }), 20],
    ["a one-line recipe", recipe({ fermentables: [malt({ colourLovibond: 60 })] }), 20],
    ["lines of one colour", recipe({ fermentables: [malt({ colourLovibond: 10 }), malt({ colourLovibond: 10 })] }), 30],
    ["a target darker than the roast line alone", coloured, 5000],
    ["a target paler than the recipe without the roast line", coloured, 1],
    ["a target of 0", coloured, 0],
    ["a NaN target", coloured, NaN],
    ["an infinite target", coloured, Infinity],
  ])("returns null for %s", (_name, r, target) => {
    expect(scaleFermentablesForColour(r, equipment, target)).toBeNull();
  });
});

describe("solvers on the golden user recipes", () => {
  const cases = userRecipes().map((g) => ({ id: g.id, r: toRecipe(g), e: toEquipment(g) }));

  it("finds the 43 user recipes", () => {
    expect(cases).toHaveLength(43);
  });

  it.each(cases)("solves IBU 45 and OG 1.055 for recipe $id", ({ r, e }) => {
    const ibu = scaleHopsForIbu(r, e, 45);
    const og = scaleFermentablesForOg(r, e, 1.055);
    if (ibu) expect(Math.abs(calculateRecipe(ibu, e).ibu - 45)).toBeLessThan(0.5);
    if (og) expect(Math.abs(calculateRecipe(og, e).og - 1.055)).toBeLessThan(0.001);
    if (r.fermentables.length > 0 && r.hops.some((h) => h.use === "boil")) {
      expect(ibu).not.toBeNull();
      expect(og).not.toBeNull();
    }
  });

  it("solves 20 % darker within 1 EBC at the same OG, or returns null", () => {
    let solved = 0;
    for (const { r, e } of cases) {
      const before = calculateRecipe(r, e);
      const result = scaleFermentablesForColour(r, e, before.ebc * 1.2);
      if (!result) continue;
      solved += 1;
      const after = calculateRecipe(result, e);
      expect(Math.abs(after.ebc - before.ebc * 1.2)).toBeLessThan(1);
      expect(Math.abs(after.og - before.og)).toBeLessThan(0.001);
    }
    expect(solved).toBeGreaterThan(0);
  });
});

describe("solver inputs", () => {
  it.each<[string, (r: Recipe) => unknown, Recipe]>([
    ["scaleHopsForIbu", (r) => scaleHopsForIbu(r, equipment, 50), hopped],
    ["scaleFermentablesForOg", (r) => scaleFermentablesForOg(r, equipment, 1.06), grist],
    ["scaleFermentablesForColour", (r) => scaleFermentablesForColour(r, equipment, 40), coloured],
  ])("%s leaves its input unchanged and returns new arrays", (_name, solve, input) => {
    const clone = structuredClone(input);
    const result = solve(input) as Recipe;
    expect(input).toEqual(clone);
    expect(result).not.toBe(input);
    expect(result.fermentables).not.toBe(input.fermentables);
    expect(result.hops).not.toBe(input.hops);
    expect({ ...result, fermentables: [], hops: [] }).toEqual({ ...input, fermentables: [], hops: [] });
  });
});

describe("extreme inputs", () => {
  const finite = (r: Recipe) =>
    [...r.fermentables.map((f) => f.massKg), ...r.hops.map((h) => h.massG)].every(
      (m) => Number.isFinite(m) && m >= 0,
    );

  it("solves an IBU target of 1e-9", () => {
    const result = scaleHopsForIbu(hopped, equipment, 1e-9)!;
    expect(finite(result)).toBe(true);
    expect(Math.abs(calc(result).ibu - 1e-9)).toBeLessThan(0.01);
  });

  it("solves an OG target of 1.0000001", () => {
    const result = scaleFermentablesForOg(grist, equipment, 1.0000001)!;
    expect(finite(result)).toBe(true);
    expect(Math.abs(calc(result).og - 1.0000001)).toBeLessThan(0.0001);
  });

  it("scales hop masses of 1e-12 g up to 40 IBU", () => {
    const tiny = recipe({ hops: hopped.hops.map((h) => ({ ...h, massG: 1e-12 })) });
    const result = scaleHopsForIbu(tiny, equipment, 40)!;
    expect(finite(result)).toBe(true);
    expect(Math.abs(calc(result).ibu - 40)).toBeLessThan(0.01);
  });
});
