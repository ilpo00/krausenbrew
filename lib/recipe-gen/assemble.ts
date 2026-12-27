import {
  apparentAttenuation,
  calculateRecipe,
  scaleFermentablesForColour,
  scaleFermentablesForOg,
  scaleHopsForIbu,
  type Equipment,
  type Recipe,
} from "@krausenbrew/brew-calc";
import { dryStyles, type IngredientType } from "@krausenbrew/catalog";
import type { EquipmentBody } from "../equipment/body";
import { roundHopG, roundKg, roundMisc } from "../batch/format";
import type { OwnLibrary } from "../library/repository";
import { newRecipeBody, toEngineInputs, type FermentableLine, type HopLine, type RecipeBody, type YeastLine } from "../recipe/body";
import { computeNumbers, type Numbers } from "../recipe/calc";
import { newLine } from "../recipe/edit";
import type { RecipeIntent } from "./intent";
import { closeMatches, resolveIngredient } from "./resolve";
import type { Selections } from "./selections";

export type Finding =
  | { kind: "unresolved"; line: "fermentable" | "hop" | "yeast"; id: string; matches: string[] }
  | { kind: "unresolved-style"; id: string }
  | { kind: "solver-null"; solver: "og" | "colour" | "ibu" }
  | { kind: "not-computed" }
  | { kind: "target-miss"; target: "og" | "ibu" | "ebc"; aimed: number; computed: number }
  | { kind: "dms"; pilsPercent: number; boilTimeMin: number }
  | { kind: "drier-than-yeast"; yeastPercent: number; effectivePercent: number };

export type Assembly = { body: RecipeBody; numbers: Numbers | null; findings: Finding[] };
export type AssembleOptions = { dryHopGPerL: number; dryHop?: Selections["dryHop"] };

const START_KG_PER_L = 0.2;
const DRY_HOP_G_PER_L_MIN = 0.5;
const DRY_HOP_G_PER_L_MAX = 20;
const DMS_BOIL_TIME_MIN = 60;
const DMS_PILS_PERCENT = 50;
export const DRIER_NOTE_POINTS = 0.05;
export const TOLERANCE = { og: 0.003, ibu: 3, ebc: 4 } as const;

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function isDryStyle(style: RecipeIntent["style"], own: OwnLibrary): boolean {
  const name = style.kind === "text" ? style.text : own.styles.find((item) => item.id === style.id)?.name;
  if (!name) return false;
  const text = name.trim().replace(/\s+/g, " ");
  return dryStyles.some((entry) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(entry)}(?![\\p{L}\\p{N}])`, "iu").test(text));
}

export function assembleRecipe(
  intent: RecipeIntent,
  equipment: EquipmentBody,
  options: AssembleOptions,
  own: OwnLibrary = { ingredients: [], styles: [] },
): Assembly {
  const { dryHopGPerL, dryHop } = options;
  if (!Number.isFinite(dryHopGPerL) || dryHopGPerL < DRY_HOP_G_PER_L_MIN || dryHopGPerL > DRY_HOP_G_PER_L_MAX) {
    throw new RangeError(`dryHopGPerL must be from ${DRY_HOP_G_PER_L_MIN} to ${DRY_HOP_G_PER_L_MAX} g/L; got ${dryHopGPerL}.`);
  }
  const findings: Finding[] = [];
  const { targets, style } = intent;

  const resolveAll = <T extends { id: string }>(type: IngredientType, lines: T[]) =>
    lines.flatMap((entry) => {
      const source = resolveIngredient(type, entry.id, own);
      if (!source) findings.push({ kind: "unresolved", line: type, id: entry.id, matches: closeMatches(type, entry.id) });
      return source ? [{ entry, source }] : [];
    });

  const ownStyle = style.kind === "own" && own.styles.some((item) => item.id === style.id);
  if (style.kind === "own" && !ownStyle) findings.push({ kind: "unresolved-style", id: style.id });

  const base = { ...newRecipeBody(intent.name), boilTimeMin: intent.boilTimeMin };
  const grist = resolveAll("fermentable", intent.fermentables);
  const shareTotal = grist.reduce((sum, { entry }) => sum + entry.sharePercent, 0);
  const intentShareTotal = intent.fermentables.reduce((sum, entry) => sum + entry.sharePercent, 0);
  const pilsShare = grist.filter(({ source }) => /pils/i.test(source.name)).reduce((sum, { entry }) => sum + entry.sharePercent, 0);
  const pilsPercent = (pilsShare / intentShareTotal) * 100;
  if (intent.boilTimeMin < DMS_BOIL_TIME_MIN && pilsPercent > DMS_PILS_PERCENT) {
    findings.push({ kind: "dms", pilsPercent, boilTimeMin: intent.boilTimeMin });
  }
  const hopping = resolveAll("hop", dryHop === "out" ? intent.hops.filter((hop) => hop.role !== "dryHop") : intent.hops);
  const dryCount = hopping.filter(({ entry }) => entry.role === "dryHop").length;

  let body: RecipeBody = {
    ...base,
    styleId: ownStyle ? style.id : null,
    batchSizeL: targets.batchSizeL,
    fermentables: grist.map(({ entry, source }, index): FermentableLine => ({
      ...(newLine(source, `f-${index + 1}`, base.boilTimeMin) as FermentableLine),
      use: entry.use,
      massKg: roundKg((entry.sharePercent / shareTotal) * START_KG_PER_L * targets.batchSizeL),
    })),
    hops: hopping.map(({ entry, source }, index): HopLine => {
      const line = newLine(source, `h-${index + 1}`, base.boilTimeMin) as HopLine;
      switch (entry.role) {
        case "dryHop":
          return { ...line, use: "dryHop", timeMin: 0, massG: roundHopG((dryHopGPerL * targets.batchSizeL) / dryCount) };
        case "hopStand":
          return { ...line, use: "hopStand", timeMin: entry.timeMin, temperatureC: entry.temperatureC, massG: 1 };
        case "firstWort":
          return { ...line, use: "firstWort", timeMin: 0, massG: 1 };
        case "boil":
          return { ...line, use: "boil", timeMin: entry.timeMin, massG: 1 };
      }
    }),
    yeasts: resolveAll("yeast", [{ id: intent.yeast }]).map(
      ({ source }) => newLine(source, "y-1", base.boilTimeMin) as YeastLine,
    ),
    mashSteps: intent.mashSteps.map((step, index) => ({ id: `mash-step-${index + 1}`, ...step })),
    fermentationSteps: intent.fermentationSteps.map((step, index) => ({ id: `ferm-${index + 1}`, ...step })),
    misc: intent.misc.map((line, index) => ({ id: `misc-${index + 1}`, ...line, amount: roundMisc(line.amount) })),
  };

  const solve = (solver: "og" | "colour" | "ibu", run: (recipe: Recipe, engine: Equipment) => Recipe | null) => {
    const inputs = toEngineInputs(body, equipment);
    const result = run(inputs.recipe, inputs.equipment);
    if (!result) {
      findings.push({ kind: "solver-null", solver });
      return;
    }
    body = {
      ...body,
      fermentables: body.fermentables.map((line, index) => ({ ...line, massKg: roundKg(result.fermentables[index].massKg) })),
      hops: body.hops.map((line, index) => ({ ...line, massG: roundHopG(result.hops[index].massG) })),
    };
  };

  const solving = body.fermentables.length > 0;
  if (solving) solve("og", (recipe, engine) => scaleFermentablesForOg(recipe, engine, targets.og));
  const { ebc } = targets;
  if (solving && ebc !== null) solve("colour", (recipe, engine) => scaleFermentablesForColour(recipe, engine, ebc));

  const inputs = toEngineInputs(body, equipment);
  const ibuPerGram = calculateRecipe(inputs.recipe, inputs.equipment).hopIbu;
  body = {
    ...body,
    hops: body.hops.map((line, index) =>
      line.use === "dryHop"
        ? line
        : { ...line, massG: ibuPerGram[index] > 0 ? roundHopG(hopping[index].entry.bitternessPercent / ibuPerGram[index]) : 0 },
    ),
  };
  if (solving && body.hops.length > 0) solve("ibu", (recipe, engine) => scaleHopsForIbu(recipe, engine, targets.ibu));

  const numbers = computeNumbers(body, equipment);
  if (!numbers) {
    findings.push({ kind: "not-computed" });
    return { body, numbers, findings };
  }
  const check = (target: "og" | "ibu" | "ebc", aimed: number, computed: number) => {
    if (Math.abs(computed - aimed) > TOLERANCE[target]) findings.push({ kind: "target-miss", target, aimed, computed });
  };
  check("og", targets.og, numbers.og);
  check("ibu", targets.ibu, numbers.ibu);
  if (ebc !== null) check("ebc", ebc, numbers.ebc);
  const { recipe } = toEngineInputs(body, equipment);
  if (recipe.yeasts.length > 0 && !isDryStyle(style, own)) {
    const yeastMean = recipe.yeasts.reduce((sum, yeast) => sum + yeast.attenuation, 0) / recipe.yeasts.length;
    const effective = apparentAttenuation(recipe.yeasts, recipe.mashSteps);
    if (effective - yeastMean >= DRIER_NOTE_POINTS) {
      findings.push({ kind: "drier-than-yeast", yeastPercent: yeastMean * 100, effectivePercent: effective * 100 });
    }
  }
  return { body, numbers, findings };
}
