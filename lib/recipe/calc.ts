import { calculateRecipe } from "@krausenbrew/brew-calc";
import type { EquipmentBody } from "../equipment/body";
import { toEngineInputs, type RecipeBody } from "./body";

export type Numbers = {
  og: number;
  fg: number;
  abv: number;
  ibu: number;
  ebc: number;
  preBoilL: number;
  postBoilL: number;
  mashL: number;
  spargeL: number;
};

export function computeNumbers(body: RecipeBody, equipment: EquipmentBody | null): Numbers | null {
  if (!equipment || body.fermentables.length === 0 || body.yeasts.length === 0) return null;
  if (!(body.batchSizeL > 0) || body.boilTimeMin < 0) return null;
  const inputs = toEngineInputs(body, equipment);
  try {
    const { og, fg, abv, ibu, ebc, volumes } = calculateRecipe(inputs.recipe, inputs.equipment);
    const numbers = { og, fg, abv, ibu, ebc, ...volumes };
    return Object.values(numbers).every(Number.isFinite) ? numbers : null;
  } catch {
    return null;
  }
}
