import { hooksOver, mount, unmount, withRealHooks } from "./hooks-harness";
import { hops } from "@krausenbrew/catalog";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import type { LockState } from "../../../lib/outbox/doc-lock";
import type { DocStatus } from "../../../lib/outbox/types";
import { newRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import type { UiVersion } from "../../../lib/ui-version";
import { LOCK_NOTICE_ID } from "./lock-notice";
import { RecipeReading } from "./recipe-reading";
import { TEXT } from "./messages";
import { RecipeEditor } from "./recipe-editor";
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
  hops: [{ id: "h1", name: "Citra", form: "pellet", massG: 30, alphaAcidPercent: 12, use: "boil", timeMin: 60, temperatureC: null }],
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
  const press = (text: string) => (find(tree(), (element) => element.type === "button" && element.props.children === text)!.props.onClick as () => void)();
  return { tree, html, part, press };
}


const view = (editor: Awaited<ReturnType<typeof openEditor>>) => editor.part(RecipeView) as ComponentProps<typeof RecipeView>;

async function editing(state?: LockState) {
  const editor = await openEditor("2", state);
  editor.part(RecipeReading).onEdit();
  return editor;
}

describe("v1 lines", () => {
  it.each([undefined, "1"] as const)("renders every line's fields and actions with ui %s", async (ui) => {
    const editor = await openEditor(ui);
    expect(view(editor).lines).toBeUndefined();
    const html = editor.html();
    for (const id of ["f1-mass", "h1-mass", "y1-attenuation", "h1-pack-fit", "f1-substitute"]) expect(html).toContain(`id="${id}"`);
    expect(html).not.toContain("-toggle");
    expect(html).not.toContain('role="menu"');
    expect(html).not.toContain(`>${TEXT.more}<`);
  });
});

describe("open line", () => {
  it("commits a staged amount when its line is closed, and does not look saved while it is unsent", async () => {
    const editor = await editing();
    view(editor).lines!.toggle("f1", "f1-mass");
    let sent = () => undefined as void;
    outbox.commit.mockImplementation(() => new Promise<void>((resolve) => (sent = resolve)));
    view(editor).actions.edit((body) => ({ ...body, fermentables: [{ ...body.fermentables[0], massKg: 6.5 }] }), "stage");
    expect(outbox.commit).not.toHaveBeenCalled();

    view(editor).lines!.toggle("f1", "f1-mass");
    await settle();
    expect(view(editor).lines!.openId).toBeNull();
    expect(focused.at(-1)).toBe("f1-toggle");
    expect(outbox.commit.mock.calls.map((call) => (call[2] as RecipeBody).fermentables[0].massKg)).toEqual([6.5]);
    const unsent = editor.html();
    expect(unsent).toContain("6.5\u00a0kg");
    expect(unsent).toMatch(/data-testid="save-status">Saving…</);
    sent();
    await settle();
    expect(editor.html()).toMatch(/data-testid="save-status">Saved</);
  });

  it("commits a staged amount on Done editing and closes the line", async () => {
    const editor = await editing();
    view(editor).lines!.toggle("f1", "f1-mass");
    view(editor).actions.edit((body) => ({ ...body, fermentables: [{ ...body.fermentables[0], massKg: 6.5 }] }), "stage");
    editor.press(TEXT.doneEditing);
    await settle();
    expect(outbox.commit.mock.calls.map((call) => (call[2] as RecipeBody).fermentables[0].massKg)).toEqual([6.5]);
    expect(editor.html()).toContain("6.5\u00a0kg");
    editor.part(RecipeReading).onEdit();
    expect(view(editor).lines!.openId).toBeNull();
  });

  it("opens one line at a time, closes the panels, and stays open after Fit to packs", async () => {
    const editor = await editing();
    view(editor).lines!.toggle("f1", "f1-mass");
    expect(focused.at(-1)).toBeUndefined();
    editor.tree();
    expect(focused.at(-1)).toBe("f1-mass");
    view(editor).actions.openSubstitute("fermentables", "f1");
    expect(view(editor).substituting).not.toBeNull();

    view(editor).lines!.toggle("h1", "h1-mass");
    expect(view(editor).lines!.openId).toBe("h1");
    expect(view(editor).substituting).toBeNull();

    view(editor).actions.openPackFit("h1");
    view(editor).lines!.toggle("y1", "y1-attenuation");
    expect(view(editor).fitting).toBeNull();

    view(editor).lines!.toggle("h1", "h1-mass");
    view(editor).actions.openPackFit("h1");
    view(editor).actions.fitPack("h1", 25);
    expect(view(editor).lines!.openId).toBe("h1");
    editor.tree();
    expect(focused.at(-1)).toBe("h1-more");
  });

  it("returns focus to More when a panel closes, on the new line after an accepted substitute", async () => {
    const editor = await editing();
    view(editor).lines!.toggle("h1", "h1-mass");
    view(editor).actions.openSubstitute("hops", "h1");
    view(editor).actions.closeSubstitute("h1");
    editor.tree();
    expect(focused.at(-1)).toBe("h1-more");

    view(editor).actions.substitute("hops", "h1", { type: "hop", ...hops[0] }, "keep-amount");
    const newId = view(editor).body.hops[0].id;
    expect(newId).not.toBe("h1");
    expect(view(editor).lines!.openId).toBe(newId);
    editor.tree();
    expect(focused.at(-1)).toBe(`${newId}-more`);
  });

  it("opens a new ingredient's line and focuses where v1 does", async () => {
    const editor = await editing();
    view(editor).actions.pick("hops", { type: "hop", ...hops[0] });
    const picked = view(editor).body.hops[1].id;
    expect(view(editor).lines!.openId).toBe(picked);
    editor.tree();
    expect(focused.at(-1)).toBe(`${picked}-mass`);

    view(editor).actions.misc.add();
    const added = view(editor).body.misc![0].id;
    expect(view(editor).lines!.openId).toBe(added);
    editor.tree();
    expect(focused.at(-1)).toBe(`${added}-name`);
  });

  it("closes the line when the lock is lost, focuses the notice and disables the lines", async () => {
    const editor = await editing();
    view(editor).lines!.toggle("f1", "f1-mass");
    editor.tree();
    lock.listeners.forEach((listener) => listener("blocked" satisfies LockState));
    const html = editor.html();
    expect(view(editor).lines!.openId).toBeNull();
    expect(focused.at(-1)).toBe(LOCK_NOTICE_ID);
    expect(html).toContain(`id="${LOCK_NOTICE_ID}"`);
    expect(html).toContain(TEXT.lockedNotice);
    expect(html).toMatch(/<fieldset[^>]*disabled=""[^>]*>[\s\S]*id="f1-toggle"[\s\S]*<\/fieldset>/);
  });
});
