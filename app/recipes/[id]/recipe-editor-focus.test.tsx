import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hops } from "@krausenbrew/catalog";
import { PRESET } from "../../../lib/equipment/preset";
import { newRecipeBody } from "../../../lib/recipe/body";
import type { LockState } from "../../../lib/outbox/doc-lock";
import { hooksOver, mount, unmount } from "./hooks-harness";
import { BATCH_INPUT_ID } from "./batch-scale";
import { fitTargetButtonId } from "./fit-target-panel";
import { RecipeEditor } from "./recipe-editor";
import { addButtonId, firstFieldId, RecipeView } from "./recipe-view";

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, replace: () => undefined }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const lock = vi.hoisted(() => ({ listeners: [] as Array<(state: string) => void> }));
const outbox = vi.hoisted(() => ({ body: null as unknown }));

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
    conflict: () => null,
    commit: async () => undefined,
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

const NEW_LINE = "00000000-0000-4000-8000-000000000001";

let focused: string[] = [];
let present = true;
let painted = "old";
let listeners: Array<{ type: string; run: () => void; capture: unknown }> = [];

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54421");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  focused = [];
  present = true;
  painted = "old";
  listeners = [];
  vi.stubGlobal("document", {
    addEventListener: (type: string, run: () => void, capture: unknown) => listeners.push({ type, run, capture }),
    removeEventListener: () => undefined,
    visibilityState: "visible",
    getElementById: (id: string) => (present ? { focus: () => focused.push(`${id} ${painted}`) } : null),
  });
  vi.stubGlobal("window", { addEventListener: () => undefined, removeEventListener: () => undefined });
  lock.listeners = [];
  outbox.body = { ...newRecipeBody("Pale"), equipmentProfileId: "e1" };
});

afterEach(() => {
  unmount();
  vi.restoreAllMocks();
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

async function openEditor() {
  const view = mount(RecipeEditor, props);
  view.render();
  view.flushEffects();
  lock.listeners.forEach((listener) => listener("held" satisfies LockState));
  view.render();
  view.flushEffects();
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  const commit = () => {
    const rendered = view.render();
    view.flushEffects({ always: true });
    return rendered;
  };
  const actions = find(commit(), RecipeView)!.props.actions as ComponentProps<typeof RecipeView>["actions"];
  focused = [];
  vi.spyOn(crypto, "randomUUID").mockReturnValue(NEW_LINE);
  const pick = () => actions.pick("hops", { type: "hop", ...hops[0] });
  const requestBeforePendingEffect = (request: () => void) => {
    view.render();
    request();
    view.flushEffects({ always: true });
  };
  const input = (type: "keydown" | "pointerdown") => listeners.filter((item) => item.type === type).forEach((item) => item.run());
  return { actions, commit, pick, requestBeforePendingEffect, input };
}

const field = firstFieldId("hops", NEW_LINE);

describe("editor focus requests", () => {
  it("keeps the picked line's field when an earlier render's effect runs before the field exists", async () => {
    const editor = await openEditor();
    present = false;
    editor.requestBeforePendingEffect(editor.pick);
    present = true;
    editor.commit();
    editor.commit();
    expect(focused).toEqual([`${field} old`]);
  });

  it("focuses the later render's element, not the one about to be replaced", async () => {
    const editor = await openEditor();
    for (const [request, id] of [
      [() => editor.actions.scaled(), BATCH_INPUT_ID],
      [() => editor.actions.closeFitTarget(), fitTargetButtonId],
    ] as const) {
      focused = [];
      painted = "old";
      editor.requestBeforePendingEffect(request);
      painted = "new";
      editor.commit();
      expect(focused).toEqual([`${id} new`]);
    }
  });

  it("retries after later renders while the target is missing", async () => {
    const editor = await openEditor();
    present = false;
    editor.pick();
    editor.commit();
    editor.commit();
    present = true;
    editor.commit();
    expect(focused).toEqual([`${field} old`]);
  });

  it.each(["keydown", "pointerdown"] as const)("drops a pending request on the next %s", async (type) => {
    const editor = await openEditor();
    expect(listeners.filter((item) => item.type === type).map((item) => item.capture)).toEqual([true]);
    present = false;
    editor.pick();
    editor.commit();
    editor.input(type);
    present = true;
    editor.commit();
    expect(focused).toEqual([]);
  });

  it("replaces a pending request with a newer one", async () => {
    const editor = await openEditor();
    present = false;
    editor.pick();
    editor.commit();
    editor.actions.closeAdd("yeasts");
    editor.commit();
    present = true;
    editor.commit();
    editor.commit();
    expect(focused).toEqual([`${addButtonId("yeasts")} old`]);
  });
});
