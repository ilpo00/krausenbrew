import { ebcToSrm } from "@krausenbrew/brew-calc";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EQUIPMENT, recipe } from "../../lib/batch/fixture";
import type { RecipeBody } from "../../lib/recipe/body";
import { computeNumbers } from "../../lib/recipe/calc";
import type { EquipmentOption, RecipeSummary } from "../../lib/recipe/repository";
import { beerColour } from "../../lib/recipe/workbench";

const state = vi.hoisted(() => ({
  ui: undefined as string | undefined,
  recipes: [] as unknown[] | null,
  equipment: [] as unknown[] | null,
  equipmentReads: 0,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (state.ui === undefined ? undefined : { value: state.ui }) }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) } }),
}));
vi.mock("../../lib/library/repository", () => ({ listOwn: async () => ({ ingredients: [], styles: [] }) }));
vi.mock("../../lib/recipe/repository", () => ({
  listRecipes: async () => state.recipes,
  listEquipment: async () => (state.equipmentReads++, state.equipment),
}));

import RecipesPage from "./page";

const dark = (): RecipeBody => {
  const body = recipe();
  return { ...body, fermentables: body.fermentables.map((line) => ({ ...line, colourLovibond: 100 })) };
};
const summary = (id: string, name: string, body: RecipeBody | null, styleName: string | null = null): RecipeSummary => ({
  id,
  name,
  updatedAt: "2026-12-01T10:00:00Z",
  styleName,
  body,
});
const colourOf = (body: RecipeBody, equipment: EquipmentOption[] = EQUIPMENT) =>
  beerColour(ebcToSrm(computeNumbers(body, equipment[0].body)!.ebc));

const render = async () => renderToStaticMarkup(await RecipesPage()).replaceAll("&#x27;", "'");
const rows = (html: string) => [...html.matchAll(/<li[^>]*>.*?<\/li>/g)].map((match) => match[0]);

beforeEach(() => {
  state.ui = undefined;
  state.recipes = [];
  state.equipment = EQUIPMENT;
  state.equipmentReads = 0;
});

describe("/recipes", () => {
  it("links to the recipe creator from the header actions", async () => {
    expect(await render()).toMatch(/<a [^>]*href="\/recipes\/create"[^>]*>Create with a prompt<\/a>/);
  });

  it("has no Sign out button", async () => {
    const html = await render();
    expect(html).not.toContain("Sign out");
    expect(html).toContain("Create with a prompt");
  });

  it.each([undefined, "1"])("renders the v1 list without reading equipment with the ui cookie %s", async (ui) => {
    state.ui = ui;
    state.recipes = [summary("r1", "Pale", recipe(), "Session pale")];
    const html = await render();
    expect(html).not.toContain("data-beer");
    expect(html).not.toContain("--v2-beer");
    expect(html).toMatch(
      /<ul class="[^"]*"><li class="[^"]*"><a class="[^"]*" href="\/recipes\/r1">Pale<\/a><span class="[^"]*">Session pale<\/span><time dateTime="2026-12-01T10:00:00Z" class="[^"]*">/,
    );
    expect(state.equipmentReads).toBe(0);
  });
});

describe("/recipes with ui=2", () => {
  beforeEach(() => {
    state.ui = "2";
  });

  it("fills each row with the engine's beer colour and keeps name, style and date", async () => {
    state.recipes = [summary("r1", "Pale", recipe(), "Session pale"), summary("r2", "Stout", dark())];
    const [pale, stout] = rows(await render());
    expect(colourOf(recipe())).not.toBe(colourOf(dark()));
    expect(pale).toContain('data-beer="pale"');
    expect(pale).toContain(`--v2-beer:${colourOf(recipe())}`);
    expect(stout).toContain('data-beer="dark"');
    expect(stout).toContain(`--v2-beer:${colourOf(dark())}`);
    expect(pale).toMatch(/href="\/recipes\/r1">Pale<\/a>.*>Session pale<.*Updated 1 Dec 2026/);
    expect(stout).toMatch(/href="\/recipes\/r2">Stout<\/a>.*>No style<.*Updated 1 Dec 2026/);
  });

  it("lists a recipe without a colour when its numbers cannot be computed", async () => {
    state.recipes = [
      summary("r1", "Invalid", null),
      summary("r2", "No yeast", { ...recipe(), yeasts: [] }),
      summary("r3", "No profile", { ...recipe(), equipmentProfileId: "gone" }),
    ];
    const listed = rows(await render());
    expect(listed).toHaveLength(3);
    for (const row of listed) expect(row).not.toMatch(/--v2-beer|data-beer/);
    expect(state.equipmentReads).toBe(1);
  });

  it("lists every recipe without a colour when the equipment read fails", async () => {
    state.equipment = null;
    state.recipes = [summary("r1", "Pale", recipe()), summary("r2", "Stout", dark())];
    const html = await render();
    expect(rows(html)).toHaveLength(2);
    expect(html).not.toContain("--v2-beer");
    expect(html).toContain(">Stout</a>");
  });

  it.each([
    [null, /<p role="alert"[^>]*>Couldn't load your recipes\. Reload the page to try again\.<\/p>/],
    [[], />No recipes yet\. Start one, or type in one you found\.<\/p>/],
  ])("shows the v1 text when the list is %j", async (recipes, text) => {
    state.recipes = recipes;
    const html = await render();
    expect(html).toMatch(text);
    expect(html).toMatch(/<h1[^>]*>Your recipes<\/h1>/);
    expect(html).toContain(">New recipe</button>");
    expect(html).not.toContain("<li");
    expect(state.equipmentReads).toBe(1);
  });
});
