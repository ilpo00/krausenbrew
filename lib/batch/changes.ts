import { hopMassForTotalIbu, hopMinutesForTotalIbu } from "@krausenbrew/brew-calc";
import { toEngineInputs, type HopLine, type RecipeBody } from "../recipe/body";
import { computeNumbers } from "../recipe/calc";
import { LIMITS } from "../recipe/fields";
import { MAX_BREWED_HOPS, type BatchBody } from "./body";
import { roundHopG } from "./format";

export const IBU_GAP_MIN = 1;

export function plannedHops(body: BatchBody): HopLine[] {
  return body.recipe_snapshot.recipe.hops;
}

export function brewedHops(body: BatchBody): HopLine[] {
  return body.brewedHops ?? plannedHops(body);
}

export function brewedRecipe(body: BatchBody): RecipeBody {
  const { recipe } = body.recipe_snapshot;
  return body.brewedHops === undefined ? recipe : { ...recipe, hops: body.brewedHops };
}

const FIELDS = ["name", "massG", "alphaAcidPercent", "timeMin", "use"] as const;

const same = (a: HopLine, b: HopLine) => FIELDS.every((key) => a[key] === b[key]);

export type HopChange = { id: string; planned: HopLine | null; brewed: HopLine };

export function hopChanges(body: BatchBody): HopChange[] {
  const planned = new Map(plannedHops(body).map((line) => [line.id, line]));
  return brewedHops(body).flatMap((brewed) => {
    const plan = planned.get(brewed.id) ?? null;
    return plan && same(plan, brewed) ? [] : [{ id: brewed.id, planned: plan, brewed }];
  });
}

function withHops(body: BatchBody, hops: HopLine[]): BatchBody {
  const plan = plannedHops(body);
  const unchanged = hops.length === plan.length && hops.every((line, index) => line.id === plan[index].id && same(line, plan[index]));
  const rest = { ...body };
  delete rest.brewedHops;
  return unchanged ? rest : { ...rest, brewedHops: hops };
}

export function setHop(body: BatchBody, line: HopLine): BatchBody {
  const hops = brewedHops(body);
  if (hops.some((other) => other.id === line.id)) {
    return withHops(body, hops.map((other) => (other.id === line.id ? line : other)));
  }
  return hops.length >= MAX_BREWED_HOPS ? body : withHops(body, [...hops, line]);
}

export function resetHop(body: BatchBody, id: string): BatchBody {
  const plan = plannedHops(body).find((line) => line.id === id);
  if (plan) return setHop(body, plan);
  return withHops(body, brewedHops(body).filter((line) => line.id !== id));
}

function ibuOf(body: BatchBody, recipe: RecipeBody): number | null {
  return computeNumbers(recipe, body.recipe_snapshot.equipment.body)?.ibu ?? null;
}

export type Bitterness = { planned: number; brewed: number };

export function bitterness(body: BatchBody): Bitterness | null {
  const planned = ibuOf(body, body.recipe_snapshot.recipe);
  const brewed = ibuOf(body, brewedRecipe(body));
  return planned === null || brewed === null ? null : { planned, brewed };
}

function solveMass(body: BatchBody, hops: HopLine[], index: number, targetIbu: number): number | null {
  const { recipe, equipment } = toEngineInputs({ ...body.recipe_snapshot.recipe, hops }, body.recipe_snapshot.equipment.body);
  const massG = hopMassForTotalIbu(recipe, equipment, index, targetIbu);
  if (massG === null) return null;
  const rounded = roundHopG(massG);
  return rounded <= LIMITS.massG.max ? rounded : null;
}

export function gramsToPlan(body: BatchBody, line: HopLine): number | null {
  const numbers = bitterness(body);
  if (!numbers) return null;
  const others = brewedHops(body).filter((other) => other.id !== line.id);
  const massG = solveMass(body, [...others, line], others.length, numbers.planned);
  return massG !== null && massG > 0 ? massG : null;
}

export type Suggestion = { kind: "mass" | "time"; line: HopLine; from: number; to: number };

export function suggestions(body: BatchBody, minutesLeft: number): Suggestion[] {
  const numbers = bitterness(body);
  if (!numbers || Math.abs(numbers.planned - numbers.brewed) < IBU_GAP_MIN) return [];
  const short = numbers.planned > numbers.brewed;
  const hops = brewedHops(body);
  const changed = new Set(hopChanges(body).map((change) => change.id));
  const shortNames = new Set(hopChanges(body).map((change) => change.planned?.name ?? change.brewed.name));
  const ticked = new Set(body.ticked ?? []);
  const { recipe, equipment } = toEngineInputs(brewedRecipe(body), body.recipe_snapshot.equipment.body);
  return hops.flatMap((line, index): Suggestion[] => {
    if (ticked.has(`hop-${line.id}`) || changed.has(line.id) || line.use === "dryHop") return [];
    if (line.use === "boil" && line.timeMin > minutesLeft) return [];
    const found: Suggestion[] = [];
    if (!short || !shortNames.has(line.name)) {
      const massG = solveMass(body, hops, index, numbers.planned);
      if (massG !== null && massG !== line.massG) found.push({ kind: "mass", line: { ...line, massG }, from: line.massG, to: massG });
    }
    if (short && line.use === "boil") {
      const timeMin = hopMinutesForTotalIbu(recipe, equipment, index, numbers.planned, Math.min(minutesLeft, recipe.boilTimeMin));
      if (timeMin !== null && timeMin > line.timeMin) found.push({ kind: "time", line: { ...line, timeMin }, from: line.timeMin, to: timeMin });
    }
    return found;
  });
}
