import { catalog } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import IngredientsPage from "./page";

const cookie = vi.hoisted(() => ({ ui: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (cookie.ui === undefined ? undefined : { value: cookie.ui }) }),
}));

const escape = (text: string) => renderToStaticMarkup(<>{text}</>);
const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const render = async (ui?: string) => {
  cookie.ui = ui;
  return renderToStaticMarkup(await IngredientsPage());
};
const html = await render();
const v2 = await render("2");

function section(title: string): string {
  const start = html.indexOf(`>${title}</h2>`);
  expect(start, title).toBeGreaterThan(-1);
  const end = html.indexOf("</section>", start);
  return html.slice(start, end);
}

describe("/ingredients", () => {
  it("has one h1 and the Hops, Fermentables and Yeasts sections in that order", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Ingredients<\/h1>/);
    const headings = [...html.matchAll(/<h2[^>]*>([^<]+)<\/h2>/g)].map((match) => match[1]);
    expect(headings).toEqual(["Hops", "Fermentables", "Yeasts"]);
  });

  it.each([
    ["Hops", "hop"],
    ["Fermentables", "fermentable"],
    ["Yeasts", "yeast"],
  ] as const)("%s lists every catalogue row of that kind in order, linked to its page, with its group word", (title, type) => {
    const part = section(title);
    const rows = catalog.filter((item) => item.type === type);
    const links = [...part.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((match) => [match[1], match[2]]);
    expect(links).toEqual(rows.map((item) => [`/ingredients/${type}/${item.id}`, escape(item.name)]));
    for (const item of rows) {
      const group = item.type === "hop" ? item.purpose : item.type === "fermentable" ? item.category : item.kind;
      expect(part).toMatch(new RegExp(`>${escapeRe(escape(item.name))}</a><span class="[^"]*group[^"]*">${escapeRe(escape(group))}</span>`));
    }
  });

  it("links every catalogue row exactly once and shows no numbers", () => {
    const links = [...html.matchAll(/href="(\/ingredients\/[^"]+)"/g)].map((match) => match[1]);
    expect(links.sort()).toEqual(catalog.map((item) => `/ingredients/${item.type}/${item.id}`).sort());
    const text = catalog.reduce((rest, item) => rest.replace(escape(item.name), ""), html).replace(/<[^>]*>/g, " ");
    expect(text).not.toMatch(/\d/);
  });
});

describe("/ingredients with ui=2", () => {
  it("changes only the main element's skin, with the h1 first and no data note", () => {
    const body = (markup: string) => markup.slice(markup.indexOf(">") + 1);
    expect(v2.slice(0, v2.indexOf(">"))).not.toBe(html.slice(0, html.indexOf(">")));
    expect(body(v2)).toBe(body(html));
    expect(v2).toMatch(/^<main[^>]*><h1/);
    expect(v2).not.toContain("Ingredient values");
  });
});
