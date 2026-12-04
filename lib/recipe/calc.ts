import { calculateRecipe } from "@krausenbrew/brew-calc";
import type { EquipmentBody } from "../equipment/body";
import { toEngineInputs, type RecipeBody } from "./body";

export type Numbers = { og: number; ibu: number; ebc: number };

export function computeNumbers(body: RecipeBody, equipment: EquipmentBody | null): Numbers | null {
  if (!equipment || body.fermentables.length === 0 || body.yeasts.length === 0) return null;
  if (!(body.batchSizeL > 0) || body.boilTimeMin < 0) return null;
  const inputs = toEngineInputs(body, equipment);
  try {
    const { og, ibu, ebc } = calculateRecipe(inputs.recipe, inputs.equipment);
    return [og, ibu, ebc].every(Number.isFinite) ? { og, ibu, ebc } : null;
  } catch {
    return null;
  }
}
