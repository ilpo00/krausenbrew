import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PublicFooter } from "./public-footer";

describe("public footer", () => {
  it("links How it's built, Ingredient data and sources and Sign in in order", () => {
    const html = renderToStaticMarkup(<PublicFooter />);
    expect(html).toMatch(/^<footer[^>]*><nav aria-label="Footer">/);
    expect([...html.matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map(([, href, label]) => `${label} ${href}`)).toEqual([
      "How it&#x27;s built https://github.com/ilpo00/krausenbrew",
      "Ingredient data and sources https://github.com/ilpo00/krausenbrew/blob/main/docs/phase-2/ingredient-data-sources.md",
      "Sign in /sign-in",
    ]);
  });
});
