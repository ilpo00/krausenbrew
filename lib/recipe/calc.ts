import { calculateRecipe, lowestMashStepInWindowC } from "@krausenbrew/brew-calc";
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

export type AttenuationInfo = { effective: number; yeast: number; mashC: number | null; hint: boolean };

const HINT_GAP = 0.03;

export function attenuationInfo(body: RecipeBody, equipment: EquipmentBody | null): AttenuationInfo | null {
  if (computeNumbers(body, equipment) === null || !equipment) return null;
  const inputs = toEngineInputs(body, equipment);
  const { attenuation } = calculateRecipe(inputs.recipe, inputs.equipment);
  const yeast = inputs.recipe.yeasts.reduce((sum, y) => sum + y.attenuation, 0) / inputs.recipe.yeasts.length;
  const mashC = lowestMashStepInWindowC(inputs.recipe.mashSteps);
  return { effective: attenuation, yeast, mashC, hint: mashC !== null && Math.abs(attenuation - yeast) >= HINT_GAP - 1e-9 };
}
