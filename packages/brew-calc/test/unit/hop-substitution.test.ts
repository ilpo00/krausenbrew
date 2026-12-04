import { describe, expect, it } from "vitest";
import { calculateRecipe, hopMassForSameIbu, type Equipment, type Hop, type Recipe } from "../../src/index";

const equipment: Equipment = {
  lossesL: 3,
  boilOffLPerHour: 4,
  mashRatioLPerKg: 3,
  mashDeadSpaceL: 1,
  grainAbsorptionLPerKg: 1,
};

const hop = (over: Partial<Hop>): Hop => ({
  form: "leaf",
  massG: 30,
  alphaAcidPercent: 6,
  use: "boil",
  timeMin: 30,
  temperatureC: null,
  ...over,
});

const recipe = (hops: Hop[]): Recipe => ({
  batchSizeL: 20,
  boilTimeMin: 60,
  efficiency: 0.75,
  fermentables: [{ massKg: 5, potentialPpg: 37, colourLovibond: 3, use: "mash", fermentable: true }],
  hops,
  yeasts: [{ attenuation: 0.75 }],
  mashSteps: [{ temperatureC: 66 }],
});

const lines: [string, Hop][] = [
  ["boil", hop({ use: "boil", timeMin: 25 })],
  ["whirlpool", hop({ use: "hopStand", timeMin: 20, temperatureC: 80, form: "pellet" })],
  ["first wort", hop({ use: "firstWort", timeMin: 0 })],
];

describe("hopMassForSameIbu", () => {
  it.each(lines)("keeps the IBU of a %s hop with a different alpha acid and form", (_name, old) => {
    const hops = [hop({ massG: 10, timeMin: 5 }), old, hop({ use: "dryHop", massG: 40 })];
    const replacement = hop({ alphaAcidPercent: 12.5, form: old.form === "pellet" ? "leaf" : "pellet" });
    const massG = hopMassForSameIbu(recipe(hops), equipment, 1, replacement)!;
    expect(massG).toBeGreaterThan(0);
    const before = calculateRecipe(recipe(hops), equipment).hopIbu[1];
    const swapped = hops.map((h, i) => (i === 1 ? { ...old, ...replacement, use: old.use, timeMin: old.timeMin, temperatureC: old.temperatureC, massG } : h));
    expect(Math.abs(calculateRecipe(recipe(swapped), equipment).hopIbu[1] - before)).toBeLessThan(0.01);
  });

  it("is not possible for a dry hop, a missing line or a replacement without bitterness", () => {
    const hops = [hop({ use: "dryHop" }), hop({})];
    expect(hopMassForSameIbu(recipe(hops), equipment, 0, hop({}))).toBeNull();
    expect(hopMassForSameIbu(recipe(hops), equipment, 5, hop({}))).toBeNull();
    expect(hopMassForSameIbu(recipe(hops), equipment, 1, hop({ alphaAcidPercent: 0 }))).toBeNull();
    expect(hopMassForSameIbu(recipe([hop({ timeMin: 0 })]), equipment, 0, hop({}))).toBeNull();
  });
});
