import { lovibondToEbc, oneDecimal } from "../library/colour";
import {
  validateRecipeBody,
  withFermentationSteps,
  withMashSteps,
  withMisc,
  withWater,
  type FermentableLine,
  type HopLine,
  type MiscLine,
  type RecipeBody,
  type YeastLine,
} from "./body";
import { NBSP } from "./fields";

export type ConflictVersion = { version: number; body: RecipeBody };

export type CompareKind = "fermentables" | "hops" | "yeasts" | "misc";
export type FieldChange = { field: string; yours: string; other: string };
export type SettingDifference = FieldChange;
export type LineDifference = {
  id: string;
  label: string;
  kind: "changed" | "only-yours" | "only-other";
  changes: FieldChange[];
};
export type Comparison = { settings: SettingDifference[]; lines: Record<CompareKind, LineDifference[]> };
export type Names = { style: (id: string | null) => string; equipment: (id: string | null) => string };

type Described<T> = { label: (line: T) => string; fields: { field: string; show: (line: T) => string }[] };

const unit = (value: number | string, text: string) => `${value}${NBSP}${text}`;

const FERMENTABLE: Described<FermentableLine> = {
  label: (line) => `${line.name}, ${unit(line.massKg, "kg")}, ${line.use}`,
  fields: [
    { field: "Name", show: (line) => line.name },
    { field: "Amount", show: (line) => unit(line.massKg, "kg") },
    { field: "Use", show: (line) => line.use },
    { field: "Potential", show: (line) => unit(line.potentialPpg, "PPG") },
    { field: "Colour", show: (line) => unit(oneDecimal(lovibondToEbc(line.colourLovibond)), "EBC") },
  ],
};

const HOP: Described<HopLine> = {
  label: (line) => `${line.name}, ${unit(line.massG, "g")}, ${line.use}`,
  fields: [
    { field: "Name", show: (line) => line.name },
    { field: "Amount", show: (line) => unit(line.massG, "g") },
    { field: "Use", show: (line) => line.use },
    { field: "Time", show: (line) => unit(line.timeMin, "min") },
    { field: "Form", show: (line) => line.form },
    { field: "Alpha acid", show: (line) => unit(line.alphaAcidPercent, "%") },
    { field: "Temperature", show: (line) => (line.temperatureC === null ? "None" : unit(line.temperatureC, "°C")) },
  ],
};

const YEAST: Described<YeastLine> = {
  label: (line) => line.name,
  fields: [
    { field: "Name", show: (line) => line.name },
    { field: "Attenuation", show: (line) => unit(Number((line.attenuation * 100).toPrecision(12)), "%") },
  ],
};

const MISC: Described<MiscLine> = {
  label: (line) => `${line.name}, ${unit(line.amount, line.unit)}, ${line.stage}`,
  fields: [
    { field: "Name", show: (line) => line.name },
    { field: "Amount", show: (line) => unit(line.amount, line.unit) },
    { field: "Stage", show: (line) => line.stage },
    { field: "Time", show: (line) => (line.timeMin === null ? "None" : unit(line.timeMin, "min")) },
    { field: "Notes", show: (line) => (line.notes === "" ? "None" : line.notes) },
  ],
};

export function normalise(body: RecipeBody): RecipeBody {
  return withFermentationSteps(withMisc(withMashSteps(withWater(body))));
}

function compareLines<T extends { id: string }>(yours: T[], other: T[], described: Described<T>): LineDifference[] {
  const result: LineDifference[] = [];
  const otherById = new Map(other.map((line) => [line.id, line]));
  const yoursIds = new Set(yours.map((line) => line.id));
  for (const line of yours) {
    const match = otherById.get(line.id);
    if (!match) {
      result.push({ id: line.id, label: described.label(line), kind: "only-yours", changes: [] });
      continue;
    }
    const changes = described.fields
      .map(({ field, show }) => ({ field, yours: show(line), other: show(match) }))
      .filter((change) => change.yours !== change.other);
    if (changes.length > 0) result.push({ id: line.id, label: described.label(line), kind: "changed", changes });
  }
  for (const line of other) {
    if (!yoursIds.has(line.id)) result.push({ id: line.id, label: described.label(line), kind: "only-other", changes: [] });
  }
  return result;
}

export function compareBodies(yoursBody: RecipeBody, otherBody: RecipeBody, names: Names): Comparison {
  const yours = normalise(yoursBody);
  const other = normalise(otherBody);
  const settings: SettingDifference[] = [
    { field: "Name", yours: yours.name, other: other.name },
    { field: "Style", yours: names.style(yours.styleId), other: names.style(other.styleId) },
    { field: "Equipment", yours: names.equipment(yours.equipmentProfileId), other: names.equipment(other.equipmentProfileId) },
    { field: "Batch size", yours: unit(yours.batchSizeL, "L"), other: unit(other.batchSizeL, "L") },
    { field: "Boil time", yours: unit(yours.boilTimeMin, "min"), other: unit(other.boilTimeMin, "min") },
  ].filter((setting) => setting.yours !== setting.other);
  return {
    settings,
    lines: {
      fermentables: compareLines(yours.fermentables, other.fermentables, FERMENTABLE),
      hops: compareLines(yours.hops, other.hops, HOP),
      yeasts: compareLines(yours.yeasts, other.yeasts, YEAST),
      misc: compareLines(yours.misc ?? [], other.misc ?? [], MISC),
    },
  };
}

export function hasDifferences(comparison: Comparison): boolean {
  return comparison.settings.length > 0 || Object.values(comparison.lines).some((lines) => lines.length > 0);
}

export function validConflict(entry: { version: number; body: unknown } | null): ConflictVersion | null {
  return entry && validateRecipeBody(entry.body) ? { version: entry.version, body: normalise(entry.body) } : null;
}

export function conflictFromRevision(
  recipeVersion: number,
  revision: { version: number; body: unknown } | null,
): ConflictVersion | null {
  return revision && recipeVersion === revision.version + 1 ? validConflict(revision) : null;
}
