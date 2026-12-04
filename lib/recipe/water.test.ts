import { calculateWater } from "@krausenbrew/brew-calc";
import { fermentables, hops, yeasts } from "@krausenbrew/catalog";
import { describe, expect, it } from "vitest";
import { PRESET } from "../equipment/preset";
import { toEngineSource } from "../water/body";
import { addLine, newLine } from "./edit";
import { newRecipeBody, noSalts, type RecipeBody } from "./body";
import { computeNumbers } from "./calc";
import { computeWater, type WaterProfileOption } from "./water";

const SOURCE: WaterProfileOption = {
  id: "src",
  name: "Tap",
  body: { calciumPpm: 50, magnesiumPpm: 10, sodiumPpm: 15, chloridePpm: 30, sulfatePpm: 40, bicarbonatePpm: 122 },
};
const TARGET: WaterProfileOption = {
  id: "tgt",
  name: "Pale ale",
  body: { calciumPpm: 100, magnesiumPpm: 5, sodiumPpm: 10, chloridePpm: 60, sulfatePpm: 200, bicarbonatePpm: 30 },
};

function filled(): RecipeBody {
  let body = newRecipeBody("Pale ale");
  body = addLine(body, "fermentables", { ...newLine({ type: "fermentable", ...fermentables[0] }, "f", 60), massKg: 5 });
  body = addLine(body, "hops", { ...newLine({ type: "hop", ...hops[0] }, "h", 60), massG: 30 });
  return addLine(body, "yeasts", newLine({ type: "yeast", ...yeasts[0] }, "y", 60));
}

const numbers = computeNumbers(filled(), PRESET)!;

describe("computeWater", () => {
  it("gives exactly the engine output for the same inputs and the numbers' volumes", () => {
    const body: RecipeBody = {
      ...filled(),
      water: {
        sourceProfileId: "src",
        targetProfileId: null,
        mashSalts: { ...noSalts(), gypsum: 3, bakingSoda: 1.5 },
        spargeSalts: { ...noSalts(), calciumChloride: 2 },
      },
    };
    const outcome = computeWater(body, [SOURCE, TARGET], numbers)!;
    expect(outcome.result).toEqual(
      calculateWater({
        source: toEngineSource(SOURCE.body),
        mashSalts: { ...noSalts(), gypsum: 3, bakingSoda: 1.5 },
        spargeSalts: { ...noSalts(), calciumChloride: 2 },
        mashVolumeL: numbers.mashL,
        spargeVolumeL: numbers.spargeL,
      }),
    );
    expect(outcome.target).toBeNull();
    expect(outcome.result.mash.raUnverified).toBe(true);
    expect(outcome.result.sparge.raUnverified).toBe(false);
  });

  it("derives the target from the engine with no salts", () => {
    const body: RecipeBody = { ...filled(), water: { ...filled().water, sourceProfileId: "src", targetProfileId: "tgt" } };
    const outcome = computeWater(body, [SOURCE, TARGET], numbers)!;
    expect(outcome.target).toEqual(
      calculateWater({
        source: toEngineSource(TARGET.body),
        mashSalts: noSalts(),
        spargeSalts: noSalts(),
        mashVolumeL: numbers.mashL,
        spargeVolumeL: numbers.spargeL,
      }),
    );
  });

  it("computes nothing without a source, a known source or volumes", () => {
    const body = filled();
    expect(computeWater(body, [SOURCE], numbers)).toBeNull();
    expect(computeWater({ ...body, water: { ...body.water, sourceProfileId: "gone" } }, [SOURCE], numbers)).toBeNull();
    expect(computeWater({ ...body, water: { ...body.water, sourceProfileId: "src" } }, [SOURCE], null)).toBeNull();
  });

  it("ignores a target whose profile was deleted", () => {
    const body: RecipeBody = { ...filled(), water: { ...filled().water, sourceProfileId: "src", targetProfileId: "gone" } };
    expect(computeWater(body, [SOURCE], numbers)!.target).toBeNull();
  });
});
