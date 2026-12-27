import { calculateRecipe } from "@krausenbrew/brew-calc";
import { fermentables, hops } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EQUIPMENT, WATER, recipe } from "../lib/batch/fixture";
import type { RecentBatch, RecentBatches } from "../lib/batch/repository";
import { buildBatchBody } from "../lib/batch/snapshot";
import { pickBuildAround } from "../lib/home/build-around";
import { lovibondToEbc, oneDecimal } from "../lib/library/colour";
import type { OwnLibrary } from "../lib/library/repository";
import { toEngineInputs, type RecipeBody } from "../lib/recipe/body";
import type { LatestRecipe } from "../lib/recipe/repository";
import { format } from "../lib/recipe/style-fit";
import { ContinueRecipeView } from "./continue-recipe";
import v2 from "./dashboard-v2.module.css";
import { Dashboard, type DashboardProps } from "./dashboard";
import { withUnit } from "./recipes/[id]/messages";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("./dashboard-lazy", async () => {
  const { ContinueRecipe } = await import("./continue-recipe");
  const { NewRecipeButton } = await import("./recipes/new-recipe-button");
  return { LazyContinueRecipe: ContinueRecipe, LazyNewRecipeButton: NewRecipeButton };
});

const STYLE_BODY = { ogMin: 1.044, ogMax: 1.056, fgMin: 1.008, fgMax: 1.014, ibuMin: 20, ibuMax: 40, srmMin: 3, srmMax: 7, abvMin: 4.5, abvMax: 5.5 };
const LIBRARY: OwnLibrary = {
  ingredients: [],
  styles: [
    { id: "s1", version: 1, name: "Session pale", body: STYLE_BODY },
    { id: "s2", version: 1, name: "Strong pale", body: STYLE_BODY },
  ],
};
const FOUND: Extract<LatestRecipe, { status: "found" }> = { status: "found", id: "r1", version: 3, name: "Pale ale", styleId: "s1", body: recipe() };
const SMALL = { id: "e2", name: "Small kit", body: { ...EQUIPMENT[0].body, efficiency: 0.6 } };
const HOP = pickBuildAround(new Date("2026-01-01T00:00:00Z"));
const MALT = pickBuildAround(new Date("2026-01-21T00:00:00Z"));

function batch(id: string, brewDate: string | null, latestGravity: number | null, name = `Batch ${id}`): RecentBatch {
  const body = buildBatchBody({ recipeId: "r1", recipe: { ...recipe(), name }, equipment: EQUIPMENT, waterProfiles: WATER })!;
  return { id, brewDate, body: { ...body, brewDate }, latestGravity };
}

const NO_BATCHES: RecentBatches = { batches: [], readingsLoaded: true };

function render(props: Partial<DashboardProps> = {}) {
  const html = renderToStaticMarkup(
    <Dashboard userId="u1" name="" recipe={FOUND} equipment={EQUIPMENT} library={LIBRARY} batches={NO_BATCHES} pick={HOP} {...props} />,
  );
  return html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"');
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const section = (html: string, id: string) => {
  const start = html.indexOf(`aria-labelledby="${id}"`);
  return start < 0 ? "" : html.slice(start, html.indexOf("</section>", start));
};
const value = (html: string, label: string) => html.match(new RegExp(`<dt>${label}</dt><dd>([^<]*)</dd>`))?.[1];

describe("Dashboard", () => {
  it("shows Welcome back, New recipe and three panels with h2 headings", () => {
    const html = render({ batches: { batches: [batch("b1", "2026-12-04", null)], readingsLoaded: true } });
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Welcome back<\/h1>/);
    expect(html).toMatch(/<button[^>]*>New recipe<\/button>/);
    for (const [id, title] of [["continue-title", "Continue"], ["batches-title", "Batches"], ["build-around-title", "Build around"]]) {
      expect(html).toMatch(new RegExp(`<section[^>]*aria-labelledby="${id}"><h2 id="${id}"[^>]*>${title}</h2>`));
    }
  });

  it("greets a named user by name", () => {
    expect(render({ name: "Ada" })).toMatch(/<h1[^>]*>Welcome back, Ada<\/h1>/);
  });

  it("shows the latest recipe with the editor's numbers", () => {
    const continuePanel = section(render(), "continue-title");
    const { recipe: inputs, equipment } = toEngineInputs(recipe(), EQUIPMENT[0].body);
    const result = calculateRecipe(inputs, equipment);
    expect(continuePanel).toContain(">Pale ale</h3>");
    expect(continuePanel).toContain(">Session pale</p>");
    expect(value(continuePanel, "OG")).toBe(format("og", result.og));
    expect(value(continuePanel, "FG")).toBe(format("fg", result.fg));
    expect(value(continuePanel, "ABV")).toBe(withUnit(format("abv", result.abv), "%"));
    expect(value(continuePanel, "IBU")).toBe(withUnit(format("ibu", result.ibu), "IBU"));
    expect(value(continuePanel, "Colour")).toBe(withUnit(format("ebc", result.ebc), "EBC"));
    expect(value(continuePanel, "Pre-boil")).toBe(withUnit(result.volumes.preBoilL.toFixed(1), "L"));
    expect(value(continuePanel, "Post-boil")).toBe(withUnit(result.volumes.postBoilL.toFixed(1), "L"));
    expect(continuePanel).toMatch(/<a[^>]*href="\/recipes\/r1"[^>]*>Open recipe<\/a>/);
    expect(continuePanel).toMatch(/<a[^>]*href="\/recipes"[^>]*>All recipes<\/a>/);
  });

  it("shows No style when the recipe has none", () => {
    expect(section(render({ recipe: { ...FOUND, styleId: null } }), "continue-title")).toContain(">No style</p>");
  });

  it.each([
    ["no yeast", { recipe: { ...FOUND, body: { ...recipe(), yeasts: [] } } }],
    ["missing equipment", { equipment: [] }],
  ])("asks to open the recipe when its numbers can't be computed (%s)", (_, props) => {
    const continuePanel = section(render(props), "continue-title");
    expect(continuePanel).toContain(">Pale ale</h3>");
    expect(continuePanel).toContain("Open the recipe to see its numbers.");
    expect(continuePanel).not.toContain("<dl");
  });

  it("shows the first-recipe state and no Batches panel with no recipes and no batches", () => {
    const html = render({ recipe: { status: "none" } });
    const continuePanel = section(html, "continue-title");
    expect(continuePanel).toMatch(/<h2[^>]*>Start your first recipe<\/h2>/);
    expect(continuePanel).toMatch(/<button[^>]*>New recipe<\/button>/);
    expect(html).toContain(">Build around</h2>");
    expect(html).not.toContain(">Batches</h2>");
    expect([...html.matchAll(/<a[^>]*href="(\/starters[^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => [m[1], m[2]])).toEqual([["/starters", "Browse starter recipes"]]);
    expect(html).not.toContain("<article");
  });

  it("shows the no-batches line when there are recipes but no batches", () => {
    const panel = section(render(), "batches-title");
    expect(panel).toContain(">No batches in progress. Open a recipe and choose Brew this.</p>");
    expect(panel).not.toContain("No batches yet");
  });

  it("lists batches with status, brew date, expected OG, latest gravity and links", () => {
    const batches = [batch("b1", "2026-12-04", 1.012), batch("b2", null, null, "A very long batch name")];
    const panel = section(render({ batches: { batches, readingsLoaded: true } }), "batches-title");
    const items = panel.split("<li").slice(1);
    expect(items).toHaveLength(2);
    expect(items[0]).toContain(">Batch b1</h3>");
    expect(items[0]).toContain('<time dateTime="2026-12-04">4 Dec 2026</time>');
    expect(value(items[0], "Expected OG")).toBe(format("og", batches[0].body.calc_snapshot.numbers.og));
    expect(value(items[0], "Latest gravity")).toBe("1.012");
    expect(items[1]).toContain(">A very long batch name</h3>");
    expect(value(items[1], "Brew date")).toBe("No brew date");
    expect(value(items[1], "Latest gravity")).toBe("No readings yet");
    for (const [index, id] of ["b1", "b2"].entries()) {
      expect(items[index]).toMatch(new RegExp(`<a[^>]*href="/batches/${id}"[^>]*>Batch log</a>`));
      expect(items[index]).toMatch(new RegExp(`<a[^>]*href="/batches/${id}/brew-day"[^>]*>Brew day checklist</a>`));
      expect(items[index]).toMatch(new RegExp(`<a[^>]*href="/batches/${id}/shopping-list"[^>]*>Shopping list</a>`));
    }
    expect(value(items[0], "Status")).toBe("Planned");
    expect(value(items[1], "Status")).toBe("Planned");
  });

  it("shows each batch's own status label", () => {
    const brewing = batch("b1", null, null);
    const fermenting = batch("b2", null, null);
    const batches = [
      { ...brewing, body: { ...brewing.body, status: "brewing" as const } },
      { ...fermenting, body: { ...fermenting.body, status: "fermenting" as const } },
    ];
    const items = section(render({ batches: { batches, readingsLoaded: true } }), "batches-title").split("<li").slice(1);
    expect([value(items[0], "Status"), value(items[1], "Status")]).toEqual(["Brewing", "Fermenting"]);
  });

  it.each([
    ["no batches", NO_BATCHES],
    ["batches", { batches: [batch("b1", null, null)], readingsLoaded: true }],
    ["a failed batch query", null],
  ])("links to the finished batches page with %s", (_name, batches) => {
    const panel = section(render({ batches }), "batches-title");
    expect(panel).toMatch(/<a[^>]*href="\/batches\/finished"[^>]*>Finished batches<\/a>/);
    expect(panel.match(/href="\/batches\/finished"/g)).toHaveLength(1);
  });

  it("shows at most three batches", () => {
    const batches = ["b1", "b2", "b3", "b4"].map((id) => batch(id, null, null));
    expect(section(render({ batches: { batches, readingsLoaded: true } }), "batches-title").split("<li").slice(1)).toHaveLength(3);
  });

  it("drops the gravity line when the readings failed to load", () => {
    const panel = section(render({ batches: { batches: [batch("b1", null, null)], readingsLoaded: false } }), "batches-title");
    expect(panel).toContain(">Batch b1</h3>");
    expect(panel).not.toContain("Latest gravity");
    expect(panel).not.toContain("No readings yet");
    expect(panel).not.toContain('role="alert"');
  });

  it.each([
    ["recipe", { recipe: { status: "failed" } as LatestRecipe }],
    ["equipment", { equipment: null }],
    ["library", { library: null }],
  ])("shows one alert in Continue when the %s load fails, and the other panels still render", (_, props) => {
    const html = render(props);
    expect(section(html, "continue-title")).toMatch(/<p role="alert"[^>]*>Couldn't load your recipe\. Reload the page to try again\.<\/p>/);
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).toContain(">No batches in progress. Open a recipe and choose Brew this.</p>");
    expect(html).toContain(">Build around</h2>");
  });

  it("shows one alert in Batches when the batches load fails, and Continue still renders", () => {
    const html = render({ batches: null });
    expect(section(html, "batches-title")).toMatch(/<p role="alert"[^>]*>Couldn't load your batches\. Reload the page to try again\.<\/p>/);
    expect(section(html, "batches-title")).not.toContain("No batches");
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(section(html, "continue-title")).toContain(">Pale ale</h3>");
    expect(html).toContain(">Build around</h2>");
  });

  it("never shows save status, a status region or an ingredients link", () => {
    for (const props of [{}, { recipe: { status: "none" } as LatestRecipe }, { batches: { batches: [batch("b1", null, 1.01)], readingsLoaded: true } }]) {
      const html = render(props);
      expect(html).not.toMatch(/Saved|Saving/);
      expect(html).not.toContain('role="status"');
      expect(html).not.toContain('href="/ingredients');
    }
  });

  it("builds around a hop with its alpha acid and the unverified note", () => {
    const panel = section(render({ pick: HOP }), "build-around-title");
    expect(HOP).toEqual({ type: "hop", ...hops[0] });
    expect(panel).toContain(`>${hops[0].name}</h3>`);
    expect(panel).toContain(">Hop</p>");
    expect(panel).toContain(`>${hops[0].description}</p>`);
    expect(value(panel, "Alpha acid")).toBe(withUnit(oneDecimal(hops[0].alphaAcidPercent), "%"));
    expect(panel).toContain("Typical value, not yet checked against a cited source.");
    expect(panel).toMatch(new RegExp(`<button type="button"[^>]*>Start a recipe with ${escape(hops[0].name)}</button>`));
    expect(panel).not.toContain('href="/recipes"');
    expect(panel).not.toContain("<a");
  });

  it("builds around a malt with its colour in EBC", () => {
    const panel = section(render({ pick: MALT }), "build-around-title");
    expect(panel).toContain(`>${fermentables[0].name}</h3>`);
    expect(panel).toContain(">Malt</p>");
    expect(value(panel, "Colour")).toBe(withUnit(oneDecimal(lovibondToEbc(fermentables[0].colourLovibond)), "EBC"));
    expect(panel).toMatch(new RegExp(`<button type="button"[^>]*>Start a recipe with ${escape(fermentables[0].name)}</button>`));
    expect(panel).not.toContain('href="/recipes"');
    expect(panel).not.toContain("<a");
  });

  it("v1 dashboard has no v2 markup", () => {
    const html = render({ batches: { batches: [batch("b1", "2026-12-04", 1.02)], readingsLoaded: true } });
    expect(html).toContain(">Batch b1</h3>");
    expect(html).not.toContain("data-beer");
    expect(html).not.toContain("--v2-beer");
    expect(html).not.toContain(v2.cards);
  });
});

describe("Continue view", () => {
  const view = (local: RecipeBody | null) =>
    renderToStaticMarkup(<ContinueRecipeView recipe={FOUND} local={local} equipment={[...EQUIPMENT, SMALL]} styles={LIBRARY.styles} />).replaceAll("&#x27;", "'");

  it("shows the local body's name, style and numbers when it is given", () => {
    const local: RecipeBody = { ...recipe(), name: "Pale ale, renamed", styleId: "s2", equipmentProfileId: "e2", batchSizeL: 19 };
    const html = view(local);
    const { recipe: inputs, equipment } = toEngineInputs(local, SMALL.body);
    const result = calculateRecipe(inputs, equipment);
    expect(result.og).not.toBe(calculateRecipe(toEngineInputs(recipe(), EQUIPMENT[0].body).recipe, EQUIPMENT[0].body).og);
    expect(html).toContain(">Pale ale, renamed</h3>");
    expect(html).toContain(">Strong pale</p>");
    expect(html).not.toContain(">Pale ale</h3>");
    expect(value(html, "OG")).toBe(format("og", result.og));
    expect(value(html, "IBU")).toBe(withUnit(format("ibu", result.ibu), "IBU"));
    expect(value(html, "Colour")).toBe(withUnit(format("ebc", result.ebc), "EBC"));
    expect(value(html, "Pre-boil")).toBe(withUnit(result.volumes.preBoilL.toFixed(1), "L"));
    expect(html).toMatch(/<a[^>]*href="\/recipes\/r1"[^>]*>Open recipe<\/a>/);
    expect(html).not.toMatch(/Saved|Saving|role="status"/);
  });

  it("shows the server row without a local body", () => {
    const html = view(null);
    const { recipe: inputs, equipment } = toEngineInputs(recipe(), EQUIPMENT[0].body);
    expect(html).toContain(">Pale ale</h3>");
    expect(html).toContain(">Session pale</p>");
    expect(value(html, "OG")).toBe(format("og", calculateRecipe(inputs, equipment).og));
    expect(html).toMatch(/<a[^>]*href="\/recipes\/r1"[^>]*>Open recipe<\/a>/);
  });
});
