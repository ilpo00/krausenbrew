import { catalog, type CatalogItem, type IngredientType } from "@krausenbrew/catalog";
import type { OwnIngredient, OwnLibrary } from "../library/repository";

const MATCH_COUNT = 3;

export function resolveIngredient(type: IngredientType, id: string, own: OwnLibrary): CatalogItem | OwnIngredient | null {
  return (
    own.ingredients.find((item) => item.kind === type && item.id === id) ??
    catalog.find((item) => item.type === type && item.id === id) ??
    null
  );
}

function spaced(id: string): string {
  return id.replace(/-/g, " ").toLowerCase();
}

function levenshtein(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current.push(Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    previous = current;
  }
  return previous[b.length];
}

export function closeMatches(type: IngredientType, id: string): string[] {
  const query = spaced(id);
  return catalog
    .filter((item) => item.type === type)
    .map((item) => ({
      id: item.id,
      distance: Math.min(levenshtein(query, spaced(item.id)), levenshtein(query, item.name.toLowerCase())),
    }))
    .sort((a, b) => a.distance - b.distance || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, MATCH_COUNT)
    .map((match) => match.id);
}
