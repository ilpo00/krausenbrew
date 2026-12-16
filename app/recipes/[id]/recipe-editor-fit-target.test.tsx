import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fermentables, hops, yeasts } from "@krausenbrew/catalog";
import { PRESET } from "../../../lib/equipment/preset";
import { newRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import { addLine, newLine, type Line } from "../../../lib/recipe/edit";
import type { LockState } from "../../../lib/outbox/doc-lock";
import { EditHistory } from "./edit-history";
import { hooksOver, mount, unmount } from "./hooks-harness";
import { fitToTarget } from "../../../lib/recipe/fit-target";
import { RecipeEditor } from "./recipe-editor";
import { RecipeView } from "./recipe-view";

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, replace: () => undefined }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const lock = vi.hoisted(() => ({ listeners: [] as Array<(state: string) => void> }));
const outbox = vi.hoisted(() => ({
  commit: vi.fn<(table: string, id: string, body: unknown) => Promise<undefined>>(async () => undefined),
  body: null as unknown,
  conflict: null as { body: unknown; version: number } | null,
}));

vi.mock("../../../lib/outbox/doc-lock", async (original) => ({
  ...(await original<typeof import("../../../lib/outbox/doc-lock")>()),
  createDocLock: () => ({
    state: () => "acquiring",
    subscribe: (listener: (state: string) => void) => {
      lock.listeners.push(listener);
      return () => undefined;
    },
    onOtherHeld: () => () => undefined,
    onRefused: () => () => undefined,
    requestHandover: () => undefined,
    release: () => undefined,
  }),
}));
vi.mock("../../../lib/outbox/browser", () => ({
  getOutbox: () => ({
    subscribe: () => () => undefined,
    status: () => ({ status: "synced", reason: null, localStoreFailed: false }),
    conflict: () => outbox.conflict,
    commit: outbox.commit,
    keep: async () => true,
    dismissConflict: () => undefined,
    endSession: () => undefined,
    release: async () => true,
  }),
}));
vi.mock("./open-recipe", () => ({ openRecipe: async () => ({ status: "ready", body: outbox.body }) }));
vi.mock("../../../lib/outbox/persist", () => ({ requestPersistentStorage: () => undefined }));

const props = {
  userId: "u",
  recipeId: "r",
  server: { version: 1, body: newRecipeBody("Server name") },
  styleOptions: [],
  equipment: [{ id: "e1", name: "Brew Monk", body: PRESET }],
  waterProfiles: [],
  ingredients: [],
  batches: [],
  conflict: null,
};

let focused: string[] = [];

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54421");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  focused = [];
  vi.stubGlobal("document", {
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    visibilityState: "visible",
    getElementById: (id: string) => ({ focus: () => focused.push(id) }),
  });
  vi.stubGlobal("window", { addEventListener: () => undefined, removeEventListener: () => undefined });
  lock.listeners = [];
  outbox.commit.mockReset();
  outbox.commit.mockImplementation(async () => undefined);
  outbox.body = newRecipeBody("Pale");
  outbox.conflict = null;
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function find(node: unknown, type: unknown): { props: Record<string, unknown> } | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, type);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof node !== "object" || node === null || !("type" in node) || !("props" in node)) return null;
  if (node.type === type) return node as { props: Record<string, unknown> };
  return find((node.props as { children?: unknown }).children, type);
}

function recipe(): RecipeBody {
  const malt = newLine({ type: "fermentable", ...fermentables[0] }, "f1", 60);
  const hop = newLine({ type: "hop", ...hops[0] }, "h1", 60);
  const yeast = newLine({ type: "yeast", ...yeasts[0] }, "y1", 60);
  let next: RecipeBody = { ...newRecipeBody("Pale"), equipmentProfileId: "e1" };
  next = addLine(next, "fermentables", { ...malt, massKg: 5 } as Line);
  next = addLine(next, "hops", { ...hop, massG: 30, use: "boil", timeMin: 60 } as Line);
  return addLine(next, "yeasts", yeast);
}

type Actions = ComponentProps<typeof RecipeView>["actions"];

async function openEditor() {
  outbox.body = recipe();
  const view = mount(RecipeEditor, props);
  view.render();
  view.flushEffects();
  lock.listeners.forEach((listener) => listener("held" satisfies LockState));
  view.render();
  view.flushEffects();
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  const tree = () => {
    const rendered = view.render();
    view.flushEffects({ always: true });
    return rendered;
  };
  const shown = () => find(tree(), RecipeView)!.props as ComponentProps<typeof RecipeView>;
  const actions = () => shown().actions as Actions;
  const history = () => find(tree(), EditHistory)!.props as ComponentProps<typeof EditHistory>;
  return { actions, shown, history, tree };
}



describe("fit to target in the editor", () => {
  it("applies every affected line as one edit, focuses the button, and one undo restores them", async () => {
    const editor = await openEditor();
    editor.actions().openFitTarget();
    expect(editor.shown().targeting).toBe(true);
    const outcome = fitToTarget(recipe(), PRESET, "og", "1.060");
    if (outcome.status !== "ok") throw new Error("expected ok");
    expect(outcome.lines).toHaveLength(1);
    const hopsOutcome = fitToTarget(recipe(), PRESET, "ibu", "45");
    if (hopsOutcome.status !== "ok") throw new Error("expected ok");

    const both = (body: RecipeBody) => hopsOutcome.update(outcome.update(body));
    focused = [];
    outbox.commit.mockClear();
    editor.actions().applyFitTarget(both);
    expect(outbox.commit).toHaveBeenCalledTimes(1);
    const saved = outbox.commit.mock.calls[0][2] as RecipeBody;
    expect(saved.fermentables[0].massKg).not.toBe(5);
    expect(saved.hops[0].massG).not.toBe(30);
    expect(editor.history().entries).toHaveLength(1);
    expect(editor.shown().targeting).toBe(false);
    expect(focused).toEqual(["fit-target-button"]);

    outbox.commit.mockClear();
    editor.history().onUndo();
    const restored = outbox.commit.mock.calls[0][2] as RecipeBody;
    expect(restored.fermentables[0].massKg).toBe(5);
    expect(restored.hops[0].massG).toBe(30);
  });

  it("returns focus to the button on Cancel and closes the panel", async () => {
    const editor = await openEditor();
    editor.actions().openFitTarget();
    focused = [];
    editor.actions().closeFitTarget();
    expect(editor.shown().targeting).toBe(false);
    expect(focused).toEqual(["fit-target-button"]);
  });

  it("closes the panel when the add, substitute or pack-fit panel opens, and they close when it opens", async () => {
    const editor = await openEditor();
    const opens: Array<[string, () => void, () => unknown]> = [
      ["add", () => editor.actions().openAdd("hops"), () => editor.shown().adding],
      ["substitute", () => editor.actions().openSubstitute("hops", "h1"), () => editor.shown().substituting],
      ["pack fit", () => editor.actions().openPackFit("h1"), () => editor.shown().fitting],
    ];
    for (const [, open, state] of opens) {
      editor.actions().openFitTarget();
      expect(editor.shown().targeting).toBe(true);
      open();
      expect(editor.shown().targeting).toBe(false);
      expect(state()).toBeTruthy();
      editor.actions().openFitTarget();
      expect(editor.shown().targeting).toBe(true);
      expect(state()).toBeFalsy();
    }
  });

  it("closes the panel on undo and on remove", async () => {
    const editor = await openEditor();
    editor.actions().remove("hops", "h1");
    editor.actions().openFitTarget();
    editor.history().onUndo();
    expect(editor.shown().targeting).toBe(false);
    editor.actions().openFitTarget();
    editor.actions().remove("hops", "h1");
    expect(editor.shown().targeting).toBe(false);
  });
});
