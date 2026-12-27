import { ebcToSrm } from "@krausenbrew/brew-calc";
import { starters } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PRESET } from "../../lib/equipment/preset";
import { computeNumbers } from "../../lib/recipe/calc";
import { starterToBody } from "../../lib/recipe/starter";
import { beerColour, beerTone } from "../../lib/recipe/workbench";
import { numberRows } from "../recipes/[id]/number-rows";
import StartersPage from "./page";

const cookie = vi.hoisted(() => ({ ui: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (cookie.ui === undefined ? undefined : { value: cookie.ui }) }),
}));
const NOTE =
  /Ingredient values are typical, not yet checked against a cited source\. <a href="https:\/\/github\.com\/ilpo00\/krausenbrew\/blob\/main\/docs\/phase-2\/ingredient-data-sources\.md#8-bundled-datasets">Where these values come from<\/a>/g;

const escape = (text: string) => renderToStaticMarkup(<>{text}</>);

const render = async (ui?: string) => {
  cookie.ui = ui;
  return renderToStaticMarkup(await StartersPage());
};

describe("/starters", async () => {
  const html = await render();
  const v2 = await render("2");

  it("renders one h1 and every starter in catalogue order with its name linked, style words and blurb", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(starters).toHaveLength(6);
    const links = [...html.matchAll(/<a [^>]*href="(\/starters\/[^"]+)"[^>]*>([^<]+)<\/a>/g)].map((match) => [match[1], match[2]]);
    expect(links).toEqual(starters.map((starter) => [`/starters/${starter.slug}`, escape(starter.name)]));
    for (const starter of starters) {
      expect(html).toContain(`>${escape(starter.style)}<`);
      expect(html).toContain(`>${escape(starter.blurb)}<`);
    }
  });

  it("shows each starter's OG, IBU and ABV as the starter page computes them", () => {
    const cards = html.split("<li ").slice(1);
    expect(cards).toHaveLength(starters.length);
    starters.forEach((starter, index) => {
      const rows = numberRows(computeNumbers(starterToBody(starter), PRESET));
      for (const id of ["og", "ibu", "abv"]) {
        const value = rows.find((row) => row.id === id)!.value;
        expect(value).not.toBeNull();
        expect(cards[index]).toContain(`data-testid="card-${id}">${value}<`);
      }
    });
  });

  it("keeps the style above the name and shows no data note without the ui cookie", () => {
    for (const starter of starters) {
      expect(html.indexOf(`>${escape(starter.style)}<`)).toBeLessThan(html.indexOf(`>${escape(starter.name)}<`));
    }
    expect(html).not.toContain("data-beer");
    expect(html).not.toContain("Ingredient values");
  });

  it("starts each v2 card with its name, on the beer colour, with the v1 numbers and link", () => {
    expect(v2).toMatch(/^<main[^>]*><h1[^>]*>Starter recipes<\/h1>/);
    const cards = v2.split("<li ").slice(1);
    const v1Cards = html.split("<li ").slice(1);
    expect(cards).toHaveLength(starters.length);
    starters.forEach((starter, index) => {
      const srm = ebcToSrm(computeNumbers(starterToBody(starter), PRESET)!.ebc);
      expect(cards[index]).toMatch(/^[^>]*><h2[^>]*><a /);
      expect(cards[index]).toContain(`data-beer="${beerTone(srm)}"`);
      expect(cards[index]).toContain(`--v2-beer:${beerColour(srm)}`);
      expect(cards[index]).toContain(`href="/starters/${starter.slug}"`);
      expect(cards[index].indexOf(`>${escape(starter.style)}<`)).toBeGreaterThan(cards[index].indexOf("</h2>"));
      expect(cards[index]).toContain(`>${escape(starter.blurb)}<`);
      const numbers = (card: string) => card.match(/<dl[^>]*>.*<\/dl>/)![0];
      expect(numbers(cards[index])).toBe(numbers(v1Cards[index]));
    });
  });

  it("has the data note once in v2, with its link to the sources doc", () => {
    expect(v2.match(NOTE)).toHaveLength(1);
  });

  it("keeps the blurbs free of numbers", () => {
    for (const starter of starters) expect(starter.blurb).not.toMatch(/\d/);
  });
});
