import type { Fermentable, MashStep, Yeast } from "./types";
import { GAL_PER_L, LB_PER_KG } from "./units";

export const MASH_WINDOW_MIN_C = 59;
export const MASH_WINDOW_MAX_C = 72.5;
export const FG_CENTRE_C = 67.5;
export const FG_SLOPE_PER_C = 0.0225;
export const DEFAULT_ATTENUATION = 0.75;
export const STEEP_EFFICIENCY = 0.5;

function gravityUnits(
  fermentables: Fermentable[],
  efficiency: number,
  volumeL: number,
  include: (f: Fermentable) => boolean,
): number {
  let points = 0;
  for (const f of fermentables) {
    if (!include(f)) continue;
    const eff = f.use === "mash" ? efficiency : f.use === "steep" ? STEEP_EFFICIENCY : 1;
    points += f.potentialPpg * f.massKg * LB_PER_KG * eff;
  }
  return points / (volumeL * GAL_PER_L);
}

/**
 * Original (post-boil) gravity from extract potential, mass, efficiency and post-boil volume.
 * Mashed fermentables use the recipe efficiency, steeped ones 50 %, and extract and late additions
 * 100 % (probe 01).
 *
 * @formula Original gravity: GU = sum(PPG x lb) / gal x efficiency
 * @catalogue 1.2
 * @source Daniels, Designing Great Beers (1996); Palmer, How to Brew 4th ed. (2017)
 */
export function originalGravity(
  fermentables: Fermentable[],
  efficiency: number,
  postBoilVolumeL: number,
): number {
  return 1 + gravityUnits(fermentables, efficiency, postBoilVolumeL, () => true) / 1000;
}

/**
 * Gravity points (as SG - 1) from non-fermentable fermentables such as lactose and maltodextrin.
 * They count in OG but are excluded from attenuation.
 *
 * @formula Non-fermentable gravity: GU = sum(PPG x lb) / gal x efficiency, non-fermentables only
 * @catalogue 1.5
 * @source Grainfather OG/FG calculation article
 */
export function nonFermentableGravity(
  fermentables: Fermentable[],
  efficiency: number,
  postBoilVolumeL: number,
): number {
  return gravityUnits(fermentables, efficiency, postBoilVolumeL, (f) => !f.fermentable) / 1000;
}

/**
 * Gravity of the kettle wort without late additions, on the post-boil volume. The fixtures
 * show this, not the OG or an OG/pre-boil average, is the gravity Tinseth's bigness uses.
 *
 * @formula Boil gravity: GU = sum(PPG x lb) / gal x efficiency, late additions excluded
 * @catalogue 2.1
 * @source Grainfather IBU calculation article; settled by the golden fixtures
 */
export function boilGravity(
  fermentables: Fermentable[],
  efficiency: number,
  postBoilVolumeL: number,
): number {
  return (
    1 + gravityUnits(fermentables, efficiency, postBoilVolumeL, (f) => f.use !== "late") / 1000
  );
}

/**
 * Pre-boil gravity by conservation of sugar. Late additions are excluded.
 *
 * @formula Pre-boil gravity: (PreBoilSG - 1) x V_preboil = (OG - 1) x V_postboil
 * @catalogue 1.3
 * @source Daniels, Designing Great Beers (1996)
 */
export function preBoilGravity(
  fermentables: Fermentable[],
  efficiency: number,
  postBoilVolumeL: number,
  preBoilVolumeL: number,
): number {
  const gu = gravityUnits(fermentables, efficiency, postBoilVolumeL, (f) => f.use !== "late");
  return 1 + (gu * postBoilVolumeL) / preBoilVolumeL / 1000;
}

/**
 * Apparent attenuation adjusted for mash temperature. Uses the mean yeast attenuation. The
 * adjustment uses the lowest mash step inside the 59 C (inclusive) to 72.5 C (exclusive) window;
 * with no step in the window (probe 04: 58 / 72.5 / 78 C) there is no adjustment. With no yeast the
 * attenuation is a flat 75 % and is not adjusted (probe 05, recipe 1148916).
 *
 * @formula Apparent attenuation: A = A_yeast - 0.0225 x (T_mash - 67.5)
 * @catalogue 1.5
 * @source Grainfather FG calculation article citing Lewis & Young, Brewing 2nd ed. (2002); Palmer (2017)
 */
export function apparentAttenuation(yeasts: Yeast[], mashSteps: MashStep[]): number {
  if (yeasts.length === 0) return DEFAULT_ATTENUATION;
  const base = yeasts.reduce((sum, y) => sum + y.attenuation, 0) / yeasts.length;
  const lowest = lowestMashStepInWindowC(mashSteps);
  if (lowest === null) return base;
  return base - FG_SLOPE_PER_C * (lowest - FG_CENTRE_C);
}

/**
 * Lowest mash step temperature inside the attenuation window, or null when none is inside.
 *
 * @formula T_lowest = min(T) for 59 <= T < 72.5
 * @catalogue 1.5
 * @source Grainfather FG calculation article citing Lewis & Young, Brewing 2nd ed. (2002); Palmer (2017)
 */
export function lowestMashStepInWindowC(mashSteps: MashStep[]): number | null {
  const inWindow = mashSteps
    .map((s) => s.temperatureC)
    .filter((t) => t >= MASH_WINDOW_MIN_C && t < MASH_WINDOW_MAX_C);
  return inWindow.length === 0 ? null : Math.min(...inWindow);
}

/**
 * Final gravity estimate. Not clamped at 1.000. The non-fermentable gravity is held out of the
 * attenuated part (probe 01).
 *
 * @formula Final gravity: FG = OG - (OG - 1 - nonFermentable) x A
 * @catalogue 1.5
 * @source Grainfather FG calculation article citing Lewis & Young, Brewing 2nd ed. (2002); Palmer (2017)
 */
export function finalGravity(og: number, attenuation: number, nonFermentableGravityPoints = 0): number {
  return og - (og - 1 - nonFermentableGravityPoints) * attenuation;
}

/**
 * Alcohol by volume, standard formula.
 *
 * @formula ABV (standard): (OG - FG) x 131.25
 * @catalogue 1.6
 * @source Papazian, The Complete Joy of Homebrewing; Grainfather ABV calculation article
 */
export function abv(og: number, fg: number): number {
  return (og - fg) * 131.25;
}
