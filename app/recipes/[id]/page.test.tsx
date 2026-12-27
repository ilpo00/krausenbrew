import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { newRecipeBody } from "../../../lib/recipe/body";

const jar = vi.hoisted(() => ({ values: {} as Record<string, string> }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name in jar.values ? { value: jar.values[name] } : undefined) }),
}));
vi.mock("next/navigation", () => ({ redirect: () => undefined, useRouter: () => ({}) }));
vi.mock("../../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u" } } }) } }),
}));
vi.mock("../../../lib/recipe/repository", () => ({
  loadRecipe: async () => ({ status: "found", version: 1, body: newRecipeBody("Pale") }),
  listEquipmentOrCreate: async () => [],
  loadConflictRevision: async () => null,
}));
vi.mock("../../../lib/library/repository", () => ({ listOwn: async () => ({ styles: [], ingredients: [] }) }));
vi.mock("../../../lib/water/repository", () => ({ listWaterProfiles: async () => [] }));
vi.mock("../../../lib/batch/repository", () => ({ listBatchesForRecipe: async () => [] }));

import RecipePage from "./page";
import { RecipeEditor } from "./recipe-editor";

describe("RecipePage", () => {
  it.each([
    ["no cookie", {}, "1"],
    ["an invalid cookie", { ui: "v2" }, "1"],
    ["ui=2", { ui: "2" }, "2"],
  ])("passes the ui version to the editor with %s", async (_label, values, ui) => {
    jar.values = values as Record<string, string>;
    const main = (await RecipePage({ params: Promise.resolve({ id: "r" }) })) as ReactElement<{ children: ReactNode }>;
    const editor = main.props.children;
    expect(isValidElement(editor) && editor.type).toBe(RecipeEditor);
    expect((editor as ReactElement<{ ui: string }>).props.ui).toBe(ui);
  });
});
