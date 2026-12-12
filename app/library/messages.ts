import {
  numberRange,
  toDisplay,
  type FieldError,
  type Kind,
  type NumberField,
} from "../../lib/library/body";
import { displayRange, type StyleParameter } from "../../lib/library/style";

const NBSP = " ";

export function withUnit(value: number | string, unit: string): string {
  return unit === "" ? String(value) : `${value}${NBSP}${unit}`;
}

export const KIND_LABEL: Record<Kind | "style", string> = {
  fermentable: "Fermentable",
  hop: "Hop",
  yeast: "Yeast",
  style: "Style",
};

export const FIELD_COPY: Record<NumberField, { label: string; unit: string; help: string }> = {
  potentialPpg: {
    label: "Sugar yield",
    unit: "PPG",
    help: "Gravity points from one pound in one gallon. Pale malt is about 37.",
  },
  colourLovibond: { label: "Colour", unit: "EBC", help: "Colour in EBC. Pale malt is about 3, roasted malt over 500." },
  alphaAcidPercent: { label: "Alpha acid", unit: "%", help: "The bitterness strength printed on the pack." },
  attenuation: { label: "Attenuation", unit: "%", help: "How much of the sugar the yeast ferments. Most strains land at 70 to 80." },
};

export const STYLE_COPY: Record<StyleParameter, { label: string; unit: string; decimals: number; help: string }> = {
  og: { label: "Original gravity", unit: "", decimals: 3, help: "Gravity before fermentation, like 1.048." },
  fg: { label: "Final gravity", unit: "", decimals: 3, help: "Gravity when fermentation is done, like 1.010." },
  ibu: { label: "Bitterness", unit: "IBU", decimals: 0, help: "International bitterness units." },
  srm: { label: "Colour", unit: "EBC", decimals: 0, help: "Colour in EBC." },
  abv: { label: "Alcohol by volume", unit: "%", decimals: 1, help: "Finished beer strength." },
};

export const MESSAGES = {
  title: "Library",
  searchLabel: "Search the library",
  searchHelp: "Search by name or type, like “hop”, “yeast” or “lager”.",
  resultsTitle: "Results",
  emptyOwn: "Custom ingredients you create appear here.",
  typicalValue: "typical value",
  loadFailed: "Couldn't load your own ingredients and styles. The catalogue is still here. Reload the page to try again.",
  failed: "Couldn't save. Your entries are still here. Check your connection and try again.",
  fixFields: "Some entries need another look. Fix the marked fields, then add again.",
  nameError: "Give it a name of 1 to 100 characters.",
  orderError: "The maximum must be at least the minimum.",
  kindLabel: "Type",
  nameLabel: "Name",
  fermentableLabel: "Yeast can ferment it",
  fermentableHelp: "Untick for things like lactose that add body or sweetness but no alcohol.",
  newIngredientTitle: "New ingredient",
  newStyleTitle: "New style",
  newStyleHelp: "Set the ranges a beer in this style should land in.",
  addIngredient: "Add ingredient",
  cancel: "Cancel",
  addStyle: "Add style",
  adding: "Adding…",
  minLabel: "Min",
  maxLabel: "Max",
  edit: "Edit",
  delete: "Delete",
  deleting: "Deleting…",
  editIngredientTitle: "Edit ingredient",
  editStyleTitle: "Edit style",
  save: "Save changes",
  saving: "Saving…",
  fixFieldsEdit: "Some entries need another look. Fix the marked fields, then save again.",
  stale: "This item was changed or removed elsewhere. Reload the page to see the latest.",
  deleteIngredientWarning: "Recipes already using it keep their values.",
  deleteStyleWarning: "Recipes using it will show no style.",
} as const;

export const COLUMNS = ["Name", "Type", "Key values", "Origin"] as const;

export function noMatches(query: string): string {
  return `Nothing matches “${query.trim()}”. Check the spelling, or try another word.`;
}

export function resultsCount(count: number): string {
  return `${count} ${count === 1 ? "result" : "results"}`;
}

export function createdIngredient(name: string): string {
  return `Added “${name}” to your ingredients.`;
}

export function createdStyle(name: string): string {
  return `Added “${name}” to your styles.`;
}

export function editName(name: string): string {
  return `${MESSAGES.edit} ${name}`;
}

export function deleteName(name: string): string {
  return `${MESSAGES.delete} ${name}`;
}

export function deleteTitle(name: string): string {
  return `Delete “${name}”?`;
}

export function savedChanges(name: string): string {
  return `Saved changes to “${name}”.`;
}

export function deletedItem(name: string): string {
  return `Deleted “${name}”.`;
}

export function inputText(value: number): string {
  return value.toLocaleString("en-US", { useGrouping: false, maximumSignificantDigits: 12 });
}

function rangeText(min: number | string, minInclusive: boolean, max: number | string, unit: string): string {
  const upper = withUnit(max, unit);
  return minInclusive ? `between ${min} and ${upper}` : `above ${min} and at most ${upper}`;
}

export function numberFieldError(field: NumberField, error: FieldError): string {
  const { label, unit } = FIELD_COPY[field];
  const { min, minInclusive, max } = numberRange(field);
  const text = `${label} must be ${rangeText(toDisplay(field, min), minInclusive, toDisplay(field, max), unit)}.`;
  return error === "number" ? `Enter a number. ${text}` : text;
}

export function styleFieldError(parameter: StyleParameter, error: FieldError): string {
  if (error === "order") return MESSAGES.orderError;
  const { label, unit, decimals } = STYLE_COPY[parameter];
  const { min, max } = displayRange(parameter);
  const text = `${label} must be ${rangeText(min.toFixed(decimals), true, max.toFixed(decimals), unit)}.`;
  return error === "number" ? `Enter a number. ${text}` : text;
}
