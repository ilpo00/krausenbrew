import {
  INGREDIENT_RANGES,
  validateFermentable,
  validateHop,
  validateYeast,
  type IngredientProblem,
  type NumberRange,
} from "@krausenbrew/brew-calc";
import { ebcToLovibond, lovibondToEbc } from "./colour";

export const SCHEMA_VERSION = 1;
export const MAX_NAME_LENGTH = 100;

export const KINDS = ["fermentable", "hop", "yeast"] as const;
export type Kind = (typeof KINDS)[number];

export type NumberField = "potentialPpg" | "colourLovibond" | "alphaAcidPercent" | "attenuation";

export const KIND_FIELDS: Record<Kind, readonly NumberField[]> = {
  fermentable: ["potentialPpg", "colourLovibond"],
  hop: ["alphaAcidPercent"],
  yeast: ["attenuation"],
};

export type FermentableBody = { potentialPpg: number; colourLovibond: number; fermentable: boolean };
export type HopBody = { alphaAcidPercent: number };
export type YeastBody = { attenuation: number };
export type IngredientBody = FermentableBody | HopBody | YeastBody;

export type FieldError = "number" | "range" | "order";
export type FieldErrors = Partial<Record<string, FieldError>>;

export type IngredientValidation =
  | { ok: true; name: string; kind: Kind; body: IngredientBody }
  | { ok: false; errors: FieldErrors };

const VALIDATORS: Record<Kind, (value: unknown) => IngredientProblem[]> = {
  fermentable: validateFermentable,
  hop: validateHop,
  yeast: validateYeast,
};

export function isKind(value: unknown): value is Kind {
  return typeof value === "string" && (KINDS as readonly string[]).includes(value);
}

export function validName(name: unknown): name is string {
  return typeof name === "string" && name.trim().length > 0 && name.length <= MAX_NAME_LENGTH;
}

export function numberRange(field: NumberField): NumberRange {
  return INGREDIENT_RANGES[field];
}

function pickBody(kind: Kind, source: Record<string, unknown>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const field of KIND_FIELDS[kind]) body[field] = source[field];
  if (kind === "fermentable") body.fermentable = source.fermentable;
  return body;
}

export function checkIngredient(kind: unknown, name: unknown, input: unknown): IngredientValidation {
  const errors: FieldErrors = {};
  if (!validName(name)) errors.name = "range";
  if (!isKind(kind)) return { ok: false, errors: { ...errors, kind: "range" } };
  const source = typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const body = pickBody(kind, source);
  for (const problem of VALIDATORS[kind](body)) errors[problem.field] = "range";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, name: (name as string).trim(), kind, body: body as IngredientBody };
}

const PRECISION = 12;

export function toDisplay(field: NumberField, value: number): number {
  if (field === "colourLovibond") return Number(lovibondToEbc(value).toPrecision(PRECISION));
  if (field === "attenuation") return Number((value * 100).toPrecision(PRECISION));
  return value;
}

export function fromDisplay(field: NumberField, value: number): number {
  if (field === "colourLovibond") return ebcToLovibond(value);
  if (field === "attenuation") return Number((value / 100).toPrecision(PRECISION));
  return value;
}

export function parseNumber(text: string): number | null {
  const trimmed = text.trim().replace(",", ".");
  if (trimmed === "" || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(trimmed)) return null;
  return Number(trimmed);
}

export function parseField(field: NumberField, text: string): number | null {
  const value = parseNumber(text);
  return value === null ? null : fromDisplay(field, value);
}

export type IngredientTexts = Partial<Record<NumberField, string>>;

export function checkIngredientTexts(
  kind: Kind,
  name: string,
  texts: IngredientTexts,
  fermentable: boolean,
): { errors: FieldErrors; order: string[]; body: Record<string, unknown> } {
  const body: Record<string, unknown> = {};
  const errors: FieldErrors = {};
  const order = ["name", ...KIND_FIELDS[kind]];
  if (!validName(name)) errors.name = "range";
  for (const field of KIND_FIELDS[kind]) {
    const parsed = parseField(field, texts[field] ?? "");
    body[field] = parsed;
    if (parsed === null) errors[field] = "number";
  }
  if (kind === "fermentable") body.fermentable = fermentable;
  for (const problem of VALIDATORS[kind](body)) {
    if (!errors[problem.field]) errors[problem.field] = "range";
  }
  return { errors, order, body };
}
