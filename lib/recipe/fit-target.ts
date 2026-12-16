import type { EquipmentBody } from "../equipment/body";
import { parseNumber } from "../library/body";
import { toEngineInputs, type RecipeBody } from "./body";
import { computeNumbers } from "./calc";
import { LIMITS, NBSP } from "./fields";
import { format } from "./style-fit";
import { SOLVERS, TARGET_RANGE, UNREACHABLE, formatGrams, formatKg, type Target } from "./workbench";

export type FitLine = { id: string; name: string; kind: "fermentables" | "hops"; now: string; after: string };

export type FitResult = {
  lines: FitLine[];
  targetNow: string;
  targetAfter: string;
  update: (body: RecipeBody) => RecipeBody;
};

export type FitOutcome = { status: "error" | "unreachable"; message: string } | ({ status: "ok" } & FitResult);

export const TARGETS: readonly Target[] = ["ibu", "og", "ebc"];

export const TARGET_LABEL: Record<Target, { name: string; unit: string }> = {
  ibu: { name: "Bitterness", unit: "IBU" },
  og: { name: "Original gravity", unit: "SG" },
  ebc: { name: "Colour", unit: "EBC" },
};

export const TOO_MUCH_LINE = `That needs more of one ingredient than a line allows (${LIMITS.massKg.max}${NBSP}kg or ${LIMITS.massG.max}${NBSP}g).`;
export const NO_NUMBERS = "Pick equipment and add a fermentable and a yeast to fit a target.";

export function targetError(target: Target): string {
  const { min, max } = TARGET_RANGE[target];
  const { name, unit } = TARGET_LABEL[target];
  return `Enter a number for ${name.toLowerCase()} from ${format(target, min)} to ${format(target, max)}${NBSP}${unit}.`;
}

export function parseTarget(target: Target, text: string): { ok: true; value: number } | { ok: false; error: string } {
  const value = parseNumber(text);
  const { min, max } = TARGET_RANGE[target];
  if (value === null || value < min || value > max) return { ok: false, error: targetError(target) };
  return { ok: true, value };
}

const roundKg = (value: number) => Number(value.toFixed(2));
const roundG = (value: number) => Math.round(value);

export function currentTarget(body: RecipeBody, equipment: EquipmentBody | null, target: Target): string {
  const numbers = computeNumbers(body, equipment);
  return numbers ? format(target, numbers[target]) : "";
}

export function fitToTarget(body: RecipeBody, equipment: EquipmentBody | null, target: Target, text: string): FitOutcome {
  const parsed = parseTarget(target, text);
  if (!parsed.ok) return { status: "error", message: parsed.error };
  const now = computeNumbers(body, equipment);
  if (!equipment || !now) return { status: "unreachable", message: NO_NUMBERS };
  const { recipe, equipment: engineEquipment } = toEngineInputs(body, equipment);
  const solved = SOLVERS[target](recipe, engineEquipment, parsed.value);
  if (!solved) return { status: "unreachable", message: UNREACHABLE[target] };
  const within = (mass: number, max: number) => Number.isFinite(mass) && mass >= 0 && mass <= max;
  const fits =
    solved.fermentables.every((line) => within(line.massKg, LIMITS.massKg.max)) &&
    solved.hops.every((line) => within(line.massG, LIMITS.massG.max));
  if (!fits) return { status: "unreachable", message: TOO_MUCH_LINE };

  const lines: FitLine[] = [];
  const masses = new Map<string, number>();
  body.fermentables.forEach((line, index) => {
    const after = roundKg(solved.fermentables[index].massKg);
    if (roundKg(line.massKg) === after) return;
    masses.set(line.id, after);
    lines.push({ id: line.id, name: line.name, kind: "fermentables", now: formatKg(line.massKg), after: formatKg(after) });
  });
  body.hops.forEach((line, index) => {
    const after = roundG(solved.hops[index].massG);
    if (roundG(line.massG) === after) return;
    masses.set(line.id, after);
    lines.push({ id: line.id, name: line.name, kind: "hops", now: formatGrams(line.massG), after: formatGrams(after) });
  });

  const update = (latest: RecipeBody): RecipeBody => ({
    ...latest,
    fermentables: latest.fermentables.map((line) => (masses.has(line.id) ? { ...line, massKg: masses.get(line.id)! } : line)),
    hops: latest.hops.map((line) => (masses.has(line.id) ? { ...line, massG: masses.get(line.id)! } : line)),
  });
  const after = computeNumbers(update(body), equipment);
  if (!after) return { status: "unreachable", message: NO_NUMBERS };
  return { status: "ok", lines, targetNow: format(target, now[target]), targetAfter: format(target, after[target]), update };
}
