import { TASTE_MAX, TASTE_MIN, validTaste, type RecipeBody, type Taste, type TasteKey } from "./body";

export const TASTE_LABELS: Record<TasteKey, string> = {
  bitterness: "Bitterness",
  sweetness: "Sweetness",
  body: "Body",
  fruitiness: "Fruitiness",
  roast: "Roast",
};

export const TASTE_SCALE: readonly number[] = Array.from({ length: TASTE_MAX - TASTE_MIN + 1 }, (_, index) => TASTE_MIN + index);

export function setTaste(body: RecipeBody, key: TasteKey, value: number | null): RecipeBody {
  const { taste, ...rest } = body;
  const next: Taste = { ...taste };
  if (value === null) delete next[key];
  else next[key] = value;
  return Object.keys(next).length === 0 ? rest : { ...rest, taste: next };
}

export function readTaste(value: unknown): Taste {
  return validTaste(value) ? value : {};
}
