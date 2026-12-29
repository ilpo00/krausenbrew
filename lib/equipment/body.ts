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

export const OPTIONAL_FIELDS = ["maxPreBoilL"] as const;
export const ALL_FIELDS = [...FIELDS, ...OPTIONAL_FIELDS];

type RequiredField = (typeof FIELDS)[number];
type OptionalField = (typeof OPTIONAL_FIELDS)[number];
export type EquipmentField = RequiredField | OptionalField;
export type EquipmentBody = Record<RequiredField, number> & Partial<Record<OptionalField, number>>;

export type Range = { min: number; minInclusive: boolean; max: number };

export const MAX_NAME_LENGTH = 100;

export const RANGES: Record<EquipmentField, Range> = {
  batchSizeL: { min: 0, minInclusive: false, max: 1000 },
  lossesL: { min: 0, minInclusive: true, max: 100 },
  boilOffLPerHour: { min: 0, minInclusive: true, max: 100 },
  mashDeadSpaceL: { min: 0, minInclusive: true, max: 100 },
  mashRatioLPerKg: { min: 0, minInclusive: false, max: 20 },
  grainAbsorptionLPerKg: { min: 0, minInclusive: true, max: 5 },
  efficiency: { min: 0, minInclusive: false, max: 1 },
  maxPreBoilL: { min: 0, minInclusive: false, max: 1000 },
};

export type FieldErrors = Partial<Record<EquipmentField, true>>;

export type Validation = { ok: true; body: EquipmentBody } | { ok: false; errors: FieldErrors };

export function inRange(field: EquipmentField, value: unknown): value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  const { min, minInclusive, max } = RANGES[field];
  if (value < min || (!minInclusive && value === min)) return false;
  return value <= max;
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
  for (const field of OPTIONAL_FIELDS) {
    const value = (source as Record<string, unknown>)[field];
    if (value === undefined || value === null) continue;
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

export function validName(name: unknown): name is string {
  return typeof name === "string" && name.trim().length > 0 && name.length <= MAX_NAME_LENGTH;
}
