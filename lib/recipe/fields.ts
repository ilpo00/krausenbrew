import { fromDisplay, parseNumber } from "../library/body";
import { MASH_TEMPERATURE_MAX_C, MASH_TEMPERATURE_MIN_C, MASH_TIME_MAX_MIN } from "./body";

export const NBSP = " ";

export type Limit = { min: number; minInclusive: boolean; max: number; unit: string };

export const LIMITS = {
  batchSizeL: { min: 0, minInclusive: false, max: 1000, unit: "L" },
  boilTimeMin: { min: 0, minInclusive: true, max: 600, unit: "min" },
  massKg: { min: 0, minInclusive: true, max: 1000, unit: "kg" },
  massG: { min: 0, minInclusive: true, max: 5000, unit: "g" },
  timeMin: { min: 0, minInclusive: true, max: 600, unit: "min" },
  mashTemperatureC: { min: MASH_TEMPERATURE_MIN_C, minInclusive: true, max: MASH_TEMPERATURE_MAX_C, unit: "°C" },
  mashTimeMin: { min: 0, minInclusive: true, max: MASH_TIME_MAX_MIN, unit: "min" },
  saltG: { min: 0, minInclusive: true, max: 1000, unit: "g" },
  attenuation: { min: 0, minInclusive: false, max: 100, unit: "%" },
} as const satisfies Record<string, Limit>;

export type LimitKey = keyof typeof LIMITS;

export type Parsed = { ok: true; value: number } | { ok: false; error: string };

export function limitMessage({ min, minInclusive, max, unit }: Limit): string {
  const range = minInclusive ? `from ${min} to ${max}${NBSP}${unit}` : `above ${min} and up to ${max}${NBSP}${unit}`;
  return `Enter a number ${range}.`;
}

export function parseLimited(text: string, key: LimitKey): Parsed {
  const limit = LIMITS[key];
  const value = parseNumber(text);
  const inRange =
    value !== null && (limit.minInclusive ? value >= limit.min : value > limit.min) && value <= limit.max;
  if (!inRange) return { ok: false, error: limitMessage(limit) };
  return { ok: true, value: key === "attenuation" ? fromDisplay("attenuation", value) : value };
}
