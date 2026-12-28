import { strikeTemperature } from "./volumes";

export const DEFAULT_GRAIN_TEMPERATURE_C = 20;
export const SPARGE_WATER_C = 75;
export const BOIL_C = 100;
export const DEFAULT_PITCH_C = 19;
export const HYDROMETER_C = 20;

/**
 * Strike temperature for the whole mash water, dead space included. Null without grain.
 *
 * @formula Palmer strike water with r = mash water / grain mass
 * @catalogue 4.5
 * @source Palmer, How to Brew
 */
export function mashStrikeTemperature(
  targetC: number,
  grainTemperatureC: number,
  mashL: number,
  grainKg: number,
): number | null {
  if (!(grainKg > 0) || !(mashL > 0)) return null;
  return strikeTemperature(targetC, grainTemperatureC, mashL / grainKg);
}
