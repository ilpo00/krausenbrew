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

export const KG_DECIMALS = 2;
export const HOP_G_DECIMALS = 1;
export const MISC_DECIMALS = 1;
export const YEAST_DECIMALS = 0;

const roundTo = (value: number, digits: number) => Number(value.toFixed(digits));
const roundUp = (value: number, digits: number) => (value > 0 ? Math.max(roundTo(value, digits), 10 ** -digits) : roundTo(value, digits));

export const roundKg = (value: number) => roundUp(value, KG_DECIMALS);
export const roundHopG = (value: number) => roundUp(value, HOP_G_DECIMALS);
export const roundWholeG = (value: number) => roundUp(value, 0);
export const roundMisc = (value: number) => roundUp(value, MISC_DECIMALS);
export const roundYeast = (value: number) => roundTo(value, YEAST_DECIMALS);

const shownNumber = (value: number, digits: number) =>
  value > 0 && value < 0.5 * 10 ** -digits ? tiny(value) : String(roundTo(value, digits));

export const kgNumber = (value: number) => shownNumber(value, KG_DECIMALS);
export const hopGNumber = (value: number) => shownNumber(value, HOP_G_DECIMALS);
export const miscNumber = (value: number) => (value > 0 && value < 0.05 ? tiny(value) : String(roundTo(value, MISC_DECIMALS)));
export const yeastNumber = (value: number) => String(roundTo(value, YEAST_DECIMALS));

export const kgAmount = (value: number) => `${kgNumber(value)}${NBSP}kg`;
export const hopAmount = (value: number) => `${hopGNumber(value)}${NBSP}g`;
export const miscAmount = (value: number, unit: string) => `${miscNumber(value)}${NBSP}${unit}`;
export const yeastAmount = (value: number) => `${yeastNumber(value)}${NBSP}${roundYeast(value) === 1 ? "pack" : "packs"}`;
