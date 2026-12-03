import { EBC_PER_SRM, ebc } from "@krausenbrew/brew-calc";

const PRECISION = 12;

export function lovibondToEbc(lovibond: number): number {
  return Number(ebc(lovibond).toPrecision(PRECISION));
}

export function ebcToLovibond(value: number): number {
  return Number((value / EBC_PER_SRM).toPrecision(PRECISION));
}

export function round(value: number, digits: number): number {
  const scale = 10 ** digits;
  return Math.round(Number((value * scale).toPrecision(PRECISION))) / scale;
}

export function oneDecimal(value: number): string {
  return round(value, 1).toFixed(1);
}
