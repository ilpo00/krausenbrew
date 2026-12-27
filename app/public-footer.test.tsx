import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import navStyles from "./nav.module.css";
import { PublicFooter } from "./public-footer";
import v2Styles from "./public-footer.module.css";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

describe("public footer", () => {
  it("links How it's built, Ingredient data and sources and Sign in in order", () => {
    const html = renderToStaticMarkup(<PublicFooter ui="1" />);
    expect(html).toMatch(/^<footer[^>]*><nav aria-label="Footer">/);
    expect([...html.matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map(([, href, label]) => `${label} ${href}`)).toEqual([
      "How it&#x27;s built https://github.com/ilpo00/krausenbrew",
      "Ingredient data and sources https://github.com/ilpo00/krausenbrew/blob/main/docs/phase-2/ingredient-data-sources.md",
      "Sign in /sign-in",
    ]);
  });

  it("puts the New look checkbox after the Footer nav", () => {
    const html = renderToStaticMarkup(<PublicFooter ui="1" />);
    expect(html).toMatch(/<\/nav><div[^>]*><label[^>]*><input type="checkbox"[^>]*\/>New look<\/label><\/div><\/footer>$/);
  });

  it("keeps the links, their hrefs and then New look in order with the new look", () => {
    const html = renderToStaticMarkup(<PublicFooter ui="2" />);
    const links = (markup: string) => [...markup.matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map(([, href, label]) => `${label} ${href}`);
    expect(links(html)).toEqual(links(renderToStaticMarkup(<PublicFooter ui="1" />)));
    expect(html.indexOf("New look")).toBeGreaterThan(html.indexOf(">Sign in</a>"));
  });

  it("puts the v2 classes on the footer and its links, from a stylesheet with v2 tokens only", () => {
    const html = renderToStaticMarkup(<PublicFooter ui="2" />);
    expect(v2Styles.footer).toBeTruthy();
    expect(v2Styles.footer).not.toBe(navStyles.footer);
    expect(html.startsWith(`<footer class="${v2Styles.footer}">`)).toBe(true);
    expect([...html.matchAll(/<a [^>]*>/g)].map(([a]) => a.match(/class="([^"]*)"/)?.[1])).toEqual(Array(3).fill(v2Styles.link));

    const css = readFileSync("app/public-footer.module.css", "utf8");
    const tokens = [...css.matchAll(/var\((--[\w-]+)/g)].map(([, token]) => token);
    expect(tokens).toContain("--v2-foam");
    expect(tokens).toContain("--v2-on-foam");
    expect(tokens.filter((token) => !token.startsWith("--v2-"))).toEqual([]);
  });
});
