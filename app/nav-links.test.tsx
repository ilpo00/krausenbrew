import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const pathname = vi.hoisted(() => ({ current: "/library" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

import { NavLinks } from "./nav-links";

describe("main navigation", () => {
  it("links the four pages and marks the current one", () => {
    for (const [path, current] of [
      ["/recipes", "Recipes"],
      ["/recipes/abc", "Recipes"],
      ["/equipment", "Equipment"],
      ["/water", "Water"],
      ["/library", "Library"],
    ] as const) {
      pathname.current = path;
      const html = renderToStaticMarkup(<NavLinks />);
      for (const href of ["/recipes", "/equipment", "/water", "/library"]) expect(html).toContain(`href="${href}"`);
      expect(html.match(/aria-current="page"/g)).toHaveLength(1);
      expect(html).toMatch(new RegExp(`aria-current="page"[^>]*>${current}<`));
    }
  });
});
