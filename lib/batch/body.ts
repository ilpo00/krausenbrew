import { validateBody as validateEquipment, type EquipmentBody } from "../equipment/body";
import type { Numbers } from "../recipe/calc";
import { validateRecipeBody, type RecipeBody } from "../recipe/body";
import type { WaterOutcome, WaterProfileOption } from "../recipe/water";
import { validateBody as validateWater } from "../water/body";

export const SCHEMA_VERSION = 1;
export const TABLE = "batch";
export const MAX_NOTES_LENGTH = 10_000;
export const MAX_TICKED = 200;

export const STATUSES = ["planned", "brewing", "fermenting", "done"] as const;
export type BatchStatus = (typeof STATUSES)[number];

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
  return validRecipeSnapshot(input.recipe_snapshot) && validCalcSnapshot(input.calc_snapshot);
}

export function withStatus(body: BatchBody, status: BatchStatus): BatchBody {
  return { ...body, status };
}

export function newBatchBody(input: {
  recipeId: string;
  engineVersion: string;
  recipe_snapshot: RecipeSnapshot;
  calc_snapshot: CalcSnapshot;
}): BatchBody {
  return { status: "planned", brewDate: null, notes: "", ...input };
}
