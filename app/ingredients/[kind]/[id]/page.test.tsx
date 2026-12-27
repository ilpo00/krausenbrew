import { catalog, starters, type CatalogItem } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { lovibondToEbc, oneDecimal, round } from "../../../../lib/library/colour";
import { withUnit } from "../../../library/messages";

const auth = vi.hoisted(() => ({ client: true, user: null as { id: string } | null }));
const cookie = vi.hoisted(() => ({ ui: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (cookie.ui === undefined ? undefined : { value: cookie.ui }) }),
}));
const NOTE =
  /Ingredient values are typical, not yet checked against a cited source\. <a href="https:\/\/github\.com\/ilpo00\/krausenbrew\/blob\/main\/docs\/phase-2\/ingredient-data-sources\.md#8-bundled-datasets">Where these values come from<\/a>/g;
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({ replace: () => {} }),
}));
vi.mock("../../../../lib/supabase/server", () => ({
  createClient: async () => (auth.client ? { auth: { getUser: async () => ({ data: { user: auth.user } }) } } : null),
}));

import IngredientPage from "./page";

const NBSP = "\u00a0";
const SOURCES = "https://github.com/ilpo00/krausenbrew/blob/main/docs/phase-2/ingredient-data-sources.md#8-bundled-datasets";
const cases = catalog.map((item) => [`${item.type}/${item.id}`, item] as const);
const escape = (text: string) => renderToStaticMarkup(<>{text}</>);
const percent = (value: number) => `${round(value * 100, 1)}${NBSP}%`;

async function render(kind: string, id: string, search: { start?: string } = {}) {
  return renderToStaticMarkup(await IngredientPage({ params: Promise.resolve({ kind, id }), searchParams: Promise.resolve(search) }));
}

function expected(item: CatalogItem): Record<string, string> {
  if (item.type === "hop") {
    return {
      purpose: item.purpose,
      alphaAcidPercent: `${item.alphaAcidPercent}${NBSP}% (range ${item.alphaMinPercent}${NBSP}%–${item.alphaMaxPercent}${NBSP}%)`,
    };
  }
  if (item.type === "fermentable") {
    return {
      category: item.category,
      potentialPpg: String(item.potentialPpg),
      colourLovibond: `${withUnit(oneDecimal(lovibondToEbc(item.colourLovibond)), "EBC")} (${item.colourLovibond}${NBSP}°L)`,
      fermentable: item.fermentable ? "Yes" : "No",
    };
  }
  return {
    kind: item.kind,
    form: item.form,
    attenuation: percent(item.attenuation),
    attenuationMin: percent(item.attenuationMin),
    attenuationMax: percent(item.attenuationMax),
  };
}

function usedBy(item: CatalogItem): string[] {
  return starters
    .filter((starter) =>
      item.type === "hop"
        ? starter.hops.some((line) => line.id === item.id)
        : item.type === "fermentable"
          ? starter.fermentables.some((line) => line.id === item.id)
          : starter.yeast === item.id,
    )
    .map((starter) => `/starters/${starter.slug}`);
}

beforeEach(() => {
  auth.client = true;
  auth.user = null;
  cookie.ui = undefined;
});

describe("/ingredients/<kind>/<id>", () => {
  it.each(cases)("%s: shows the name as the only h1 and the description", async (_, item) => {
    const html = await render(item.type, item.id);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`<h1[^>]*>${escape(item.name).replace(/[()]/g, "\\$&")}</h1>`));
    expect(html).toContain(`>${escape(item.description)}<`);
    expect(html).toMatch(/<a href="\/ingredients">Ingredients<\/a> · (Hop|Fermentable|Yeast)</);
  });

  it.each(cases)("%s: shows exactly its kind's catalogue values through the display rule", async (_, item) => {
    const html = await render(item.type, item.id);
    const cells = Object.fromEntries([...html.matchAll(/<dd data-testid="value-([^"]+)">([^<]*)<\/dd>/g)].map((match) => [match[1], match[2]]));
    expect(cells).toEqual(Object.fromEntries(Object.entries(expected(item)).map(([key, value]) => [key, escape(value)])));
    expect(html.match(/data-testid="/g)).toHaveLength(Object.keys(cells).length);
    const rest = [item.name, item.description, ...starters.map((starter) => starter.name)]
      .reduce((text, part) => text.split(escape(part)).join(""), html.replace(/<dd data-testid="value-[^"]+">[^<]*<\/dd>/g, ""))
      .replace(/<[^>]*>/g, " ");
    expect(rest).not.toMatch(/\d/);
  });

  it.each(cases)("%s: says the values are typical and links to where they come from", async (_, item) => {
    const html = await render(item.type, item.id);
    expect(html).toContain("Typical values, not yet checked against a cited source.");
    expect(html).toContain(`<a href="${SOURCES}">Where these values come from</a>`);
  });

  it.each(cases)("%s: links exactly the starters that use it", async (_, item) => {
    const html = await render(item.type, item.id);
    const links = [...html.matchAll(/href="(\/starters\/[^"]+)"/g)].map((match) => match[1]);
    const want = usedBy(item);
    expect(links).toEqual(want);
    if (want.length === 0) expect(html).toContain("No starter uses this yet.");
    else expect(html).not.toContain("No starter uses this yet.");
  });

  it("covers ingredients some starter uses and ingredients none uses", () => {
    expect(catalog.some((item) => usedBy(item).length > 0)).toBe(true);
    expect(catalog.some((item) => usedBy(item).length === 0)).toBe(true);
  });

  it.each([
    ["an unknown id", "hop", "no-such-hop"],
    ["an unknown kind", "spice", "cascade"],
    ["a real id under the wrong kind", "yeast", "cascade"],
  ])("calls notFound for %s", async (_, kind, id) => {
    await expect(render(kind, id)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("links a signed-out visitor to sign in with next set to the page, and shows no start button", async () => {
    const html = await render("hop", "cascade");
    expect(html).toMatch(/<a [^>]*href="\/sign-in\?next=%2Fingredients%2Fhop%2Fcascade%3Fstart%3D1"[^>]*>Sign in to start a recipe<\/a>/);
    expect(html).not.toContain("Start a recipe with this");
  });

  it("links to sign in when Supabase is not configured", async () => {
    auth.client = false;
    const html = await render("yeast", "clean-american-ale-dry");
    expect(html).toMatch(/<a [^>]*href="\/sign-in\?next=%2Fingredients%2Fyeast%2Fclean-american-ale-dry%3Fstart%3D1"[^>]*>Sign in to start a recipe<\/a>/);
    expect(html).not.toContain("Start a recipe with this");
  });

  it("shows a signed-in brewer the Start a recipe with this button and no sign-in link", async () => {
    auth.user = { id: "u1" };
    const html = await render("fermentable", "pilsner-malt");
    expect(html).toMatch(/<button type="button"[^>]*>Start a recipe with this<\/button>/);
    expect(html).not.toContain("/sign-in");
    expect(html).not.toContain("Sign in to start a recipe");
  });

  it("shows a hop's alpha acid as one row with its range and no old labels", async () => {
    const html = await render("hop", "cascade");
    const hop = catalog.find((item) => item.id === "cascade" && item.type === "hop");
    if (hop?.type !== "hop") throw new Error("no hop");
    expect(html).toContain(`<dt>Alpha acid</dt><dd data-testid="value-alphaAcidPercent">${hop.alphaAcidPercent}${NBSP}% (range ${hop.alphaMinPercent}${NBSP}%–${hop.alphaMaxPercent}${NBSP}%)</dd>`);
    expect(html).not.toContain("Alpha acid low");
    expect(html).not.toContain("Alpha acid high");
    expect(html).not.toContain("Alpha acid (%)");
  });

  it("shows only the alpha value when the hop has no range", async () => {
    const hop = catalog.find((item) => item.id === "cascade" && item.type === "hop");
    if (hop?.type !== "hop") throw new Error("no hop");
    const saved = { min: hop.alphaMinPercent, max: hop.alphaMaxPercent };
    hop.alphaMinPercent = hop.alphaAcidPercent;
    hop.alphaMaxPercent = hop.alphaAcidPercent;
    try {
      const html = await render("hop", "cascade");
      expect(html).toContain(`<dt>Alpha acid</dt><dd data-testid="value-alphaAcidPercent">${hop.alphaAcidPercent}${NBSP}%</dd>`);
      expect(html).not.toContain("range");
    } finally {
      hop.alphaMinPercent = saved.min;
      hop.alphaMaxPercent = saved.max;
    }
  });
});

describe("/ingredients/<kind>/<id> heading and data note", () => {
  const word = { hop: "Hop", fermentable: "Fermentable", yeast: "Yeast" };

  it.each(cases)("%s: keeps the v1 eyebrow line and note without the ui cookie", async (_label, item) => {
    cookie.ui = undefined;
    const html = await render(item.type, item.id);
    expect(html).toMatch(new RegExp(`^<main[^>]*><p[^>]*><a [^>]*href="/ingredients">Ingredients</a> · ${word[item.type]}</p><h1`));
    expect(html).toContain("Typical values, not yet checked against a cited source.");
    expect(html.match(NOTE)).toBeNull();
  });

  it.each(cases)("%s: in v2 starts with the h1, then the back link and kind, and has the data note once", async (_label, item) => {
    cookie.ui = "2";
    const html = await render(item.type, item.id);
    cookie.ui = undefined;
    expect(html).toMatch(
      new RegExp(`^<main[^>]*><h1[^>]*>[^<]+</h1><p[^>]*><a [^>]*href="/ingredients">Ingredients</a><span>${word[item.type]}</span></p>`),
    );
    expect(html).not.toContain(" · ");
    expect(html.match(NOTE)).toHaveLength(1);
    expect(html).not.toContain("Typical values, not yet checked");
  });
});
