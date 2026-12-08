import { starters } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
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

  it("shows no numbers", () => {
    expect(html).not.toContain("number-");
    const text = starters
      .reduce((rest, starter) => rest.replace(escape(starter.blurb), ""), html)
      .replace(/<[^>]*>/g, " ");
    expect(text).not.toMatch(/\d/);
  });
});
