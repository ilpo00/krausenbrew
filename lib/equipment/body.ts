import type { Equipment } from "@krausenbrew/brew-calc";

export const SCHEMA_VERSION = 1;

export const FIELDS = [
  "batchSizeL",
  "lossesL",
  "boilOffLPerHour",
  "mashDeadSpaceL",
  "mashRatioLPerKg",
  "grainAbsorptionLPerKg",
  "efficiency",
] as const;

export type EquipmentField = (typeof FIELDS)[number];
export type EquipmentBody = Record<EquipmentField, number>;

export type Range = { min: number; minInclusive: boolean; max: number | null };

export const RANGES: Record<EquipmentField, Range> = {
  batchSizeL: { min: 0, minInclusive: false, max: null },
  lossesL: { min: 0, minInclusive: true, max: null },
  boilOffLPerHour: { min: 0, minInclusive: true, max: null },
  mashDeadSpaceL: { min: 0, minInclusive: true, max: null },
  mashRatioLPerKg: { min: 0, minInclusive: false, max: null },
  grainAbsorptionLPerKg: { min: 0, minInclusive: true, max: null },
  efficiency: { min: 0, minInclusive: false, max: 1 },
};

export type FieldErrors = Partial<Record<EquipmentField, true>>;

export type Validation = { ok: true; body: EquipmentBody } | { ok: false; errors: FieldErrors };

export function inRange(field: EquipmentField, value: unknown): value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  const { min, minInclusive, max } = RANGES[field];
  if (value < min || (!minInclusive && value === min)) return false;
  return max === null || value <= max;
}

export function validateBody(input: unknown): Validation {
  const source = typeof input === "object" && input !== null && !Array.isArray(input) ? input : {};
  const errors: FieldErrors = {};
  const body = {} as EquipmentBody;
  for (const field of FIELDS) {
    const value = (source as Record<string, unknown>)[field];
    if (inRange(field, value)) body[field] = value;
    else errors[field] = true;
  }
  return Object.keys(errors).length === 0 ? { ok: true, body } : { ok: false, errors };
}

export function toEngineEquipment(body: EquipmentBody): Equipment {
  return {
    lossesL: body.lossesL,
    boilOffLPerHour: body.boilOffLPerHour,
    mashRatioLPerKg: body.mashRatioLPerKg,
    mashDeadSpaceL: body.mashDeadSpaceL,
    grainAbsorptionLPerKg: body.grainAbsorptionLPerKg,
  };
}

const PRECISION = 12;

export function toDisplay(field: EquipmentField, value: number): number {
  return field === "efficiency" ? Number((value * 100).toPrecision(PRECISION)) : value;
}

export function fromDisplay(field: EquipmentField, value: number): number {
  return field === "efficiency" ? Number((value / 100).toPrecision(PRECISION)) : value;
}

export function parseInput(field: EquipmentField, text: string): number | null {
  const trimmed = text.trim().replace(",", ".");
  if (trimmed === "" || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(trimmed)) return null;
  return fromDisplay(field, Number(trimmed));
}
