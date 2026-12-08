import type { EquipmentBody } from "../equipment/body";
import { parseNumber } from "../library/body";
import type { RecipeBody } from "./body";
import { computeNumbers } from "./calc";
import { updateLine } from "./edit";
import { LIMITS, type Parsed } from "./fields";
import { format } from "./style-fit";

export type PackOption = { massG: number; quarters: number };

export type FitOption = PackOption & { label: string; ibu: string | null; change: string | null };

export type Fit = { ibuNow: string | null; options: FitOption[] };

export const PACK_DEFAULT_G = 100;
export const PACK_MIN_G = 1;
export const PACK_MAX_G = 5000;

export function parsePackG(text: string): Parsed {
  const value = parseNumber(text);
  if (value === null || !Number.isInteger(value) || value < PACK_MIN_G || value > PACK_MAX_G) {
    return { ok: false, error: `Enter a whole number of grams from ${PACK_MIN_G} to ${PACK_MAX_G}.` };
  }
  return { ok: true, value };
}

export function packOptions(massG: number, packG: number): PackOption[] {
  const ratio = (massG * 4) / packG;
  const at = (quarters: number): PackOption => ({ massG: (quarters * packG) / 4, quarters });
  const exact = Math.round(ratio);
  if (Math.abs(ratio - exact) < 1e-9) return exact >= 1 ? [at(exact)] : [];
  const options: PackOption[] = [];
  const lower = Math.floor(ratio);
  if (lower >= 1) options.push(at(lower));
  const upper = at(Math.ceil(ratio));
  if (upper.massG <= LIMITS.massG.max) options.push(upper);
  return options;
}

export function packLabel(quarters: number): string {
  if (quarters % 4 === 0) {
    const packs = quarters / 4;
    return packs === 1 ? "1 pack" : `${packs} packs`;
  }
  if (quarters === 1) return "1/4 of a pack";
  if (quarters === 2) return "1/2 of a pack";
  if (quarters === 3) return "3/4 of a pack";
  return `${quarters} quarter-packs`;
}

export function ibuChange(before: number, after: number): string {
  const tenths = Math.round(Number(format("ibu", after)) * 10) - Math.round(Number(format("ibu", before)) * 10);
  if (tenths === 0) return "0";
  return `${tenths > 0 ? "+" : "−"}${(Math.abs(tenths) / 10).toFixed(1)}`;
}

export function fitToPacks(body: RecipeBody, equipment: EquipmentBody | null, id: string, packG: number): Fit {
  const line = body.hops.find((item) => item.id === id);
  if (!line) return { ibuNow: null, options: [] };
  const now = computeNumbers(body, equipment);
  const options = packOptions(line.massG, packG).map((option) => {
    const after = computeNumbers(updateLine(body, "hops", id, { massG: option.massG }), equipment);
    return {
      ...option,
      label: packLabel(option.quarters),
      ibu: after ? format("ibu", after.ibu) : null,
      change: now && after ? ibuChange(now.ibu, after.ibu) : null,
    };
  });
  return { ibuNow: now ? format("ibu", now.ibu) : null, options };
}
