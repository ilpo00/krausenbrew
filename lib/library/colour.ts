import { EBC_PER_SRM, ebc } from "@krausenbrew/brew-calc";

const PRECISION = 12;

export function lovibondToEbc(lovibond: number): number {
  return Number(ebc(lovibond).toPrecision(PRECISION));
}

export function ebcToLovibond(value: number): number {
  return Number((value / EBC_PER_SRM).toPrecision(PRECISION));
}

export function round(value: number, digits: number): number {
  return Number(value.toFixed(digits));
}
