import {
  calculateRecipe,
  scaleFermentablesForColour,
  scaleFermentablesForOg,
  scaleHopsForIbu,
  type Equipment,
  type Recipe,
} from "@krausenbrew/brew-calc";
import type { IngredientType } from "@krausenbrew/catalog";
import type { EquipmentBody } from "../equipment/body";
import type { OwnLibrary } from "../library/repository";
import { newRecipeBody, toEngineInputs, type FermentableLine, type HopLine, type RecipeBody, type YeastLine } from "../recipe/body";
import { computeNumbers, type Numbers } from "../recipe/calc";
import { newLine } from "../recipe/edit";
import type { RecipeIntent } from "./intent";
import { closeMatches, resolveIngredient } from "./resolve";

export type Finding =
  | { kind: "unresolved"; line: "fermentable" | "hop" | "yeast"; id: string; matches: string[] }
  | { kind: "unresolved-style"; id: string }
  | { kind: "solver-null"; solver: "og" | "colour" | "ibu" }
  | { kind: "not-computed" }
  | { kind: "target-miss"; target: "og" | "ibu" | "ebc"; aimed: number; computed: number };

export type Assembly = { body: RecipeBody; numbers: Numbers | null; findings: Finding[] };

const START_KG_PER_L = 0.2;
const DRY_HOP_G_PER_L = 3;
const TOLERANCE = { og: 0.003, ibu: 3, ebc: 4 } as const;

export function assembleRecipe(
  intent: RecipeIntent,
  equipment: EquipmentBody,
  own: OwnLibrary = { ingredients: [], styles: [] },
): Assembly {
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

  const base = newRecipeBody(intent.name);
  const grist = resolveAll("fermentable", intent.fermentables);
  const shareTotal = grist.reduce((sum, { entry }) => sum + entry.sharePercent, 0);
  const hopping = resolveAll("hop", intent.hops);
  const dryCount = hopping.filter(({ entry }) => entry.role === "dryHop").length;

  let body: RecipeBody = {
    ...base,
    styleId: ownStyle ? style.id : null,
    batchSizeL: targets.batchSizeL,
    fermentables: grist.map(({ entry, source }, index): FermentableLine => ({
      ...(newLine(source, `f-${index + 1}`, base.boilTimeMin) as FermentableLine),
      use: entry.use,
      massKg: (entry.sharePercent / shareTotal) * START_KG_PER_L * targets.batchSizeL,
    })),
    hops: hopping.map(({ entry, source }, index): HopLine => {
      const line = newLine(source, `h-${index + 1}`, base.boilTimeMin) as HopLine;
      if (entry.role === "dryHop") {
        return { ...line, use: "dryHop", timeMin: 0, massG: (DRY_HOP_G_PER_L * targets.batchSizeL) / dryCount };
      }
      return { ...line, use: entry.role === "whirlpool" ? "hopStand" : "boil", timeMin: entry.timeMin, massG: 1 };
    }),
    yeasts: resolveAll("yeast", [{ id: intent.yeast }]).map(
      ({ source }) => newLine(source, "y-1", base.boilTimeMin) as YeastLine,
    ),
    mashSteps: intent.mashSteps.map((step, index) => ({ id: `mash-step-${index + 1}`, ...step })),
    fermentationSteps: intent.fermentationSteps.map((step, index) => ({ id: `ferm-${index + 1}`, ...step })),
    misc: intent.misc.map((line, index) => ({ id: `misc-${index + 1}`, ...line })),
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
      fermentables: body.fermentables.map((line, index) => ({ ...line, massKg: result.fermentables[index].massKg })),
      hops: body.hops.map((line, index) => ({ ...line, massG: result.hops[index].massG })),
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
        : { ...line, massG: ibuPerGram[index] > 0 ? hopping[index].entry.bitternessPercent / ibuPerGram[index] : 0 },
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
  return { body, numbers, findings };
}
