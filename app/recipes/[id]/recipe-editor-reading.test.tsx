import { hooksOver, mount, unmount, withRealHooks } from "./hooks-harness";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import type { LockState } from "../../../lib/outbox/doc-lock";
import type { DocStatus } from "../../../lib/outbox/types";
import { newRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import type { UiVersion } from "../../../lib/ui-version";
import { BatchSection } from "./batch-section";
import { LOCK_NOTICE_ID } from "./lock-notice";
import { TEXT } from "./messages";
import { RecipeEditor } from "./recipe-editor";
import { EDIT_BUTTON_ID, RecipeReading } from "./recipe-reading";
import { RecipeView } from "./recipe-view";

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, replace: () => undefined }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const lock = vi.hoisted(() => ({ listeners: [] as Array<(state: string) => void> }));
const outbox = vi.hoisted(() => ({
  commit: vi.fn<(table: string, id: string, body: unknown) => Promise<void>>(),
  body: null as unknown,
  status: { status: "synced", reason: null, localStoreFailed: false } as unknown,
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
    status: () => outbox.status as DocStatus,
    conflict: () => outbox.conflict,
    commit: outbox.commit,
    endSession: () => undefined,
    release: async () => true,
  }),
}));
vi.mock("./open-recipe", () => ({ openRecipe: async () => ({ status: "ready", body: outbox.body }) }));
vi.mock("../../../lib/outbox/persist", () => ({ requestPersistentStorage: () => undefined }));

const recipe = (name: string, massKg: number): RecipeBody => ({
  ...newRecipeBody(name),
  equipmentProfileId: "e1",
  fermentables: [{ id: "f1", name: "Pale malt", massKg, potentialPpg: 37, colourLovibond: 3, use: "mash", fermentable: true }],
  yeasts: [{ id: "y1", name: "House ale", attenuation: 0.77 }],
});

const props = (ui?: UiVersion) => ({
  ui,
  userId: "u",
  recipeId: "r",
  server: { version: 1, body: recipe("Server name", 4) },
  styleOptions: [],
  equipment: [{ id: "e1", name: "Brew Monk 30 L", body: PRESET }],
  waterProfiles: [],
  ingredients: [],
  batches: [],
  conflict: null,
});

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
  outbox.commit.mockResolvedValue(undefined);
  outbox.body = recipe("Outbox name", 5.5);
  outbox.status = { status: "synced", reason: null, localStoreFailed: false };
  outbox.conflict = null;
});

afterEach(() => {
  unmount();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const settle = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

type Element = { type: unknown; props: Record<string, unknown> & { children?: unknown } };

function find(node: unknown, match: (element: Element) => boolean): Element | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, match);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof node !== "object" || node === null || !("props" in node)) return null;
  const element = node as Element;
  return match(element) ? element : find(element.props.children, match);
}

async function openEditor(ui?: UiVersion, state: LockState = "held") {
  const view = mount(RecipeEditor, props(ui));
  view.render();
  view.flushEffects();
  lock.listeners.forEach((listener) => listener(state));
  view.render();
  view.flushEffects();
  await settle();
  const tree = () => {
    const rendered = view.render();
    view.flushEffects({ always: true });
    return rendered;
  };
  const html = () => {
    const rendered = tree();
    return withRealHooks(() => renderToStaticMarkup(rendered));
  };
  const part = <P,>(type: (props: P) => unknown) => find(tree(), (element) => element.type === type)?.props as P;
  const heading = () => {
    const focus = vi.fn();
    (part(RecipeReading).headingRef as { current: unknown }).current = { focus };
    return focus;
  };
  const press = (text: string) => (find(tree(), (element) => element.type === "button" && element.props.children === text)!.props.onClick as () => void)();
  return { tree, html, part, heading, press };
}

const FORM = /<(form|fieldset|input|select|textarea)\b/;
const statusRegions = (html: string) => html.match(/role="status"/g)?.length ?? 0;

describe("choosing the view", () => {
  it.each([undefined, "1"] as const)("shows v1's form view with ui %s", async (ui) => {
    const first = renderToStaticMarkup(<RecipeEditor {...props(ui)} />);
    const html = (await openEditor(ui)).html();
    for (const page of [first, html]) {
      expect(page).toContain("<fieldset");
      expect(page).toContain('id="recipe-name"');
      expect(page).not.toContain("data-beer");
      expect(page).not.toContain("recipe-ground");
      expect(page).not.toContain(TEXT.doneEditing);
    }
  });

  it("shows the reading view with the server name in the first server render with ui 2", () => {
    const html = renderToStaticMarkup(<RecipeEditor {...props("2")} />);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Server name<\/h1>/);
    expect(html).toContain("data-beer");
    expect(html).not.toMatch(FORM);
    expect(html).not.toContain(TEXT.lockedNotice);
  });

  it("shows the outbox body's name and amounts once it opens, without a Saved status", async () => {
    const html = (await openEditor("2")).html();
    expect(html).toMatch(/<h1[^>]*>Outbox name<\/h1>/);
    expect(html).toContain("5.5\u00a0kg");
    expect(html).not.toContain("Server name");
    expect(html).not.toContain(">4\u00a0kg");
    expect(html).not.toContain('data-testid="save-status"');
  });
});

describe("Edit and Done editing", () => {
  it("swaps in v1's editor and back, and moves focus each way", async () => {
    const editor = await openEditor("2");
    const focusHeading = editor.heading();
    editor.tree();
    focusHeading.mockClear();

    editor.part(RecipeReading).onEdit();
    const editing = editor.html();
    expect(focusHeading).toHaveBeenCalledTimes(1);
    expect(editing).toContain('id="recipe-name"');
    expect(editing).not.toContain("data-beer");
    expect(editing.indexOf(TEXT.doneEditing)).toBeLessThan(editing.indexOf("<h1"));

    editor.press(TEXT.doneEditing);
    const reading = editor.html();
    expect(focused.at(-1)).toBe(EDIT_BUTTON_ID);
    expect(reading).toContain(`id="${EDIT_BUTTON_ID}"`);
    expect(reading).toContain("data-beer");
    expect(reading).not.toMatch(FORM);
  });

  it("commits a staged edit, shows it, and does not look saved while it is unsent", async () => {
    const editor = await openEditor("2");
    editor.part(RecipeReading).onEdit();
    let sent = () => undefined as void;
    outbox.commit.mockImplementation(() => new Promise<void>((resolve) => (sent = resolve)));
    const { actions } = editor.part(RecipeView) as ComponentProps<typeof RecipeView>;
    actions.openAdd("hops");
    actions.edit((body) => ({ ...body, name: "Staged name" }), "stage");
    expect(outbox.commit).not.toHaveBeenCalled();

    editor.press(TEXT.doneEditing);
    await settle();
    expect(outbox.commit.mock.calls.map((call) => (call[2] as RecipeBody).name)).toEqual(["Staged name"]);
    const unsent = editor.html();
    expect(unsent).toMatch(/<h1[^>]*>Staged name<\/h1>/);
    expect(unsent).toMatch(/data-testid="save-status">Saving…</);

    sent();
    await settle();
    expect(editor.html()).not.toContain('data-testid="save-status"');
    editor.part(RecipeReading).onEdit();
    expect((editor.part(RecipeView) as ComponentProps<typeof RecipeView>).adding).toBeNull();
  });

  it("opens v1's read-only editor in a blocked tab", async () => {
    const editor = await openEditor("2", "blocked");
    editor.part(RecipeReading).onEdit();
    expect(editor.html()).toMatch(/<fieldset[^>]*disabled/);
  });
});

describe("notices and brewing in the reading view", () => {
  it("shows the lock notice with take-over once in a blocked tab", async () => {
    const editor = await openEditor("2", "blocked");
    const html = editor.html();
    expect(html).toContain(`id="${LOCK_NOTICE_ID}"`);
    expect(html).toContain(TEXT.lockedTakeOver);
    expect(statusRegions(html)).toBe(1);
    expect(html).toContain(TEXT.brewReadOnly);
  });

  it("shows a conflict once", async () => {
    outbox.conflict = { body: recipe("Other name", 3), version: 2 };
    const html = (await openEditor("2")).html();
    expect(html.split(`>${TEXT.conflictRestore}<`)).toHaveLength(2);
    expect(statusRegions(html)).toBe(1);
  });

  it("shows a rejected save and a failed local store", async () => {
    outbox.status = { status: "rejected", reason: "invalid_body", localStoreFailed: true };
    const html = (await openEditor("2")).html();
    expect(html).toContain("the recipe has a value");
    expect(html).toContain('role="alert"');
    expect(statusRegions(html)).toBe(1);
  });

  it("starts a batch through the same brew in both views", async () => {
    outbox.status = { status: "pending", reason: null, localStoreFailed: false };
    const editor = await openEditor("2");
    const reading = editor.part(RecipeReading).brew;
    editor.part(RecipeReading).onEdit();
    const editing = editor.part(BatchSection).brew;
    expect(String(reading)).toBe(String(editing));
    expect(await reading()).toEqual({ ok: false, reason: "unsaved" });
    expect(await editing()).toEqual({ ok: false, reason: "unsaved" });
  });
});
