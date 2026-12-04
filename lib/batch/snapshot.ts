import { ENGINE_VERSION } from "@krausenbrew/brew-calc";
import type { EquipmentOption } from "../recipe/repository";
import type { RecipeBody } from "../recipe/body";
import { computeNumbers } from "../recipe/calc";
import { computeWater, type WaterProfileOption } from "../recipe/water";
import { newBatchBody, type BatchBody } from "./body";

export function buildBatchBody(input: {
  recipeId: string;
  recipe: RecipeBody;
  equipment: readonly EquipmentOption[];
  waterProfiles: readonly WaterProfileOption[];
}): BatchBody | null {
  const { recipeId, recipe, equipment, waterProfiles } = input;
  const kit = equipment.find((profile) => profile.id === recipe.equipmentProfileId);
  if (!kit) return null;
  const numbers = computeNumbers(recipe, kit.body);
  if (!numbers) return null;
  const find = (id: string | null) => waterProfiles.find((profile) => profile.id === id) ?? null;
  return structuredClone(
    newBatchBody({
      recipeId,
      engineVersion: ENGINE_VERSION,
      recipe_snapshot: {
        recipe,
        equipment: { id: kit.id, name: kit.name, body: kit.body },
        water: { source: find(recipe.water.sourceProfileId), target: find(recipe.water.targetProfileId) },
      },
      calc_snapshot: { numbers, water: computeWater(recipe, waterProfiles, numbers) },
    }),
  );
}
