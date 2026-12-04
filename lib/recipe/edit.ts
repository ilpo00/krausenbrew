import { searchCatalog, type CatalogItem } from "@krausenbrew/catalog";
import type { FermentableBody, HopBody, YeastBody } from "../library/body";
import type { OwnIngredient } from "../library/repository";
import { searchOwn } from "../library/search";
import type { FermentableLine, HopLine, LineKind, RecipeBody, YeastLine } from "./body";

export type Line = FermentableLine | HopLine | YeastLine;

export type Source = CatalogItem | OwnIngredient;

export function lineKindOf(source: Source): LineKind {
  const type = "type" in source ? source.type : source.kind;
  return type === "fermentable" ? "fermentables" : type === "hop" ? "hops" : "yeasts";
}

export function newLine(source: Source, id: string, boilTimeMin: number): Line {
  const origin =
    "type" in source
      ? { ref: { kind: "catalog" as const, id: source.id }, verified: source.verified }
      : { ref: { kind: "custom" as const, id: source.id } };
  const facts = "type" in source ? source : source.body;
  const kind = lineKindOf(source);
  if (kind === "fermentables") {
    const { potentialPpg, colourLovibond, fermentable } = facts as FermentableBody;
    return { id, name: source.name, ...origin, massKg: 0, potentialPpg, colourLovibond, use: "mash", fermentable };
  }
  if (kind === "hops") {
    const { alphaAcidPercent } = facts as HopBody;
    return {
      id,
      name: source.name,
      ...origin,
      form: "pellet",
      massG: 0,
      alphaAcidPercent,
      use: "boil",
      timeMin: boilTimeMin,
      temperatureC: null,
    };
  }
  return { id, name: source.name, ...origin, attenuation: (facts as YeastBody).attenuation };
}

export function addLine(body: RecipeBody, kind: LineKind, line: Line): RecipeBody {
  return { ...body, [kind]: [...body[kind], line] };
}

export function removeLine(body: RecipeBody, kind: LineKind, id: string): RecipeBody {
  return { ...body, [kind]: body[kind].filter((line) => line.id !== id) };
}

export function moveLine(body: RecipeBody, kind: LineKind, id: string, offset: -1 | 1): RecipeBody {
  const lines: Line[] = [...body[kind]];
  const from = lines.findIndex((line) => line.id === id);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= lines.length) return body;
  [lines[from], lines[to]] = [lines[to], lines[from]];
  return { ...body, [kind]: lines };
}

export function updateLine(body: RecipeBody, kind: LineKind, id: string, patch: Partial<Line>): RecipeBody {
  return { ...body, [kind]: body[kind].map((line) => (line.id === id ? { ...line, ...patch } : line)) };
}

export function searchSources(type: "fermentable" | "hop" | "yeast", own: OwnIngredient[], query: string): Source[] {
  return [...searchOwn(own, query), ...searchCatalog(query, [type])];
}
