import { hopMassForSameIbu } from "@krausenbrew/brew-calc";
import type { EquipmentBody } from "../equipment/body";
import { roundHopG } from "../batch/format";
import { LIMITS } from "./fields";
import { toEngineInputs, type FermentableLine, type HopLine, type LineKind, type RecipeBody } from "./body";
import { lineKindOf, newLine, type Line, type Source } from "./edit";

export type Amount = "keep-amount" | "keep-ibu";

export function replacementLine(old: Line, source: Source, id: string, boilTimeMin: number): Line {
  const line = newLine(source, id, boilTimeMin);
  if ("massKg" in old) return { ...line, use: (old as FermentableLine).use, massKg: old.massKg } as Line;
  if ("massG" in old) {
    const { form, use, timeMin, temperatureC, massG } = old as HopLine;
    return { ...line, form, use, timeMin, temperatureC, massG } as Line;
  }
  return line;
}

export function replaceLine(body: RecipeBody, kind: LineKind, oldId: string, line: Line): RecipeBody {
  return { ...body, [kind]: body[kind].map((item) => (item.id === oldId ? line : item)) };
}

export function keepIbuMassG(body: RecipeBody, equipment: EquipmentBody | null, oldId: string, replacement: HopLine): number | null {
  if (!equipment) return null;
  const index = body.hops.findIndex((line) => line.id === oldId);
  const { recipe, equipment: engineEquipment } = toEngineInputs(body, equipment);
  const massG = hopMassForSameIbu(recipe, engineEquipment, index, replacement);
  if (massG === null) return null;
  const rounded = roundHopG(massG);
  return rounded <= LIMITS.massG.max ? rounded : null;
}

export function substitute(
  body: RecipeBody,
  equipment: EquipmentBody | null,
  kind: "fermentables" | "hops",
  oldId: string,
  source: Source,
  amount: Amount,
  id: string,
): RecipeBody | null {
  const old = body[kind].find((line) => line.id === oldId);
  if (!old || lineKindOf(source) !== kind) return null;
  const line = replacementLine(old, source, id, body.boilTimeMin);
  if (amount === "keep-ibu") {
    if (kind !== "hops") return null;
    const massG = keepIbuMassG(body, equipment, oldId, line as HopLine);
    if (massG === null) return null;
    return replaceLine(body, kind, oldId, { ...line, massG } as Line);
  }
  return replaceLine(body, kind, oldId, line);
}
