import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ ui: undefined as string | undefined, editorProps: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "ui" && state.ui !== undefined ? { value: state.ui } : undefined) }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("../../../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }),
}));
vi.mock("../../../../lib/batch/repository", () => ({ loadBatch: async () => ({ status: "missing" }) }));
vi.mock("./brew-day-editor", () => ({
  BrewDayEditor: (props: unknown) => {
    state.editorProps(props);
    return null;
  },
}));

import { generateSteps } from "../../../../lib/batch/brew-day";
import { EQUIPMENT, WATER, recipe } from "../../../../lib/batch/fixture";
import { buildBatchBody } from "../../../../lib/batch/snapshot";
import { Checklist } from "./checklist";
import BrewDayPage from "./page";

describe("brew-day page", () => {
  beforeEach(() => state.editorProps.mockClear());

  it.each([
    ["2", "2"],
    [undefined, "1"],
    ["3", "1"],
  ])("with the ui cookie %s passes version %s to the editor", async (cookie, version) => {
    state.ui = cookie;
    renderToStaticMarkup(await BrewDayPage({ params: Promise.resolve({ id: "b1" }) }));
    expect(state.editorProps).toHaveBeenCalledExactlyOnceWith({ ui: version, userId: "u1", batchId: "b1", server: null });
  });

  it("puts no level on the v1 page or its checklist", async () => {
    state.ui = "1";
    const body = buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER })!;
    const ticked = generateSteps(body.recipe_snapshot.recipe, body.calc_snapshot).map((step) => step.id);
    const page = renderToStaticMarkup(await BrewDayPage({ params: Promise.resolve({ id: "b1" }) }));
    const checklist = renderToStaticMarkup(<Checklist body={{ ...body, ticked }} batchId="b1" onToggle={() => undefined} onGrainTemperature={() => undefined} onChangeBody={() => undefined} />);
    expect(checklist).toContain('type="checkbox"');
    expect(page + checklist).not.toContain("--level");
  });
});
