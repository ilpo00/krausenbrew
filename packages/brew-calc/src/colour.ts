import type { Fermentable } from "./types";
import { EBC_PER_SRM, GAL_PER_L, LB_PER_KG } from "./units";

/**
 * Beer colour in SRM. Morey's equation with the rounded constants (1.49, 0.69) on malt colour
 * in Lovibond and post-boil volume, as the fixtures confirm; the unrounded 1.4922 and 0.6859
 * and the 1.3546 Lovibond conversion do not reproduce them.
 *
 * @formula Morey: SRM = 1.49 x MCU^0.69, MCU = sum(lb x L) / gal
 * @catalogue 3.1
 * @source Morey, Approximating SRM Beer Color of Homebrew (2015)
 */
export function srm(fermentables: Fermentable[], postBoilVolumeL: number): number {
  let mcu = 0;
  for (const f of fermentables) {
    mcu += (f.massKg * LB_PER_KG * f.colourLovibond) / (postBoilVolumeL * GAL_PER_L);
  }
  return 1.49 * Math.pow(mcu, 0.69);
}

/**
 * Malt colour units that give a colour in SRM, the inverse of Morey's equation in `srm`.
 *
 * @formula Morey inverse: MCU = (SRM / 1.49)^(1 / 0.69)
 * @catalogue 3.1
 * @source Morey, Approximating SRM Beer Color of Homebrew (2015)
 */
export function moreyMcu(srmValue: number): number {
  return Math.pow(srmValue / 1.49, 1 / 0.69);
}

/**
 * Colour in EBC from SRM.
 *
 * @formula EBC = SRM x 1.97
 * @catalogue 3.1
 * @source Grainfather EBC calculation article
 */
export function ebc(srmValue: number): number {
  return srmValue * EBC_PER_SRM;
}

/**
 * SRM from colour in EBC, the inverse of `ebc`.
 *
 * @formula SRM = EBC / 1.97
 * @catalogue 3.1
 * @source Grainfather EBC calculation article
 */
export function ebcToSrm(ebcValue: number): number {
  return ebcValue / EBC_PER_SRM;
}
