import { readFileSync } from "node:fs";
import type { GfRecipe } from "./grainfather";

const dir = new URL("../../../../docs/phase-2/fixtures/", import.meta.url);

function load<T>(file: string): T {
  return JSON.parse(readFileSync(new URL(file, dir), "utf8")) as T;
}

export interface Expected {
  og: number;
  fg: number;
  srm: number;
  ibu: number;
  abv: number;
}

interface Override {
  og: number;
  fg: number;
  srm: number;
  ibu: number;
}

export function userRecipes(): GfRecipe[] {
  return load<{ recipes: GfRecipe[] }>("gf-user-recipes.json").recipes;
}

export function probeRecipes(): GfRecipe[] {
  return load<{ recipes: GfRecipe[] }>("gf-probe-recipes.json").recipes;
}

export function expectedValues(recipe: GfRecipe): Expected {
  const overrides = load<{ recipes: Record<string, Override> }>("live-engine-overrides.json").recipes;
  const o = overrides[String(recipe.id)];
  if (!o) {
    return { og: recipe.og, fg: recipe.fg, srm: recipe.srm, ibu: recipe.ibu, abv: recipe.abv };
  }
  return { og: o.og, fg: o.fg, srm: o.srm, ibu: o.ibu, abv: (o.og - o.fg) * 131.25 };
}
