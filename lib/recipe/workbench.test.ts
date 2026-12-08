import { calculateRecipe, ebcToSrm } from "@krausenbrew/brew-calc";
import { starters, type Starter } from "@krausenbrew/catalog";
import { describe, expect, it } from "vitest";
import { PRESET } from "../equipment/preset";
import { toEngineInputs } from "./body";
import { starterToBody } from "./starter";
import { format } from "./style-fit";
import {
  beerColour,
  formatGrams,
  formatKg,
  MAX_G,
  MAX_KG,
  solveTarget,
  starterAmounts,
  TARGET_RANGE,
  targetPosition,
  workbenchNumbers,
  type Amounts,
} from "./workbench";

const cases = starters.map((starter) => [starter.slug, starter] as const);

function engine(starter: Starter) {
  const { recipe, equipment } = toEngineInputs(starterToBody(starter), PRESET);
  const { og, fg, abv, ibu, ebc } = calculateRecipe(recipe, equipment);
  return { og, fg, abv, ibu, ebc };
}

function pick(numbers: ReturnType<typeof workbenchNumbers>) {
  if (!numbers) throw new Error("no numbers");
  const { og, fg, abv, ibu, ebc } = numbers;
  return { og, fg, abv, ibu, ebc };
}

describe("workbenchNumbers", () => {
  it.each(cases)("%s: at the starter's own amounts equals calculateRecipe", (_slug, starter) => {
    const amounts = starterAmounts(starter);
    expect(Object.keys(amounts)).toEqual([
      ...starter.fermentables.map((_, index) => `f-${index + 1}`),
      ...starter.hops.map((_, index) => `h-${index + 1}`),
    ]);
    expect(pick(workbenchNumbers(starter, amounts))).toEqual(engine(starter));
  });

  it.each(cases)("%s: after changing one hop and one fermentable equals calculateRecipe", (_slug, starter) => {
    const amounts = { ...starterAmounts(starter), "f-1": 2.35, "h-1": 77 };
    const changed: Starter = {
      ...starter,
      fermentables: starter.fermentables.map((line, index) => (index === 0 ? { ...line, massKg: 2.35 } : line)),
      hops: starter.hops.map((line, index) => (index === 0 ? { ...line, massG: 77 } : line)),
    };
    const numbers = pick(workbenchNumbers(starter, amounts));
    expect(numbers).toEqual(engine(changed));
    expect(numbers).not.toEqual(engine(starter));
    expect(workbenchNumbers(starter, amounts)?.srm).toBe(ebcToSrm(numbers.ebc));
  });

  it("with every fermentable at 0 gives OG 1.000 and ABV 0.0 without throwing", () => {
    const starter = starters[0];
    const amounts = { ...starterAmounts(starter) };
    for (const index of starter.fermentables.keys()) amounts[`f-${index + 1}`] = 0;
    const numbers = workbenchNumbers(starter, amounts);
    expect(numbers).not.toBeNull();
    expect(format("og", numbers!.og)).toBe("1.000");
    expect(format("abv", numbers!.abv)).toBe("0.0");
  });
});

describe("beerColour", () => {
  it("clamps to the first entry at SRM 0 and below and the last at 40 and above", () => {
    expect(beerColour(0)).toBe("#FFE699");
    expect(beerColour(-5)).toBe("#FFE699");
    expect(beerColour(1)).toBe("#FFE699");
    expect(beerColour(40)).toBe("#36080A");
    expect(beerColour(400)).toBe("#36080A");
    expect(beerColour(2.4)).toBe("#FFD878");
  });

  it.each(cases)("%s: gives a #RRGGBB colour", (_slug, starter) => {
    const numbers = workbenchNumbers(starter, starterAmounts(starter));
    expect(beerColour(numbers!.srm)).toMatch(/^#[0-9A-F]{6}$/);
  });
});

function solved(result: ReturnType<typeof solveTarget>): Amounts {
  if (!("amounts" in result)) throw new Error(result.reason);
  return result.amounts;
}

describe("solveTarget", () => {
  const citra = starters[0];
  const porter = starters.find((starter) => starter.slug === "brown-porter")!;

  it("IBU 45 on the Citra pale ale scales the boil and whirlpool hops only", () => {
    const amounts = starterAmounts(citra);
    const result = solved(solveTarget(citra, amounts, "ibu", 45));
    expect(Math.abs(workbenchNumbers(citra, result)!.ibu - 45)).toBeLessThan(0.5);
    const dry = citra.hops.findIndex((line) => line.use === "dryHop");
    expect(result[`h-${dry + 1}`]).toBe(amounts[`h-${dry + 1}`]);
    for (const index of citra.fermentables.keys()) expect(result[`f-${index + 1}`]).toBe(amounts[`f-${index + 1}`]);
    expect(result["h-1"]).not.toBe(amounts["h-1"]);
  });

  it("OG 1.060 on the Citra pale ale reaches 1.060", () => {
    const result = solved(solveTarget(citra, starterAmounts(citra), "og", 1.06));
    expect(Math.abs(workbenchNumbers(citra, result)!.og - 1.06)).toBeLessThanOrEqual(0.001);
  });

  it("EBC 30 on the brown porter reaches 30 EBC at the same OG", () => {
    const amounts = starterAmounts(porter);
    const before = workbenchNumbers(porter, amounts)!;
    const after = workbenchNumbers(porter, solved(solveTarget(porter, amounts, "ebc", 30)))!;
    expect(Math.abs(after.ebc - 30)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.og - before.og)).toBeLessThanOrEqual(0.001);
  });

  it("gives the IBU reason when every hop is a dry hop", () => {
    const dryOnly: Starter = { ...citra, hops: citra.hops.filter((line) => line.use === "dryHop") };
    expect(solveTarget(dryOnly, starterAmounts(dryOnly), "ibu", 30)).toEqual({
      reason: "No hops in this recipe can add bitterness.",
    });
  });

  it("gives the OG reason when every fermentable is 0 kg", () => {
    const amounts = { ...starterAmounts(citra) };
    for (const index of citra.fermentables.keys()) amounts[`f-${index + 1}`] = 0;
    expect(solveTarget(citra, amounts, "og", 1.05)).toEqual({ reason: "Add some malt before setting a gravity." });
  });

  it("gives the EBC reason for 100 EBC on the Citra pale ale", () => {
    expect(solveTarget(citra, starterAmounts(citra), "ebc", 100)).toEqual({
      reason: "This grain bill can't reach that colour.",
    });
  });

  it("refuses a target past the ingredient slider maxima and leaves the input amounts alone", () => {
    const amounts = starterAmounts(citra);
    const copy = { ...amounts };
    expect(solveTarget(citra, amounts, "og", 1.12)).toEqual({
      reason: "That needs more of one ingredient than its slider allows.",
    });
    expect(amounts).toEqual(copy);
    const pils = starters.find((starter) => starter.slug === "czech-pils")!;
    expect(solveTarget(pils, starterAmounts(pils), "ibu", 120)).toEqual({
      reason: "That needs more of one ingredient than its slider allows.",
    });
    expect(MAX_KG).toBe(8);
    expect(MAX_G).toBe(150);
  });

  it("returns a new amounts map without mutating its input", () => {
    const amounts = starterAmounts(citra);
    const copy = { ...amounts };
    const result = solved(solveTarget(citra, amounts, "ibu", 45));
    expect(result).not.toBe(amounts);
    expect(amounts).toEqual(copy);
  });

  it.each(cases)("%s: its own IBU, OG and EBC sit inside the target slider ranges", (_slug, starter) => {
    const numbers = workbenchNumbers(starter, starterAmounts(starter))!;
    for (const key of ["ibu", "og", "ebc"] as const) {
      expect(numbers[key]).toBeGreaterThanOrEqual(TARGET_RANGE[key].min);
      expect(numbers[key]).toBeLessThanOrEqual(TARGET_RANGE[key].max);
    }
  });
});

describe("targetPosition", () => {
  it("snaps an engine value onto the target slider's steps and range", () => {
    expect(targetPosition("ebc", 9.392)).toBe(9);
    expect(targetPosition("ibu", 37.6)).toBe(38);
    expect(targetPosition("og", 1.0556942)).toBe(1.056);
    expect(targetPosition("og", 1)).toBe(1.02);
    expect(targetPosition("ebc", 140)).toBe(100);
  });
});

describe("amount formatters", () => {
  it("never show a positive amount as zero, and show zero as zero", () => {
    expect(formatGrams(0.4)).toBe("<1\u00a0g");
    expect(formatGrams(1e-120)).toBe("<1\u00a0g");
    expect(formatGrams(0)).toBe("0\u00a0g");
    expect(formatGrams(57.956)).toBe("58\u00a0g");
    expect(formatKg(0.004)).toBe("<0.01\u00a0kg");
    expect(formatKg(1e-120)).toBe("<0.01\u00a0kg");
    expect(formatKg(0)).toBe("0.00\u00a0kg");
    expect(formatKg(4.4)).toBe("4.40\u00a0kg");
    expect(formatKg(5.156929)).toBe("5.16\u00a0kg");
  });
});
