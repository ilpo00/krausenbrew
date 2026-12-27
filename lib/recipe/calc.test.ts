import { calculateRecipe } from "@krausenbrew/brew-calc";
import { fermentables, hops, yeasts } from "@krausenbrew/catalog";
import { describe, expect, it } from "vitest";
import { PRESET } from "../equipment/preset";
import { newRecipeBody, toEngineInputs, type MashStepLine, type MiscLine, type RecipeBody } from "./body";
import { attenuationInfo, computeNumbers } from "./calc";
import { addLine, newLine } from "./edit";

function filled(): RecipeBody {
  let body = newRecipeBody("Pale ale");
  const malt = newLine({ type: "fermentable", ...fermentables[0] }, "f-1", 60);
  const hop = newLine({ type: "hop", ...hops[0] }, "h-1", 60);
  const yeast = newLine({ type: "yeast", ...yeasts[0] }, "y-1", 60);
  body = addLine(body, "fermentables", { ...malt, massKg: 5 });
  body = addLine(body, "hops", { ...hop, massG: 30 });
  return addLine(body, "yeasts", yeast);
}

const step = (id: string, temperatureC: number): MashStepLine => ({ id, temperatureC, timeMin: null });
const withSteps = (...mashSteps: MashStepLine[]): RecipeBody => ({ ...filled(), mashSteps });
const engineFg = (...temperatures: number[]) => {
  const inputs = toEngineInputs(filled(), PRESET);
  return calculateRecipe({ ...inputs.recipe, mashSteps: temperatures.map((temperatureC) => ({ temperatureC })) }, inputs.equipment).fg;
};

describe("numbers follow the mash steps", () => {
  it("gives identical numbers with and without an explicit single 66 step", () => {
    const legacy: Partial<RecipeBody> = { ...filled() };
    delete legacy.mashSteps;
    expect(computeNumbers(legacy as RecipeBody, PRESET)).toEqual(computeNumbers(withSteps(step("a", 66)), PRESET));
  });

  it("gives identical numbers for an untimed and a 60 min first mash step", () => {
    const timed = (timeMin: number | null) => {
      const inputs = toEngineInputs(withSteps({ ...step("a", 67), timeMin }), PRESET);
      return calculateRecipe(inputs.recipe, inputs.equipment);
    };
    expect(timed(60)).toEqual(timed(null));
  });

  it("moves FG in the direction the engine says for a different temperature", () => {
    const base = computeNumbers(withSteps(step("a", 66)), PRESET)!;
    const changed = computeNumbers(withSteps(step("a", 68)), PRESET)!;
    expect(changed.fg).toBe(engineFg(68));
    expect(Math.sign(changed.fg - base.fg)).toBe(Math.sign(engineFg(68) - engineFg(66)));
    expect(changed.fg).not.toBe(base.fg);
    expect(changed.og).toBe(base.og);
  });

  it("uses the engine's choice among several steps", () => {
    const numbers = computeNumbers(withSteps(step("a", 72), step("b", 64), step("c", 68)), PRESET)!;
    expect(numbers.fg).toBe(engineFg(72, 64, 68));
    expect(numbers.fg).toBe(computeNumbers(withSteps(step("b", 64)), PRESET)!.fg);
  });
});

describe("misc lines do not change the numbers", () => {
  const line = (id: string, stage: MiscLine["stage"], amount: number): MiscLine => ({
    id,
    name: "Whirlfloc",
    amount,
    unit: "g",
    stage,
    timeMin: stage === "boil" ? 10 : null,
    notes: "",
  });

  it("gives identical numbers with and without misc lines", () => {
    const withMisc: RecipeBody = { ...filled(), misc: [line("m1", "boil", 5), line("m2", "fermentation", 900)] };
    expect(computeNumbers(withMisc, PRESET)).toEqual(computeNumbers(filled(), PRESET));
    expect(computeNumbers(withMisc, PRESET)).not.toBeNull();
  });
});

describe("fermentation steps do not change numbers", () => {
  it("gives identical numbers with and without fermentationSteps", () => {
    const withFermentation: RecipeBody = {
      ...filled(),
      fermentationSteps: [
        { id: "a", name: "Primary", temperatureC: 18, days: 10 },
        { id: "b", name: "Cold crash", temperatureC: 2, days: 3 },
      ],
    };
    expect(computeNumbers(withFermentation, PRESET)).toEqual(computeNumbers(filled(), PRESET));
  });
});

describe("attenuationInfo", () => {
  const yeasty = (...temperatures: number[]): RecipeBody => {
    const body = withSteps(...temperatures.map((t, i) => step(`s${i}`, t)));
    return { ...body, yeasts: body.yeasts.map((line) => ({ ...line, attenuation: 0.75 })) };
  };

  it("lifts the effective figure above the yeast's with a 63 C lowest step and sets the hint", () => {
    const info = attenuationInfo(yeasty(63, 67, 76), PRESET)!;
    expect(info.effective).toBeCloseTo(0.851, 2);
    expect(info.yeast).toBe(0.75);
    expect(info.mashC).toBe(63);
    expect(info.hint).toBe(true);
  });

  it("sets no hint for a single 67 C step", () => {
    expect(attenuationInfo(yeasty(67), PRESET)!.hint).toBe(false);
  });

  it("has no mash step and no hint when none lies in the window", () => {
    const info = attenuationInfo(yeasty(58, 78), PRESET)!;
    expect(info.mashC).toBeNull();
    expect(info.hint).toBe(false);
  });

  it("is null when there are no numbers", () => {
    expect(attenuationInfo(yeasty(63), null)).toBeNull();
    expect(attenuationInfo(newRecipeBody("Empty"), PRESET)).toBeNull();
  });
});
