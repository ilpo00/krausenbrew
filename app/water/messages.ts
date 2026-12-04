import { RANGE, type WaterField } from "../../lib/water/body";

export const NBSP = " ";

export const FIELD_LABEL: Record<WaterField, string> = {
  calciumPpm: "Calcium",
  magnesiumPpm: "Magnesium",
  sodiumPpm: "Sodium",
  chloridePpm: "Chloride",
  sulfatePpm: "Sulfate",
  bicarbonatePpm: "Bicarbonate",
};

export const MESSAGES = {
  saved: "Saved. Recipes that use this profile now use these values.",
  conflict: "This profile was changed somewhere else. Reload to see the latest, then make your edit again.",
  reloadAction: "Reload",
  failed: "Couldn't save. Your edits are still here. Check your connection and try again.",
  deleteFailed: "Couldn't delete. Check your connection and try again.",
  deleteConflict: "This profile was changed somewhere else. Reload to see the latest, then delete it again.",
  loadFailed: "Couldn't load your water profiles. Reload the page to try again.",
  fixFields: "Some values are out of range. Fix the marked fields, then save.",
  nameError: "Give the profile a name, up to 100 characters.",
  empty: "No water profiles yet. Add one from your water report, then pick it in a recipe.",
  intro: "Save a water report here once and pick it as the source or the target in any recipe. Changes apply to every recipe that uses the profile.",
  deleteWarning: "Recipes that use it will show None selected.",
} as const;

export type CardNotice = "saved" | "conflict" | "failed" | "fixFields" | "deleteFailed" | "deleteConflict";

export function withUnit(value: number | string, unit: string): string {
  return `${value}${NBSP}${unit}`;
}

export function rangeMessage(field: WaterField): string {
  return `${FIELD_LABEL[field]} must be between ${RANGE.min} and ${withUnit(RANGE.max, "ppm")}.`;
}

export function fieldError(field: WaterField, isNumber: boolean): string {
  return isNumber ? rangeMessage(field) : `Enter a number. ${rangeMessage(field)}`;
}
