import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const pathname = vi.hoisted(() => ({ current: "/library" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

import { NavLinks } from "./nav-links";

describe("main navigation", () => {
  it("links the five pages in order and marks the current one", () => {
    for (const [path, current] of [
      ["/recipes", "Recipes"],
      ["/recipes/abc", "Recipes"],
      ["/equipment", "Equipment"],
      ["/water", "Water"],
      ["/library", "Library"],
      ["/starters", "Starters"],
      ["/starters/x", "Starters"],
    ] as const) {
      pathname.current = path;
      const html = renderToStaticMarkup(<NavLinks />);
      expect([...html.matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map(([, href, label]) => `${label} ${href}`)).toEqual([
        "Recipes /recipes",
        "Equipment /equipment",
        "Water /water",
        "Library /library",
        "Starters /starters",
      ]);
      expect(html.match(/aria-current="page"/g)).toHaveLength(1);
      expect(html).toMatch(new RegExp(`aria-current="page"[^>]*>${current}<`));
    }
  });
});
