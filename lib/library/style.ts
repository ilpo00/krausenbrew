import { ebcToLovibond, lovibondToEbc, round } from "./colour";
import { parseNumber, validName, type FieldErrors } from "./body";

export const STYLE_PARAMETERS = ["og", "fg", "ibu", "srm", "abv"] as const;
export type StyleParameter = (typeof STYLE_PARAMETERS)[number];
export type StyleField = `${StyleParameter}${"Min" | "Max"}`;
export type StyleBody = Record<StyleField, number>;

export const STYLE_FIELDS: StyleField[] = STYLE_PARAMETERS.flatMap((p) => [`${p}Min` as const, `${p}Max` as const]);

export const STYLE_RANGES: Record<StyleParameter, { min: number; max: number }> = {
  og: { min: 1, max: 1.2 },
  fg: { min: 1, max: 1.2 },
  ibu: { min: 0, max: 150 },
  srm: { min: 0, max: 100 },
  abv: { min: 0, max: 20 },
};

export function parameterOf(field: StyleField): StyleParameter {
  return field.slice(0, -3) as StyleParameter;
}

export function isMax(field: StyleField): boolean {
  return field.endsWith("Max");
}

const PRECISION = 12;

export function toDisplay(field: StyleField, value: number): number {
  if (parameterOf(field) === "srm") return Number(lovibondToEbc(value).toPrecision(PRECISION));
  return value;
}

export function fromDisplay(field: StyleField, value: number): number {
  if (parameterOf(field) === "srm") return ebcToLovibond(value);
  return value;
}

export function displayRange(parameter: StyleParameter): { min: number; max: number } {
  const range = STYLE_RANGES[parameter];
  return parameter === "srm"
    ? { min: round(lovibondToEbc(range.min), 1), max: round(lovibondToEbc(range.max), 1) }
    : range;
}

function inRange(field: StyleField, value: unknown): value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  const { min, max } = STYLE_RANGES[parameterOf(field)];
  return value >= min && value <= max;
}

export function checkStyleBody(input: unknown): { errors: FieldErrors; body: Partial<StyleBody> } {
  const source = typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const errors: FieldErrors = {};
  const body: Partial<StyleBody> = {};
  for (const field of STYLE_FIELDS) {
    const value = source[field];
    if (inRange(field, value)) body[field] = value;
    else errors[field] = typeof value === "number" || value === undefined || value === null ? "range" : "number";
  }
  for (const parameter of STYLE_PARAMETERS) {
    const min = body[`${parameter}Min`];
    const max = body[`${parameter}Max`];
    if (min !== undefined && max !== undefined && max < min) errors[`${parameter}Max`] = "order";
  }
  return { errors, body };
}

export type StyleValidation =
  | { ok: true; name: string; body: StyleBody }
  | { ok: false; errors: FieldErrors };

export function checkStyle(name: unknown, input: unknown): StyleValidation {
  const checked = checkStyleBody(input);
  const errors: FieldErrors = { ...checked.errors };
  if (!validName(name)) errors.name = "range";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, name: (name as string).trim(), body: checked.body as StyleBody };
}

export type StyleTexts = Partial<Record<StyleField, string>>;

export function checkStyleTexts(
  name: string,
  texts: StyleTexts,
): { errors: FieldErrors; order: string[]; body: Record<string, number | null> } {
  const body: Record<string, number | null> = {};
  const errors: FieldErrors = {};
  for (const field of STYLE_FIELDS) {
    const parsed = parseNumber(texts[field] ?? "");
    body[field] = parsed === null ? null : fromDisplay(field, parsed);
  }
  const checked = checkStyleBody(body);
  for (const field of STYLE_FIELDS) {
    if (body[field] === null) errors[field] = "number";
    else if (checked.errors[field]) errors[field] = checked.errors[field];
  }
  if (!validName(name)) errors.name = "range";
  return { errors, order: ["name", ...STYLE_FIELDS], body };
}
