import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const pathname = vi.hoisted(() => ({ current: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current }));

import { PublicNav } from "./public-nav";

const links = (html: string) =>
  [...html.matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map(([, href, label]) => `${label} ${href}`);

describe("public navigation", () => {
  it("links the brand, Starters, Ingredients, How it works and Sign in in order", () => {
    pathname.current = "/";
    const html = renderToStaticMarkup(<PublicNav />);
    expect(html).toMatch(/^<nav aria-label="Site"/);
    expect(links(html)).toEqual([
      "Krausenbrew /",
      "Starters /starters",
      "Ingredients /ingredients",
      "How it works /#how",
      "Sign in /sign-in",
    ]);
    expect(html).not.toContain("aria-current");
  });

  it.each([
    ["/starters", "Starters"],
    ["/ingredients", "Ingredients"],
    ["/sign-in", "Sign in"],
  ])("marks %s as the current page", (path, current) => {
    pathname.current = path;
    const html = renderToStaticMarkup(<PublicNav />);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`aria-current="page"[^>]*>${current}<`));
  });
});
