import { lovibondToEbc } from "../library/colour";
import type { StyleBody } from "../library/style";
import { NBSP } from "./fields";
import type { Numbers } from "./calc";

export type StyleOption = { id: string; name: string; body: StyleBody };
export type FitKey = "og" | "fg" | "abv" | "ibu" | "ebc";
export type Fit = { range: string; verdict: "below" | "above" | null; name: string | null };

export const DIGITS: Record<FitKey, number> = { og: 3, fg: 3, abv: 1, ibu: 1, ebc: 1 };
export const FIT_LABEL: Record<FitKey, string> = { og: "OG", fg: "FG", abv: "ABV", ibu: "IBU", ebc: "Colour" };
const UNIT: Record<FitKey, string> = { og: "SG", fg: "SG", abv: "%", ibu: "IBU", ebc: "EBC" };

export const format = (key: FitKey, value: number) => value.toFixed(DIGITS[key]);

function bounds(key: FitKey, style: StyleBody): { min: number; max: number } {
  if (key === "ebc") return { min: lovibondToEbc(style.srmMin), max: lovibondToEbc(style.srmMax) };
  return { min: style[`${key}Min`], max: style[`${key}Max`] };
}

export function styleFit(key: FitKey, value: number, style: StyleBody): Fit {
  const { min, max } = bounds(key, style);
  const span = `${format(key, min)} to ${format(key, max)}`;
  const unit = UNIT[key];
  const spoken = `${format(key, value)}${NBSP}${unit} vs ${span}${NBSP}${unit}`;
  const shown = (n: number) => Number(format(key, n));
  const verdict = shown(value) < shown(min) ? "below" : shown(value) > shown(max) ? "above" : null;
  return {
    range: key === "og" || key === "fg" ? span : `${span}${NBSP}${unit}`,
    verdict,
    name: verdict ? `${FIT_LABEL[key]} ${verdict} style range, ${spoken}` : null,
  };
}

export function styleFits(numbers: Numbers | null, style: StyleBody | undefined): Record<FitKey, Fit> | null {
  if (!numbers || !style) return null;
  const keys: FitKey[] = ["og", "fg", "abv", "ibu", "ebc"];
  return Object.fromEntries(keys.map((key) => [key, styleFit(key, numbers[key], style)])) as Record<FitKey, Fit>;
}
