import { boilGravity, originalGravity } from "./gravity";
import { tinsethHopIbu } from "./bitterness";
import { ebcToSrm, moreyMcu, srm } from "./colour";
import type { Equipment, Fermentable, Hop, Recipe } from "./types";

function withMasses(recipe: Recipe, fermentableKg: number[], hopG: number[]): Recipe | null {
  if (![...fermentableKg, ...hopG].every((m) => Number.isFinite(m) && m >= 0)) return null;
  return {
    ...recipe,
    fermentables: recipe.fermentables.map((f, i) => ({ ...f, massKg: fermentableKg[i] })),
    hops: recipe.hops.map((h, i) => ({ ...h, massG: hopG[i] })),
  };
}

const hopMasses = (recipe: Recipe) => recipe.hops.map((h) => h.massG);
const fermentableMasses = (recipe: Recipe) => recipe.fermentables.map((f) => f.massKg);

/**
 * Recipe with hop masses scaled so the total IBU is `targetIbu`. Every non-dry-hop line is
 * multiplied by one factor, so each keeps its share of the bitterness; dry hops and the
 * fermentables (so OG, FG, ABV and colour) are held. When every bittering line weighs 0 g, each
 * line that can add bitterness gets an equal share of the target. Returns null for a target that
 * is not finite or is below 0, or when no non-dry line can add bitterness.
 *
 * @formula massG' = massG x targetIbu / IBU, Tinseth IBU being linear in mass
 * @catalogue 2.1
 * @source Tinseth, Glenn's Hop Utilization Numbers (1997)
 */
export function scaleHopsForIbu(recipe: Recipe, equipment: Equipment, targetIbu: number): Recipe | null {
  if (!Number.isFinite(targetIbu) || targetIbu < 0) return null;
  const postBoilL = recipe.batchSizeL + equipment.lossesL;
  const gravity = boilGravity(recipe.fermentables, recipe.efficiency, postBoilL);
  const ibuOf = (h: Hop) => tinsethHopIbu(h, gravity, postBoilL, recipe.boilTimeMin);
  const perGram = recipe.hops.map((h) => (h.use === "dryHop" ? 0 : ibuOf({ ...h, massG: 1 })));
  const contributing = perGram.filter((p) => p > 0).length;
  if (contributing === 0) return null;
  const currentIbu = recipe.hops.reduce((sum, h) => sum + ibuOf(h), 0);
  if (currentIbu > 0) {
    const factor = targetIbu / currentIbu;
    return withMasses(
      recipe,
      fermentableMasses(recipe),
      recipe.hops.map((h) => (h.use === "dryHop" ? h.massG : h.massG * factor)),
    );
  }
  return withMasses(
    recipe,
    fermentableMasses(recipe),
    recipe.hops.map((h, i) => (perGram[i] > 0 ? targetIbu / contributing / perGram[i] : h.massG)),
  );
}

/**
 * Recipe with every fermentable mass scaled by one factor so the OG is `targetOg`. Each line keeps
 * its share of the gravity points. Hops are held, but IBU (through boil gravity), colour, FG and
 * ABV move with the grist. Returns null with no fermentables, with no current gravity points, or
 * for a target that is not finite or not above 1.
 *
 * @formula massKg' = massKg x (targetOg - 1) / (OG - 1), gravity points being linear in mass
 * @catalogue 1.2
 * @source Daniels, Designing Great Beers (1996); Palmer, How to Brew 4th ed. (2017)
 */
export function scaleFermentablesForOg(recipe: Recipe, equipment: Equipment, targetOg: number): Recipe | null {
  if (!Number.isFinite(targetOg) || targetOg <= 1 || recipe.fermentables.length === 0) return null;
  const postBoilL = recipe.batchSizeL + equipment.lossesL;
  const points = originalGravity(recipe.fermentables, recipe.efficiency, postBoilL) - 1;
  if (!(points > 0)) return null;
  const factor = (targetOg - 1) / points;
  return withMasses(
    recipe,
    recipe.fermentables.map((f) => f.massKg * factor),
    hopMasses(recipe),
  );
}

/**
 * Recipe whose colour is `targetEbc` at the same OG. The darkest line (highest Lovibond, first on a
 * tie) gets a new mass and every other fermentable is multiplied by one factor, solved in closed
 * form so the gravity points stay equal and the malt colour units match the target. Hops are held;
 * IBU and FG can still move slightly when extract shifts between late and other lines. Returns
 * null with no fermentables, for a target that is not finite or not above 0, when the other lines
 * add no gravity points, when the darkest line has no more colour per gravity point than the rest,
 * or when the target is out of reach (darker than the darkest line alone, or paler than the
 * recipe without it).
 *
 * @formula k_D x + s G_O = G and c_D x + s M_O = MCU(target), MCU = (SRM / 1.49)^(1 / 0.69)
 * @catalogue 3.1
 * @source Morey, Approximating SRM Beer Color of Homebrew (2015); Daniels, Designing Great Beers (1996)
 */
export function scaleFermentablesForColour(
  recipe: Recipe,
  equipment: Equipment,
  targetEbc: number,
): Recipe | null {
  if (!Number.isFinite(targetEbc) || targetEbc <= 0 || recipe.fermentables.length === 0) return null;
  const postBoilL = recipe.batchSizeL + equipment.lossesL;
  const pointsPerKg = (f: Fermentable) =>
    originalGravity([{ ...f, massKg: 1 }], recipe.efficiency, postBoilL) - 1;
  const mcuPerKg = (f: Fermentable) => moreyMcu(srm([{ ...f, massKg: 1 }], postBoilL));
  const dark = recipe.fermentables.reduce(
    (best, f, i) => (f.colourLovibond > recipe.fermentables[best].colourLovibond ? i : best),
    0,
  );
  const darkLine = recipe.fermentables[dark];
  const kD = pointsPerKg(darkLine);
  const cD = mcuPerKg(darkLine);
  let pointsTotal = 0;
  let pointsOther = 0;
  let mcuOther = 0;
  recipe.fermentables.forEach((f, i) => {
    const points = pointsPerKg(f) * f.massKg;
    pointsTotal += points;
    if (i === dark) return;
    pointsOther += points;
    mcuOther += mcuPerKg(f) * f.massKg;
  });
  if (!(pointsOther > 0)) return null;
  const det = kD * mcuOther - cD * pointsOther;
  if (!(det < 0)) return null;
  const targetMcu = moreyMcu(ebcToSrm(targetEbc));
  const darkKg = (pointsTotal * mcuOther - pointsOther * targetMcu) / det;
  const scale = (kD * targetMcu - cD * pointsTotal) / det;
  if (!Number.isFinite(scale) || scale < 0) return null;
  return withMasses(
    recipe,
    recipe.fermentables.map((f, i) => (i === dark ? darkKg : f.massKg * scale)),
    hopMasses(recipe),
  );
}
