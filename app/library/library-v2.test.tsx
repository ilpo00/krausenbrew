import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { OwnIngredient, OwnStyle } from "../../lib/library/repository";
import { MESSAGES, deleteName, editName } from "./messages";
import LibraryPage from "./page";

const ui = vi.hoisted(() => ({ v2: false, own: null as { ingredients: OwnIngredient[]; styles: OwnStyle[] } | null }));

vi.mock("../ui-v2", () => ({ isV2: async () => ui.v2 }));
vi.mock("../../lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u" } } }) } }) }));
vi.mock("../../lib/library/repository", () => ({ listOwn: async () => ui.own }));

const OWN = {
  ingredients: [{ id: "i1", version: 1, name: "House malt", kind: "fermentable", body: { potentialPpg: 36, colourLovibond: 10, fermentable: true } }],
  styles: [
    {
      id: "s1",
      version: 1,
      name: "House pale",
      body: { ogMin: 1.044, ogMax: 1.056, fgMin: 1.008, fgMax: 1.014, ibuMin: 20, ibuMax: 40, srmMin: 3, srmMax: 7, abvMin: 4.5, abvMax: 5.5 },
    },
  ],
} satisfies { ingredients: OwnIngredient[]; styles: OwnStyle[] };

const page = async (v2: boolean, own: typeof ui.own = OWN) => {
  ui.v2 = v2;
  ui.own = own;
  return renderToStaticMarkup(await LibraryPage());
};

const rows = (html: string) => html.match(/<li[^>]*>.*?<\/li>/g) ?? [];
const row = (html: string, name: string) => rows(html).find((item) => item.includes(`<strong>${name}</strong>`))!;
const text = (html: string) => html.replace(/<[^>]*>/g, "|");

describe("library page version", () => {
  it("renders the v1 table without the new look and the v2 list with it", async () => {
    const v1 = await page(false);
    expect(v1).toMatch(/^<main class=[^>]*><h1/);
    expect(v1).toContain("<table");
    expect(v1).toContain(MESSAGES.searchHelp.slice(0, 20));
    expect(v1).not.toContain("aria-expanded");

    const v2 = await page(true);
    expect(v2).toMatch(/^<main><div[^>]*><h1/);
    expect(v2).not.toContain("<table");
    expect(v2).not.toContain(MESSAGES.searchHelp.slice(0, 20));
    expect(rows(v2)).toHaveLength(60);
    expect(v2).toContain("60 results");
  });
});

describe("library, new look", () => {
  it("shows name, type, origin and one main value, with the rest in a closed panel", async () => {
    const html = await page(true);
    for (const item of rows(html)) {
      expect(item.match(/aria-expanded/g)).toHaveLength(1);
      expect(item).toMatch(/<button type="button"[^>]*aria-expanded="false" aria-controls="([^"]+)".*<div id="\1"[^>]* hidden=""/);
    }

    const [head, panel] = row(html, "House malt").split('hidden=""');
    expect(text(head)).toContain("Fermentable · Yours");
    expect(text(head)).toContain("|36\u00a0PPG|");
    expect(text(head)).toContain("|19.7\u00a0EBC|");
    expect(head).not.toContain("°L");
    expect(panel).toContain("°L");
    expect(panel).toContain(`aria-label="${editName("House malt")}"`);
    expect(panel).toContain(`aria-label="${deleteName("House malt")}"`);
    expect(panel).not.toContain(MESSAGES.typicalValue);

    const [styleHead, stylePanel] = row(html, "House pale").split('hidden=""');
    expect(text(styleHead)).toContain("|OG 1.044–1.056|");
    expect(styleHead).not.toContain("IBU");
    expect(stylePanel).toContain("IBU 20–40");
    expect(stylePanel).toContain("5.9–13.8\u00a0EBC");

    const [catalogueHead, cataloguePanel] = row(html, "Pilsner malt").split('hidden=""');
    expect(text(catalogueHead)).toContain("Fermentable · Catalogue");
    expect(cataloguePanel).toContain(MESSAGES.typicalValue);
    expect(cataloguePanel).not.toContain("<button");
  });

  it("starts with both create forms hidden behind their buttons", async () => {
    const html = await page(true);
    for (const [form, title] of [
      ["ingredient", MESSAGES.newIngredientTitle],
      ["style", MESSAGES.newStyleTitle],
    ]) {
      expect(html).toMatch(new RegExp(`<button[^>]*aria-expanded="false" aria-controls="library-new-${form}">${title}</button>`));
      expect(html).toMatch(new RegExp(`<div id="library-new-${form}"[^>]* hidden=""><section`));
    }
  });

  it("keeps the load-failed alert and the empty-library message", async () => {
    const failed = await page(true, null);
    expect(failed).toMatch(/<p role="alert"[^>]*>/);
    expect(failed).toContain(MESSAGES.loadFailed.slice(10, 50));
    expect(failed).not.toContain(MESSAGES.emptyOwn);
    expect(await page(true, { ingredients: [], styles: [] })).toContain(MESSAGES.emptyOwn);
  });
});
