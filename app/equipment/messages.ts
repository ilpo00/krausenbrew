import { RANGES, toDisplay, type EquipmentField } from "../../lib/equipment/body";

export const FIELD_COPY: Record<EquipmentField, { label: string; unit: string; help: string }> = {
  batchSizeL: { label: "Batch size", unit: "L", help: "The beer you want in the fermenter." },
  lossesL: { label: "Trub and chiller loss", unit: "L", help: "Wort left behind in the kettle and chiller." },
  boilOffLPerHour: { label: "Boil-off", unit: "L/h", help: "Water that steams off in each hour of boiling." },
  mashDeadSpaceL: { label: "Mash dead space", unit: "L", help: "Liquid that stays under the grain and can't be drained." },
  mashRatioLPerKg: { label: "Mash thickness", unit: "L/kg", help: "Water added for each kilogram of grain." },
  grainAbsorptionLPerKg: { label: "Grain absorption", unit: "L/kg", help: "Water the grain soaks up and keeps." },
  efficiency: { label: "Efficiency", unit: "%", help: "The share of the grain's sugar that ends up in your wort." },
  maxPreBoilL: {
    label: "Largest pre-boil volume",
    unit: "L",
    help: "The most your kettle takes before the boil. Leave empty for no warning.",
  },
};

export const MESSAGES = {
  saved: "Saved. The preview below now uses these values.",
  conflict: "This profile was changed somewhere else. Reload to see the latest, then make your edit again.",
  reloadAction: "Reload",
  resetAnnouncement: "Form reset to the preset. Save to keep it.",
  resetHelp: "Resets the form only. Save to keep it.",
  unsaved: "Not saved yet",
  failed: "Couldn't save. Your edits are still here. Check your connection and try again.",
  loadFailed: "Couldn't load your equipment. Reload the page to try again.",
  fixFields: "Some values are out of range. Fix the marked fields, then save.",
} as const;

export type SaveNotice = "saved" | "conflict" | "failed";

const NBSP = "\u00a0";

export function withUnit(value: number | string, unit: string): string {
  return `${value}${NBSP}${unit}`;
}

export function rangeMessage(field: EquipmentField): string {
  const { label, unit } = FIELD_COPY[field];
  const { min, minInclusive, max } = RANGES[field];
  const lower = toDisplay(field, min);
  const upper = toDisplay(field, max);
  if (minInclusive) return `${label} must be between ${lower} and ${withUnit(upper, unit)}.`;
  return `${label} must be above ${lower} and at most ${withUnit(upper, unit)}.`;
}

export function fieldError(field: EquipmentField, isNumber: boolean): string {
  return isNumber ? rangeMessage(field) : `Enter a number. ${rangeMessage(field)}`;
}
