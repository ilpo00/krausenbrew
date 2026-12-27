import type { HopUse } from "@krausenbrew/brew-calc";
import type { StarterHopUse } from "@krausenbrew/catalog";
import type { HopLine } from "./body";

export const HOP_USE_LABEL: Record<StarterHopUse, string> = { boil: "Boil", hopStand: "Whirlpool", dryHop: "Dry hop" };

export const WHIRLPOOL_TIME_MIN = 20;

export function hopUsePatch(use: HopUse, boilTimeMin: number): Partial<HopLine> {
  const timeMin = { boil: boilTimeMin, firstWort: boilTimeMin, hopStand: WHIRLPOOL_TIME_MIN, dryHop: 0, mash: undefined }[use];
  return { use, temperatureC: null, ...(timeMin !== undefined && { timeMin }) };
}
