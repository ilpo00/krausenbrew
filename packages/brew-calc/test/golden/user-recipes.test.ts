import { expect, it } from "vitest";
import { failures } from "../adapters/compare";
import { RECIPES_MATCHED } from "../../../../lib/home/proof";
import { expectedValues, userRecipes } from "../adapters/fixtures";

const TOLERANCE = 1e-9;

it("matches the 43 user recipes", () => {
  const recipes = userRecipes();
  const failed = recipes.flatMap((r) => failures(r, TOLERANCE));
  const failedIds = new Set(failed.map((f) => f.split(" ")[0]));
  console.log(`golden: ${recipes.length - failedIds.size}/${recipes.length}`);
  expect(failed).toEqual([]);
  expect(recipes).toHaveLength(RECIPES_MATCHED);
});

it("uses the live-engine FG for the lowest in-range mash step", () => {
  const byId = new Map(userRecipes().map((r) => [r.id, r]));
  expect(expectedValues(byId.get(602430)!).fg).toBeCloseTo(0.9952700866788924, 12);
  expect(expectedValues(byId.get(970328)!).fg).toBeCloseTo(1.0059082473662186, 12);
});
