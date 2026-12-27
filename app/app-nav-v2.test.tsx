import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ user: null as { id: string } | null, ui: undefined as string | undefined, path: "/starters" }));
vi.mock("next/navigation", () => ({ usePathname: () => state.path, useRouter: () => ({ refresh: () => {} }) }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "ui" && state.ui !== undefined ? { value: state.ui } : undefined) }),
}));
vi.mock("../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }),
}));

import { AppNav } from "./app-nav";

const render = async () => renderToStaticMarkup(await AppNav()).replace(/_([a-zA-Z0-9]+)_[0-9a-f]{6}/g, "$1");

const links = (html: string) => [...html.matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map(([, href, label]) => `${label} ${href}`);

function split(html: string) {
  const [bar, menu] = html.split(">Menu</button>");
  return { bar: links(bar), menu: links(menu), menuHtml: menu };
}

describe("v2 navigation", () => {
  beforeEach(() => {
    state.user = null;
    state.ui = "2";
    state.path = "/starters";
  });

  it("signed in shows Krausenbrew, Recipes and Equipment before Menu and every other destination behind it once", async () => {
    state.user = { id: "u" };
    const html = await render();
    const { bar, menu, menuHtml } = split(html);
    expect(html).toContain('<nav aria-label="Main" class="nav v2">');
    expect(bar).toEqual(["Krausenbrew /", "Recipes /recipes", "Equipment /equipment"]);
    expect(menu).toEqual(["Water /water", "Library /library", "Starters /starters", "Serving /serving", "Account /account"]);
    expect(menuHtml.indexOf("Switch to dark theme")).toBeGreaterThan(menuHtml.indexOf(">Account<"));
    expect(menuHtml.match(/data-menu=""/g)).toHaveLength(7);
  });

  it("signed out shows Krausenbrew, Starters and Ingredients before Menu, with How it works and a plain Sign in behind it", async () => {
    const html = await render();
    const { bar, menu, menuHtml } = split(html);
    expect(html).toContain('<nav aria-label="Site" class="nav v2">');
    expect(bar).toEqual(["Krausenbrew /", "Starters /starters", "Ingredients /ingredients"]);
    expect(menu).toEqual(["How it works /#how", "Sign in /sign-in"]);
    expect(menuHtml).toContain('<a class="link" href="/sign-in">');
    expect(html).not.toContain('class="primary"');
    expect(menuHtml).toContain("Switch to dark theme");
  });

  it.each([
    ["signed in on a bar link", "u", "/recipes/abc", "Recipes"],
    ["signed in on a menu link", "u", "/water", "Water"],
    ["signed out on a bar link", null, "/ingredients/hop/cascade", "Ingredients"],
    ["signed out on a menu link", null, "/sign-in", "Sign in"],
  ])("marks only the current destination %s", async (_label, id, path, current) => {
    state.user = id ? { id } : null;
    state.path = path;
    const html = await render();
    expect(html).toContain('class="nav v2"');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`aria-current="page"[^>]*>${current}<`));
    if (current === "Recipes" || current === "Ingredients") expect(split(html).bar.join()).toContain(current);
  });
});

const THEME = `<button type="button" class="theme"><span class="toDark"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"></path></svg><span class="hidden">Switch to dark theme</span></span><span class="toLight"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"></path></svg><span class="hidden">Switch to light theme</span></span></button>`;

const SITE = `<nav aria-label="Site" class="nav"><ul class="list" data-open="false"><li class="brand"><a class="link" href="/">Krausenbrew</a></li><li><a class="link" aria-current="page" href="/starters">Starters</a></li><li class="toggle"><button type="button" class="menuButton" aria-expanded="false" aria-controls="_R_0_-0 _R_0_-1 _R_0_-2 _R_0_-3">Menu</button></li><li id="_R_0_-0" class="menu" data-menu=""><a class="link" href="/ingredients">Ingredients</a></li><li id="_R_0_-1" class="menu" data-menu=""><a class="link" href="/#how">How it works</a></li><li id="_R_0_-2" class="menu" data-menu=""><a class="primary" href="/sign-in">Sign in</a></li><li id="_R_0_-3" class="menu" data-menu="">${THEME}</li></ul></nav>`;

const MAIN = `<nav aria-label="Main" class="nav"><ul class="list" data-open="false"><li><a class="link home" href="/">Krausenbrew</a></li><li><a class="link" href="/recipes">Recipes</a></li><li class="toggle"><button type="button" class="menuButton" aria-expanded="false" aria-controls="_R_0_-0 _R_0_-1 _R_0_-2 _R_0_-3 _R_0_-4 _R_0_-5 _R_0_-6 _R_0_-7">Menu</button></li><li id="_R_0_-0" class="menu" data-menu=""><a class="link" href="/equipment">Equipment</a></li><li id="_R_0_-1" class="menu" data-menu=""><a class="link" href="/water">Water</a></li><li id="_R_0_-2" class="menu" data-menu=""><a class="link" href="/library">Library</a></li><li id="_R_0_-3" class="menu" data-menu=""><a class="link" aria-current="page" href="/starters">Starters</a></li><li id="_R_0_-4" class="menu" data-menu=""><a class="link" href="/serving">Serving</a></li><li id="_R_0_-5" class="menu account" data-menu=""><a class="link" href="/account">Account</a></li><li id="_R_0_-6" class="menu" data-menu="">${THEME}</li><li id="_R_0_-7" class="menu narrowOnly" data-menu=""></li></ul></nav>`;

describe("v1 navigation", () => {
  beforeEach(() => {
    state.path = "/starters";
  });

  it.each([
    ["signed out with no cookie", null, undefined, SITE],
    ["signed out with ui=1", null, "1", SITE],
    ["signed in with no cookie", { id: "u" }, undefined, MAIN],
    ["signed in with ui=1", { id: "u" }, "1", MAIN],
  ])("has the markup it had before v2 %s", async (_label, user, ui, expected) => {
    state.user = user;
    state.ui = ui;
    expect(await render()).toBe(expected);
  });
});
