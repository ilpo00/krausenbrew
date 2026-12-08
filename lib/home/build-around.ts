import { fermentables, hops, type CatalogItem } from "@krausenbrew/catalog";

export type BuildAround = Extract<CatalogItem, { type: "hop" | "fermentable" }>;

const ITEMS: readonly BuildAround[] = [
  ...hops.map((hop) => ({ type: "hop" as const, ...hop })),
  ...fermentables.map((fermentable) => ({ type: "fermentable" as const, ...fermentable })),
];

const DAY_MS = 86_400_000;

export function dayOfYearUTC(date: Date): number {
  const year = date.getUTCFullYear();
  return (Date.UTC(year, date.getUTCMonth(), date.getUTCDate()) - Date.UTC(year, 0, 1)) / DAY_MS + 1;
}

export function pickBuildAround(date: Date): BuildAround {
  return ITEMS[(dayOfYearUTC(date) - 1) % ITEMS.length];
}
