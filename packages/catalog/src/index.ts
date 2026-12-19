import dryStylesData from "./dry-styles.json";
import fermentablesData from "../data/fermentables.json";
import hopsData from "../data/hops.json";
import yeastsData from "../data/yeasts.json";
import type { CatalogFermentable, CatalogHop, CatalogItem, CatalogYeast, IngredientType } from "./types";

export * from "./starters";
export * from "./types";
export * from "./water-presets";

export const fermentables: readonly CatalogFermentable[] = fermentablesData.items;
export const hops: readonly CatalogHop[] = hopsData.items;
export const yeasts: readonly CatalogYeast[] = yeastsData.items;

export const dryStyles: readonly string[] = dryStylesData.items;

export const catalog: readonly CatalogItem[] = [
  ...fermentables.map((item) => ({ ...item, type: "fermentable" as const })),
  ...hops.map((item) => ({ ...item, type: "hop" as const })),
  ...yeasts.map((item) => ({ ...item, type: "yeast" as const })),
];

function groupOf(item: CatalogItem): string {
  if (item.type === "fermentable") return item.category;
  if (item.type === "hop") return item.purpose;
  return item.kind;
}

export function searchCatalog(query: string, types?: readonly IngredientType[]): CatalogItem[] {
  const needle = query.trim().toLowerCase();
  return catalog.filter((item) => {
    if (types && !types.includes(item.type)) return false;
    if (needle === "") return true;
    return [item.name, item.id, groupOf(item), item.type].some((text) => text.toLowerCase().includes(needle));
  });
}
