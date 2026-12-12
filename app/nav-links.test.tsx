import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const pathname = vi.hoisted(() => ({ current: "/library" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

import { NavLinks } from "./nav-links";

describe("main navigation", () => {
  it("links home, the six sections and the account in order and marks the current one", () => {
    for (const [path, current] of [
      ["/", "Krausenbrew"],
      ["/account", "Account"],
      ["/recipes", "Recipes"],
      ["/recipes/abc", "Recipes"],
      ["/equipment", "Equipment"],
      ["/water", "Water"],
      ["/library", "Library"],
      ["/starters", "Starters"],
      ["/starters/x", "Starters"],
      ["/serving", "Serving"],
    ] as const) {
      pathname.current = path;
      const html = renderToStaticMarkup(<NavLinks />);
      expect([...html.matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map(([, href, label]) => `${label} ${href}`)).toEqual([
        "Krausenbrew /",
        "Recipes /recipes",
        "Equipment /equipment",
        "Water /water",
        "Library /library",
        "Starters /starters",
        "Serving /serving",
        "Account /account",
      ]);
      expect(html.match(/aria-current="page"/g)).toHaveLength(1);
      expect(html).toMatch(new RegExp(`aria-current="page"[^>]*>${current}<`));
    }
  });

  it("wraps its links instead of scrolling at narrow widths", () => {
    const css = readFileSync(new URL("./nav.module.css", import.meta.url), "utf8");
    expect(css.match(/\.list \{([^}]*)\}/)?.[1]).toContain("flex-wrap: wrap;");
  });
});
