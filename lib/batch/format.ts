import type { SaltGrams } from "@krausenbrew/brew-calc";
import { NBSP } from "../recipe/fields";

export const SALT_NAME: Record<keyof SaltGrams, string> = {
  gypsum: "Gypsum",
  calciumChloride: "Calcium chloride",
  epsomSalt: "Epsom salt",
  canningSalt: "Canning salt",
  bakingSoda: "Baking soda",
  slakedLime: "Slaked lime",
};

export const amount = (value: number, unit: string, digits = 1) => `${Number(value.toFixed(digits))}${NBSP}${unit}`;

export const miscAmount = (value: number, unit: string) => (value < 0.01 ? `${Number(value.toPrecision(2))}${NBSP}${unit}` : amount(value, unit, 2));
