import type { Hop } from "./types";

import { GAL_PER_L } from "./units";

export const DEFAULT_HOP_STAND_C = 90;
export const PELLET_FACTOR = 1.1;
export const FIRST_WORT_FACTOR = 1.1;
export const MASH_HOP_FACTOR = 0.2;
const TINSETH_MG_PER_OZ_PER_GAL = 7490;
const GRAMS_PER_OZ = 28.3495;

/**
 * Hop-stand utilisation relative to a 100 C boil.
 *
 * @formula f(T) = 2.39e11 x exp(-9773 / T_K)
 * @catalogue 2.6
 * @source BeerSmith blog, Hop Utilization in the Whirlpool for Beer Brewing (2019)
 */
export function hopStandFactor(temperatureC: number): number {
  return 2.39e11 * Math.exp(-9773 / (temperatureC + 273.15));
}

/**
 * IBU contribution of one hop addition. Boil, first-wort, mash and hop-stand additions contribute;
 * dry hops contribute 0. A first-wort hop is timed for the whole boil and gets a 1.1 factor; a mash
 * hop gets a 0.2 factor; pellets get 1.1; a hop stand without a temperature uses 90 C.
 *
 * @formula Tinseth: IBU = bigness x boilTime x pelletFactor x AA x oz x 7490 / gal
 * @catalogue 2.1
 * @source Tinseth, Glenn's Hop Utilization Numbers (1997)
 */
export function tinsethHopIbu(
  hop: Hop,
  gravity: number,
  volumeL: number,
  boilTimeMin: number,
): number {
  if (hop.use === "dryHop") return 0;
  const bigness = 1.65 * Math.pow(0.000125, gravity - 1);
  const timeMin = hop.use === "firstWort" ? boilTimeMin : hop.timeMin;
  const boilTime = (1 - Math.exp(-0.04 * timeMin)) / 4.15;
  let utilisation = bigness * boilTime * (hop.form === "pellet" ? PELLET_FACTOR : 1);
  if (hop.use === "firstWort") utilisation *= FIRST_WORT_FACTOR;
  if (hop.use === "mash") utilisation *= MASH_HOP_FACTOR;
  if (hop.use === "hopStand") {
    utilisation *= hopStandFactor(hop.temperatureC ?? DEFAULT_HOP_STAND_C);
  }
  const ounces = hop.massG / GRAMS_PER_OZ;
  return (utilisation * (hop.alphaAcidPercent / 100) * ounces * TINSETH_MG_PER_OZ_PER_GAL) / (volumeL * GAL_PER_L);
}
