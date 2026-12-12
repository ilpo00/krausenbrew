import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) } }),
}));
vi.mock("../../lib/library/repository", () => ({ listOwn: async () => ({ ingredients: [], styles: [] }) }));
vi.mock("../../lib/recipe/repository", () => ({ listRecipes: async () => [] }));

import RecipesPage from "./page";

describe("/recipes", () => {
  it("links to the recipe creator from the header actions", async () => {
    const html = renderToStaticMarkup(await RecipesPage());
    expect(html).toMatch(/<a [^>]*href="\/recipes\/create"[^>]*>Create with a prompt<\/a>/);
  });

  it("has no Sign out button", async () => {
    const html = renderToStaticMarkup(await RecipesPage());
    expect(html).not.toContain("Sign out");
    expect(html).toContain("Create with a prompt");
  });
});
