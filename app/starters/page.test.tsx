import { starters } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PRESET } from "../../lib/equipment/preset";
import { computeNumbers } from "../../lib/recipe/calc";
import { starterToBody } from "../../lib/recipe/starter";
import { numberRows } from "../recipes/[id]/number-rows";
import StartersPage from "./page";

const escape = (text: string) => renderToStaticMarkup(<>{text}</>);

describe("/starters", () => {
  const html = renderToStaticMarkup(<StartersPage />);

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

  it("keeps the blurbs free of numbers", () => {
    for (const starter of starters) expect(starter.blurb).not.toMatch(/\d/);
  });
});
