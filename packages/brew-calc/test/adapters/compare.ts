import { calculateRecipe } from "../../src/index";
import { expectedValues } from "./fixtures";
import { toEquipment, toRecipe, type GfRecipe } from "./grainfather";

const FIELDS = ["og", "fg", "srm", "ibu", "abv"] as const;
const IBU_OVERRIDDEN = [425636, 473040, 473044, 505881];

export function failures(recipe: GfRecipe, tolerance: number): string[] {
  const result = calculateRecipe(toRecipe(recipe), toEquipment(recipe));
  const expected = expectedValues(recipe);
  const out = FIELDS.filter((f) => !(Math.abs(result[f] - expected[f]) <= tolerance)).map(
    (f) => `${recipe.id} ${f}: got ${result[f]}, expected ${expected[f]}`,
  );
  recipe.hops.forEach((h, i) => {
    if (IBU_OVERRIDDEN.includes(recipe.id)) return;
    if (!(Math.abs(result.hopIbu[i] - h.ibu) <= tolerance)) {
      out.push(`${recipe.id} hop ${i}: got ${result.hopIbu[i]}, expected ${h.ibu}`);
    }
  });
  return out;
}
