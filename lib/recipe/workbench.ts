import {
  ebcToSrm,
  scaleFermentablesForColour,
  scaleFermentablesForOg,
  scaleHopsForIbu,
  type Equipment,
  type Recipe,
} from "@krausenbrew/brew-calc";
import type { Starter } from "@krausenbrew/catalog";
import { KG_DECIMALS, roundHopG, roundKg } from "../batch/format";
import { PRESET } from "../equipment/preset";
import { toEngineInputs, type RecipeBody } from "./body";
import { computeNumbers, type Numbers } from "./calc";
import { NBSP } from "./fields";
import { starterToBody } from "./starter";

export type Amounts = Record<string, number>;
export type WorkbenchNumbers = Numbers & { srm: number };
export type Target = "ibu" | "og" | "ebc";
export type TargetRange = { min: number; max: number; step: number };

export const MAX_KG = 8;
export const MAX_G = 150;
export const TARGET_RANGE: Record<Target, TargetRange> = {
  ibu: { min: 0, max: 120, step: 1 },
  og: { min: 1.02, max: 1.12, step: 0.001 },
  ebc: { min: 2, max: 100, step: 1 },
};

export const SOLVERS: Record<Target, (recipe: Recipe, equipment: Equipment, target: number) => Recipe | null> = {
  ibu: scaleHopsForIbu,
  og: scaleFermentablesForOg,
  ebc: scaleFermentablesForColour,
};

export const UNREACHABLE: Record<Target, string> = {
  ibu: "No hops in this recipe can add bitterness.",
  og: "Add some malt before setting a gravity.",
  ebc: "This grain bill can't reach that colour.",
};

const TOO_MUCH = "That needs more of one ingredient than its slider allows.";

const SRM_HEX = [
  "#FFE699", "#FFD878", "#FFCA5A", "#FFBF42", "#FBB123", "#F8A600", "#F39C00", "#EA8F00", "#E58500", "#DE7C00",
  "#D77200", "#CF6900", "#CB6200", "#C35900", "#BB5100", "#B54C00", "#B04500", "#A63E00", "#A13700", "#9B3200",
  "#952D00", "#8E2900", "#882300", "#821E00", "#7B1A00", "#771900", "#701400", "#6A0E00", "#660D00", "#5E0B00",
  "#5A0A02", "#600903", "#520907", "#4C0505", "#470606", "#440607", "#3F0708", "#3B0607", "#3A070B", "#36080A",
];

export function starterAmounts(starter: Starter): Amounts {
  const body = starterToBody(starter);
  return Object.fromEntries([
    ...body.fermentables.map((line) => [line.id, line.massKg]),
    ...body.hops.map((line) => [line.id, line.massG]),
  ]);
}

function bodyWith(starter: Starter, amounts: Amounts): RecipeBody {
  const body = starterToBody(starter);
  return {
    ...body,
    fermentables: body.fermentables.map((line) => ({ ...line, massKg: roundKg(amounts[line.id]) })),
    hops: body.hops.map((line) => ({ ...line, massG: roundHopG(amounts[line.id]) })),
  };
}

export function workbenchNumbers(starter: Starter, amounts: Amounts): WorkbenchNumbers | null {
  const numbers = computeNumbers(bodyWith(starter, amounts), PRESET);
  return numbers && { ...numbers, srm: ebcToSrm(numbers.ebc) };
}

export function solveTarget(
  starter: Starter,
  amounts: Amounts,
  target: Target,
  value: number,
): { amounts: Amounts } | { reason: string } {
  const body = bodyWith(starter, amounts);
  const { recipe, equipment } = toEngineInputs(body, PRESET);
  const result = SOLVERS[target](recipe, equipment, value);
  if (!result) return { reason: UNREACHABLE[target] };
  const within = (mass: number, max: number) => mass >= 0 && mass <= max;
  const fits =
    result.fermentables.every((line) => within(line.massKg, MAX_KG)) && result.hops.every((line) => within(line.massG, MAX_G));
  if (!fits) return { reason: TOO_MUCH };
  return {
    amounts: Object.fromEntries([
      ...body.fermentables.map((line, index) => [line.id, roundKg(result.fermentables[index].massKg)]),
      ...body.hops.map((line, index) => [line.id, roundHopG(result.hops[index].massG)]),
    ]),
  };
}

export function targetRange(starter: Starter, amounts: Amounts, target: Target): TargetRange | null {
  const { min, max, step } = TARGET_RANGE[target];
  const reachable = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, index) => index).filter(
    (index) => "amounts" in solveTarget(starter, amounts, target, Number((min + index * step).toFixed(3))),
  );
  if (reachable.length === 0 || reachable[reachable.length - 1] - reachable[0] < 2) return null;
  return {
    min: Number((min + reachable[0] * step).toFixed(3)),
    max: Number((min + reachable[reachable.length - 1] * step).toFixed(3)),
    step,
  };
}

export function targetPosition({ min, max, step }: TargetRange, value: number): number {
  const steps = Math.round((Math.min(max, Math.max(min, value)) - min) / step);
  return Number((min + steps * step).toFixed(3));
}

export function formatKg(value: number): string {
  const text = value.toFixed(KG_DECIMALS);
  return `${value > 0 && Number(text) === 0 ? "<0.01" : text}${NBSP}kg`;
}

export function formatGrams(value: number): string {
  const rounded = Math.round(value);
  return `${value > 0 && rounded === 0 ? "<1" : rounded}${NBSP}g`;
}

export function beerColour(srm: number): string {
  return SRM_HEX[Math.max(1, Math.min(SRM_HEX.length, Math.round(srm))) - 1];
}
