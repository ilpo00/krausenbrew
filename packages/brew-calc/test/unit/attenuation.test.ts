import { describe, expect, it } from "vitest";
import { calculateRecipe, lowestMashStepInWindowC, type Equipment, type Recipe } from "../../src/index";

const EQUIPMENT: Equipment = {
  lossesL: 2,
  boilOffLPerHour: 3,
  mashRatioLPerKg: 2.7,
  mashDeadSpaceL: 3.5,
  grainAbsorptionLPerKg: 0.8,
};

const recipe = (yeasts: number[], steps: number[]): Recipe => ({
  batchSizeL: 23,
  boilTimeMin: 60,
  efficiency: 0.75,
  fermentables: [{ massKg: 5, potentialPpg: 37, colourLovibond: 3, use: "mash", fermentable: true }],
  hops: [],
  yeasts: yeasts.map((attenuation) => ({ attenuation })),
  mashSteps: steps.map((temperatureC) => ({ temperatureC })),
});

describe("calculateRecipe attenuation", () => {
  it("returns the yeast figure at 67.5 C, a lifted figure at 63 C and 0.75 with no yeast", () => {
    expect(calculateRecipe(recipe([0.75], [67.5]), EQUIPMENT).attenuation).toBeCloseTo(0.75, 6);
    expect(Math.abs(calculateRecipe(recipe([0.75], [63]), EQUIPMENT).attenuation - 0.851)).toBeLessThan(0.001);
    expect(calculateRecipe(recipe([], [63]), EQUIPMENT).attenuation).toBe(0.75);
  });

  it("averages two yeasts and ignores steps outside 59 to 72.5 C", () => {
    expect(calculateRecipe(recipe([0.7, 0.8], [67.5]), EQUIPMENT).attenuation).toBeCloseTo(0.75, 6);
    expect(calculateRecipe(recipe([0.7, 0.8], [58, 72.5]), EQUIPMENT).attenuation).toBeCloseTo(0.75, 6);
  });
});

describe("lowestMashStepInWindowC", () => {
  const steps = (...temperatures: number[]) => temperatures.map((temperatureC) => ({ temperatureC }));

  it("returns the lowest in-window step and ignores the rest", () => {
    expect(lowestMashStepInWindowC(steps(72, 63, 58, 67))).toBe(63);
    expect(lowestMashStepInWindowC(steps(59, 80))).toBe(59);
  });

  it("returns null when no step is inside the window", () => {
    expect(lowestMashStepInWindowC(steps(58, 72.5, 78))).toBeNull();
    expect(lowestMashStepInWindowC([])).toBeNull();
  });
});
