import { bicarbonateToAlkalinity, type SourceWaterProfile } from "@krausenbrew/brew-calc";

export const SCHEMA_VERSION = 1;
export const MAX_NAME_LENGTH = 100;

export const FIELDS = ["calciumPpm", "magnesiumPpm", "sodiumPpm", "chloridePpm", "sulfatePpm", "bicarbonatePpm"] as const;

export type WaterField = (typeof FIELDS)[number];
export type WaterProfileBody = Record<WaterField, number>;

export const RANGE = { min: 0, max: 1000 } as const;

export type FieldErrors = Partial<Record<WaterField, true>>;

export type Validation = { ok: true; body: WaterProfileBody } | { ok: false; errors: FieldErrors };

export function inRange(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= RANGE.min && value <= RANGE.max;
}

export function validateBody(input: unknown): Validation {
  const source = typeof input === "object" && input !== null && !Array.isArray(input) ? input : {};
  const errors: FieldErrors = {};
  const body = {} as WaterProfileBody;
  for (const field of FIELDS) {
    const value = (source as Record<string, unknown>)[field];
    if (inRange(value)) body[field] = value;
    else errors[field] = true;
  }
  return Object.keys(errors).length === 0 ? { ok: true, body } : { ok: false, errors };
}

export function validName(name: unknown): name is string {
  return typeof name === "string" && name.trim().length > 0 && name.length <= MAX_NAME_LENGTH;
}

export function parseInput(text: string): number | null {
  const trimmed = text.trim().replace(",", ".");
  if (trimmed === "" || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(trimmed)) return null;
  return Number(trimmed);
}

export function toEngineSource(body: WaterProfileBody): SourceWaterProfile {
  return {
    calciumPpm: body.calciumPpm,
    magnesiumPpm: body.magnesiumPpm,
    sodiumPpm: body.sodiumPpm,
    chloridePpm: body.chloridePpm,
    sulfatePpm: body.sulfatePpm,
    alkalinityPpmAsCaCO3: bicarbonateToAlkalinity(body.bicarbonatePpm),
  };
}
