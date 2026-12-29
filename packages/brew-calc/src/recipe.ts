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
import type { Equipment, Hop, Recipe, RecipeResult } from "./types";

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
  const attenuation = apparentAttenuation(recipe.yeasts, recipe.mashSteps);
  const fg = finalGravity(
    og,
    attenuation,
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
    attenuation,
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

/**
 * Mass in grams of a replacement hop that gives the same IBU as hop line `index` of the recipe, at
 * that line's use, time and temperature and the recipe's boil gravity and post-boil volume. The
 * replacement's own alpha acid and form apply. Returns null for a dry hop, a missing line, or a
 * replacement that adds no bitterness (zero alpha acid or zero utilisation).
 *
 * @formula massG = IBU(old line) / IBU(replacement at 1 g), Tinseth IBU being linear in mass
 * @catalogue 2.1
 * @source Tinseth, Glenn's Hop Utilization Numbers (1997)
 */
export function hopMassForSameIbu(
  recipe: Recipe,
  equipment: Equipment,
  index: number,
  replacement: Hop,
): number | null {
  const old = recipe.hops[index];
  if (!old || old.use === "dryHop") return null;
  const postBoilL = recipe.batchSizeL + equipment.lossesL;
  const bigGravity = boilGravity(recipe.fermentables, recipe.efficiency, postBoilL);
  const target = tinsethHopIbu(old, bigGravity, postBoilL, recipe.boilTimeMin);
  const perGram = tinsethHopIbu(
    { ...replacement, massG: 1, use: old.use, timeMin: old.timeMin, temperatureC: old.temperatureC },
    bigGravity,
    postBoilL,
    recipe.boilTimeMin,
  );
  const massG = target / perGram;
  return perGram > 0 && Number.isFinite(massG) ? massG : null;
}

/**
 * Mass in grams of hop line `index` that brings the recipe's total IBU to `targetIbu`, every other
 * line unchanged. Returns null for a missing line, a line that adds no bitterness, or a target the
 * other lines already exceed.
 *
 * @formula massG = (target - IBU(other lines)) / IBU(line at 1 g), Tinseth IBU being linear in mass
 * @catalogue 2.1
 * @source Tinseth, Glenn's Hop Utilization Numbers (1997)
 */
export function hopMassForTotalIbu(recipe: Recipe, equipment: Equipment, index: number, targetIbu: number): number | null {
  const line = recipe.hops[index];
  if (!line || !Number.isFinite(targetIbu)) return null;
  const ibuWith = (massG: number) =>
    calculateRecipe({ ...recipe, hops: recipe.hops.map((h, i) => (i === index ? { ...h, massG } : h)) }, equipment).ibu;
  const others = ibuWith(0);
  const perGram = ibuWith(1) - others;
  const massG = (targetIbu - others) / perGram;
  return perGram > 0 && Number.isFinite(massG) && massG >= 0 ? massG : null;
}

/**
 * Fewest whole minutes, up to `maxMin`, at which hop line `index` brings the total IBU to within
 * `tolerance` of `targetIbu` or above. Returns null when `maxMin` is not enough.
 *
 * @formula smallest t in 0..maxMin with IBU(recipe with line at t) >= target - tolerance
 * @catalogue 2.1
 * @source Tinseth, Glenn's Hop Utilization Numbers (1997)
 */
export function hopMinutesForTotalIbu(
  recipe: Recipe,
  equipment: Equipment,
  index: number,
  targetIbu: number,
  maxMin: number,
  tolerance = 0.5,
): number | null {
  if (!recipe.hops[index]) return null;
  for (let timeMin = 0; timeMin <= maxMin; timeMin += 1) {
    const hops = recipe.hops.map((h, i) => (i === index ? { ...h, timeMin } : h));
    if (calculateRecipe({ ...recipe, hops }, equipment).ibu >= targetIbu - tolerance) return timeMin;
  }
  return null;
}
