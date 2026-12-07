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

const tiny = (value: number) => {
  const [mantissa, exponent] = value.toExponential(1).split("e");
  return `0.${"0".repeat(-Number(exponent) - 1)}${mantissa.replace(".", "")}`.replace(/0+$/, "");
};

export const miscAmount = (value: number, unit: string) =>
  value < 0.01 ? `${tiny(value)}${NBSP}${unit}` : amount(value, unit, 2);

