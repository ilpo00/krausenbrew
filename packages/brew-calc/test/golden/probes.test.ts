import { expect, it } from "vitest";
import { failures } from "../adapters/compare";
import { probeRecipes } from "../adapters/fixtures";

const TOLERANCE = 5e-13;

it("matches the five Tinseth probe recipes", () => {
  const recipes = probeRecipes();
  const failed = recipes.flatMap((r) => failures(r, TOLERANCE));
  const failedIds = new Set(failed.map((f) => f.split(" ")[0]));
  console.log(`probes: ${recipes.length - failedIds.size}/${recipes.length}`);
  expect(failed).toEqual([]);
  expect(recipes).toHaveLength(5);
});
