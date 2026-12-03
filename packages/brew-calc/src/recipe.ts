import {
  abv,
  boilGravity,
  apparentAttenuation,
  finalGravity,
  nonFermentableGravity,
  originalGravity,
  preBoilGravity,
} from "./gravity";
import { tinsethHopIbu } from "./bitterness";
import { ebc, srm } from "./colour";
import { mashVolume, preBoilVolume, spargeVolume } from "./volumes";
import type { Equipment, Recipe, RecipeResult } from "./types";

/**
 * Every core number for a recipe on an equipment profile, at full float precision.
 *
 * @formula Aggregate of OG, pre-boil gravity, FG, ABV, Tinseth IBU, Morey colour and volumes
 * @catalogue 1.2
 * @source Formula catalogue sections 1.2, 1.3, 1.5, 1.6, 2.1, 2.6, 3.1, 4.1-4.3
 */
export function calculateRecipe(recipe: Recipe, equipment: Equipment): RecipeResult {
  const postBoilL = recipe.batchSizeL + equipment.lossesL;
  const preBoilL = preBoilVolume(
    recipe.batchSizeL,
    equipment.lossesL,
    equipment.boilOffLPerHour,
    recipe.boilTimeMin,
  );
  const og = originalGravity(recipe.fermentables, recipe.efficiency, postBoilL);
  const preBoil = preBoilGravity(recipe.fermentables, recipe.efficiency, postBoilL, preBoilL);
  const fg = finalGravity(
    og,
    apparentAttenuation(recipe.yeasts, recipe.mashSteps),
    nonFermentableGravity(recipe.fermentables, recipe.efficiency, postBoilL),
  );
  const bigGravity = boilGravity(recipe.fermentables, recipe.efficiency, postBoilL);
  const hopIbu = recipe.hops.map((h) => tinsethHopIbu(h, bigGravity, postBoilL, recipe.boilTimeMin));
  const grainKg = recipe.fermentables
    .filter((f) => f.use === "mash")
    .reduce((sum, f) => sum + f.massKg, 0);
  const mashL = mashVolume(grainKg, equipment);
  const colour = srm(recipe.fermentables, postBoilL);
  return {
    og,
    preBoilGravity: preBoil,
    fg,
    abv: abv(og, fg),
    ibu: hopIbu.reduce((a, b) => a + b, 0),
    hopIbu,
    srm: colour,
    ebc: ebc(colour),
    volumes: {
      postBoilL,
      preBoilL,
      mashL,
      spargeL: spargeVolume(preBoilL, mashL, grainKg, equipment.grainAbsorptionLPerKg),
    },
  };
}
