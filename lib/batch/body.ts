import { validateBody as validateEquipment, type EquipmentBody } from "../equipment/body";
import type { Numbers } from "../recipe/calc";
import { LIMITS } from "../recipe/fields";
import { validHop, validateRecipeBody, type HopLine, type RecipeBody } from "../recipe/body";
import type { WaterOutcome, WaterProfileOption } from "../recipe/water";
import { validateBody as validateWater } from "../water/body";
import { localDate } from "./date-fields";

export const SCHEMA_VERSION = 1;
export const TABLE = "batch";
export const MAX_NOTES_LENGTH = 10_000;
export const MAX_TICKED = 200;
export const MAX_BREWED_HOPS = 40;
export const MAX_TIMERS = 40;
export const GRAIN_TEMPERATURE_MIN_C = 0;
export const GRAIN_TEMPERATURE_MAX_C = 40;

export const STATUSES = ["planned", "brewing", "fermenting", "done"] as const;
export type BatchStatus = (typeof STATUSES)[number];
export type OpenStatus = Exclude<BatchStatus, "done">;

export const OPEN_STATUSES: readonly OpenStatus[] = ["planned", "brewing", "fermenting"];

export const STATUS_LABELS: Record<BatchStatus, string> = {
  planned: "Planned",
  brewing: "Brewing",
  fermenting: "Fermenting",
  done: "Finished",
};

export type EquipmentSnapshot = { id: string; name: string; body: EquipmentBody };

export type RecipeSnapshot = {
  recipe: RecipeBody;
  equipment: EquipmentSnapshot;
  water: { source: WaterProfileOption | null; target: WaterProfileOption | null };
};

export type CalcSnapshot = { numbers: Numbers; water: WaterOutcome | null };

export type BatchBody = {
  recipeId: string | null;
  status: BatchStatus;
  brewDate: string | null;
  engineVersion: string;
  notes: string;
  recipe_snapshot: RecipeSnapshot;
  calc_snapshot: CalcSnapshot;
  ticked?: string[];
  grainTemperatureC?: number;
  brewedHops?: HopLine[];
  timers?: Record<string, number>;
  archived?: boolean;
  finishedFrom?: OpenStatus;
};

const NUMBER_KEYS = ["og", "fg", "abv", "ibu", "ebc", "preBoilL", "postBoilL", "mashL", "spargeL"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function validGrainTemperature(value: unknown): value is number {
  return typeof value === "number" && value >= GRAIN_TEMPERATURE_MIN_C && value <= GRAIN_TEMPERATURE_MAX_C;
}

export function validBrewedHop(line: unknown): line is HopLine {
  if (!validHop(line)) return false;
  const inside = (value: number, max: number) => value >= 0 && value <= max;
  return inside(line.massG, LIMITS.massG.max) && inside(line.timeMin, LIMITS.timeMin.max) && inside(line.alphaAcidPercent, 100);
}

function validBrewedHops(value: unknown): value is HopLine[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_BREWED_HOPS &&
    value.every(validBrewedHop) &&
    new Set(value.map((line) => line.id)).size === value.length
  );
}

function validTimers(value: unknown): value is Record<string, number> {
  if (!isRecord(value)) return false;
  const ends = Object.values(value);
  return ends.length <= MAX_TIMERS && ends.every((end) => typeof end === "number" && Number.isFinite(end));
}

function validWaterProfile(value: unknown): boolean {
  return value === null || (isRecord(value) && typeof value.id === "string" && typeof value.name === "string" && validateWater(value.body).ok);
}

function validRecipeSnapshot(value: unknown): value is RecipeSnapshot {
  if (!isRecord(value) || !isRecord(value.equipment) || !isRecord(value.water)) return false;
  const { equipment, water } = value;
  return (
    validateRecipeBody(value.recipe) &&
    typeof equipment.id === "string" &&
    typeof equipment.name === "string" &&
    validateEquipment(equipment.body).ok &&
    validWaterProfile(water.source) &&
    validWaterProfile(water.target)
  );
}

function validCalcSnapshot(value: unknown): value is CalcSnapshot {
  if (!isRecord(value) || !isRecord(value.numbers)) return false;
  const numbers = value.numbers;
  return NUMBER_KEYS.every((key) => typeof numbers[key] === "number" && Number.isFinite(numbers[key])) && (value.water === null || isRecord(value.water));
}

export function validateBatchBody(input: unknown): input is BatchBody {
  if (!isRecord(input)) return false;
  if (input.recipeId !== null && typeof input.recipeId !== "string") return false;
  if (!(STATUSES as readonly unknown[]).includes(input.status)) return false;
  if (input.brewDate !== null && !validDate(input.brewDate)) return false;
  if (typeof input.engineVersion !== "string" || input.engineVersion === "") return false;
  if (typeof input.notes !== "string" || input.notes.length > MAX_NOTES_LENGTH) return false;
  if (input.ticked !== undefined) {
    if (!Array.isArray(input.ticked) || input.ticked.length > MAX_TICKED) return false;
    if (!input.ticked.every((id) => typeof id === "string")) return false;
  }
  if (input.grainTemperatureC !== undefined && !validGrainTemperature(input.grainTemperatureC)) return false;
  if (input.brewedHops !== undefined && !validBrewedHops(input.brewedHops)) return false;
  if (input.timers !== undefined && !validTimers(input.timers)) return false;
  if (input.archived !== undefined && typeof input.archived !== "boolean") return false;
  if (input.finishedFrom !== undefined && !(OPEN_STATUSES as readonly unknown[]).includes(input.finishedFrom)) return false;
  return validRecipeSnapshot(input.recipe_snapshot) && validCalcSnapshot(input.calc_snapshot);
}

export function newBatchBody(input: {
  recipeId: string;
  engineVersion: string;
  recipe_snapshot: RecipeSnapshot;
  calc_snapshot: CalcSnapshot;
}): BatchBody {
  return { status: "planned", brewDate: localDate(new Date()), notes: "", ...input };
}
