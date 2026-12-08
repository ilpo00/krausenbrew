import { calculateRecipe, ebcToSrm } from "@krausenbrew/brew-calc";
import { starters, type Starter } from "@krausenbrew/catalog";
import { describe, expect, it } from "vitest";
import { PRESET } from "../equipment/preset";
import { toEngineInputs } from "./body";
import { starterToBody } from "./starter";
import { format } from "./style-fit";
import { beerColour, starterAmounts, workbenchNumbers } from "./workbench";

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
