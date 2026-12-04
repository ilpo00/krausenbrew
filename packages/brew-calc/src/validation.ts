export interface IngredientProblem {
  field: string;
  message: string;
}

export interface NumberRange {
  min: number;
  minInclusive: boolean;
  max: number;
}

export const INGREDIENT_RANGES = {
  potentialPpg: { min: 0, minInclusive: true, max: 50 },
  colourLovibond: { min: 0, minInclusive: true, max: 600 },
  alphaAcidPercent: { min: 0, minInclusive: false, max: 30 },
  attenuation: { min: 0, minInclusive: false, max: 1 },
} as const satisfies Record<string, NumberRange>;

export type RangedField = keyof typeof INGREDIENT_RANGES;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkNumber(source: Record<string, unknown>, field: RangedField): IngredientProblem[] {
  const value = source[field];
  if (typeof value !== "number" || !Number.isFinite(value)) return [{ field, message: `${field} must be a finite number` }];
  const { min, minInclusive, max } = INGREDIENT_RANGES[field];
  if (value < min || (!minInclusive && value === min) || value > max) {
    return [{ field, message: `${field} must be ${minInclusive ? "from" : "above"} ${min} to ${max}` }];
  }
  return [];
}

/**
 * Problems with a fermentable's ingredient fields (empty means accepted).
 *
 * @formula Input validation, no formula: potentialPpg 0 to 50, colourLovibond 0 to 600, fermentable boolean
 * @catalogue none (input validation)
 * @source Krausenbrew input ranges, ADR 0002
 */
export function validateFermentable(value: unknown): IngredientProblem[] {
  if (!isRecord(value)) return [{ field: "", message: "fermentable must be an object" }];
  const problems = [...checkNumber(value, "potentialPpg"), ...checkNumber(value, "colourLovibond")];
  if (typeof value.fermentable !== "boolean") problems.push({ field: "fermentable", message: "fermentable must be true or false" });
  return problems;
}

/**
 * Problems with a hop's ingredient fields (empty means accepted).
 *
 * @formula Input validation, no formula: alphaAcidPercent above 0 and at most 30
 * @catalogue none (input validation)
 * @source Krausenbrew input ranges, ADR 0002
 */
export function validateHop(value: unknown): IngredientProblem[] {
  if (!isRecord(value)) return [{ field: "", message: "hop must be an object" }];
  return checkNumber(value, "alphaAcidPercent");
}

/**
 * Problems with a yeast's ingredient fields (empty means accepted).
 *
 * @formula Input validation, no formula: attenuation, a fraction, above 0 and at most 1
 * @catalogue none (input validation)
 * @source Krausenbrew input ranges, ADR 0002
 */
export function validateYeast(value: unknown): IngredientProblem[] {
  if (!isRecord(value)) return [{ field: "", message: "yeast must be an object" }];
  return checkNumber(value, "attenuation");
}
