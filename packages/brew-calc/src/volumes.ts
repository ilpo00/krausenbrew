import type { Equipment } from "./types";

/**
 * Pre-boil volume: batch size plus post-boil losses plus boil-off. No shrinkage.
 *
 * @formula V_preboil = V_batch + losses + boilOff_L/h x boil_min / 60
 * @catalogue 4.1
 * @source Grainfather, What are the calculations used in the Recipe Creator
 */
export function preBoilVolume(
  batchSizeL: number,
  lossesL: number,
  boilOffLPerHour: number,
  boilTimeMin: number,
): number {
  return batchSizeL + lossesL + (boilOffLPerHour * boilTimeMin) / 60;
}

/**
 * Mash water volume.
 *
 * @formula V_mash = grain_kg x ratio + dead space
 * @catalogue 4.2
 * @source Grainfather, Calculation - Mash and Sparge Water Volume
 */
export function mashVolume(grainKg: number, equipment: Pick<Equipment, "mashRatioLPerKg" | "mashDeadSpaceL">): number {
  return grainKg * equipment.mashRatioLPerKg + equipment.mashDeadSpaceL;
}

/**
 * Sparge water volume.
 *
 * @formula V_sparge = V_preboil - V_mash + grain_kg x absorption
 * @catalogue 4.3
 * @source Grainfather, Calculation - Mash and Sparge Water Volume
 */
export function spargeVolume(
  preBoilL: number,
  mashL: number,
  grainKg: number,
  grainAbsorptionLPerKg: number,
): number {
  return preBoilL - mashL + grainKg * grainAbsorptionLPerKg;
}

/**
 * Single-infusion strike water temperature in C. Grainfather is not the oracle for this number;
 * it is tested against the published formula only.
 *
 * @formula Palmer strike water: T_w = (0.41 / r) x (T_target - T_grain) + T_target, r in L/kg
 * @catalogue 4.5
 * @source Palmer, How to Brew
 */
export function strikeTemperature(
  targetC: number,
  grainTemperatureC: number,
  mashRatioLPerKg: number,
): number {
  return (PALMER_METRIC_CONSTANT / mashRatioLPerKg) * (targetC - grainTemperatureC) + targetC;
}

export const PALMER_METRIC_CONSTANT = 0.41;
