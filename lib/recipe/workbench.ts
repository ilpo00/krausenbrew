import { ebcToSrm } from "@krausenbrew/brew-calc";
import type { Starter } from "@krausenbrew/catalog";
import { PRESET } from "../equipment/preset";
import { computeNumbers, type Numbers } from "./calc";
import { starterToBody } from "./starter";

export type Amounts = Record<string, number>;
export type WorkbenchNumbers = Numbers & { srm: number };

const SRM_HEX = [
  "#FFE699", "#FFD878", "#FFCA5A", "#FFBF42", "#FBB123", "#F8A600", "#F39C00", "#EA8F00", "#E58500", "#DE7C00",
  "#D77200", "#CF6900", "#CB6200", "#C35900", "#BB5100", "#B54C00", "#B04500", "#A63E00", "#A13700", "#9B3200",
  "#952D00", "#8E2900", "#882300", "#821E00", "#7B1A00", "#771900", "#701400", "#6A0E00", "#660D00", "#5E0B00",
  "#5A0A02", "#600903", "#520907", "#4C0505", "#470606", "#440607", "#3F0708", "#3B0607", "#3A070B", "#36080A",
];

export function starterAmounts(starter: Starter): Amounts {
  const body = starterToBody(starter);
  return Object.fromEntries([
    ...body.fermentables.map((line) => [line.id, line.massKg]),
    ...body.hops.map((line) => [line.id, line.massG]),
  ]);
}

export function workbenchNumbers(starter: Starter, amounts: Amounts): WorkbenchNumbers | null {
  const body = starterToBody(starter);
  const numbers = computeNumbers(
    {
      ...body,
      fermentables: body.fermentables.map((line) => ({ ...line, massKg: amounts[line.id] })),
      hops: body.hops.map((line) => ({ ...line, massG: amounts[line.id] })),
    },
    PRESET,
  );
  return numbers && { ...numbers, srm: ebcToSrm(numbers.ebc) };
}

export function beerColour(srm: number): string {
  return SRM_HEX[Math.max(1, Math.min(SRM_HEX.length, Math.round(srm))) - 1];
}
