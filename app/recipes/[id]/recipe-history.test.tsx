import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import type { LockState } from "../../../lib/outbox/doc-lock";
import type { StyleOption } from "../../../lib/recipe/style-fit";
import { ConflictNotice, createConflictActions } from "./conflict-notice";
import { EditHistory } from "./edit-history";
import { hooksOver, mount, unmount } from "./hooks-harness";
import { TEXT } from "./messages";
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
  equipment: [],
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

const settle = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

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

async function openEditor(styleOptions: StyleOption[] = []) {
  const view = mount(RecipeEditor, { ...props, styleOptions });
  view.render();
  view.flushEffects();
  lock.listeners.forEach((listener) => listener("held" satisfies LockState));
  view.render();
  view.flushEffects();
  await settle();
  const tree = () => {
    const rendered = view.render();
    view.flushEffects({ always: true });
    return rendered;
  };
  const history = () => find(tree(), EditHistory)!.props as ComponentProps<typeof EditHistory>;
  const edit = (update: (body: RecipeBody) => RecipeBody, mode: "stage" | "now") => {
    const actions = find(tree(), RecipeView)!.props.actions as ComponentProps<typeof RecipeView>["actions"];
    actions.edit(update, mode);
  };
  const rename = (name: string, mode: "stage" | "now" = "now") => edit((body) => ({ ...body, name }), mode);
  const lose = () => lock.listeners.forEach((listener) => listener("blocked" satisfies LockState));
  const html = () => renderToStaticMarkup(tree());
  return { view, tree, history, edit, rename, lose, html };
}

const committed = () => outbox.commit.mock.calls.map((call) => (call[2] as RecipeBody).name);
const labels = (history: ComponentProps<typeof EditHistory>) => history.entries.map((entry) => entry.label);
const statusText = (html: string) => html.match(/data-testid="save-status">([^<]*)</)?.[1];

describe("editor history list and buttons", () => {
  it("disables Undo and Redo with an empty stack and lists steps as buttons with text names", async () => {
    const editor = await openEditor();
    const empty = editor.html();
    expect(empty).toMatch(/<button[^>]*id="history-undo"[^>]*disabled=""[^>]*>Undo<\/button>/);
    expect(empty).toMatch(/<button[^>]*id="history-redo"[^>]*disabled=""[^>]*>Redo<\/button>/);
    expect(empty).toContain(TEXT.historyNothing);
    expect(empty).not.toContain("history-heading");
    expect(empty).not.toContain("history-step-");

    editor.rename("Pale Ale");
    expect(editor.html()).toContain("History (1)");
    expect(editor.html()).not.toContain("history-step-1");
    editor.history().onToggle(true);
    const html = editor.html();
    expect(html).toMatch(/<ul[^>]*><li><button[^>]*id="history-step-1"[^>]*>Name: Pale to Pale Ale<\/button><\/li><\/ul>/);
    expect(html).not.toMatch(/id="history-undo"[^>]*disabled/);
    expect(html).toMatch(/id="history-redo"[^>]*disabled=""/);
    expect(html).toContain(TEXT.historyNoRedo);
  });

  it("disables Undo after the last step is undone and Redo after the last step is redone", async () => {
    const editor = await openEditor();
    editor.rename("B");
    editor.history().onUndo();
    const undone = editor.html();
    expect(undone).toMatch(/id="history-undo"[^>]*disabled=""/);
    expect(undone).not.toMatch(/id="history-redo"[^>]*disabled/);
    editor.history().onRedo();
    const redone = editor.html();
    expect(redone).toMatch(/id="history-redo"[^>]*disabled=""/);
    expect(redone).not.toMatch(/id="history-undo"[^>]*disabled/);
  });
});

describe("editor undo and redo", () => {
  it("applies the previous body through the outbox commit, lists the undo, and redo re-applies the later body", async () => {
    const editor = await openEditor();
    editor.rename("B");
    editor.rename("C");
    expect(committed()).toEqual(["B", "C"]);

    editor.history().onUndo();
    expect(committed()).toEqual(["B", "C", "B"]);
    expect(labels(editor.history())).toEqual(["Name: C to B", "Name: B to C", "Name: Pale to B"]);

    editor.history().onRedo();
    expect(committed()).toEqual(["B", "C", "B", "C"]);
    expect(labels(editor.history())[0]).toBe("Name: B to C");
    expect(editor.history().entries).toHaveLength(4);
  });

  it("makes Redo unavailable after a new edit", async () => {
    const editor = await openEditor();
    editor.rename("B");
    editor.history().onUndo();
    expect(editor.history().canRedo).toBe(true);
    editor.rename("Z");
    expect(editor.history().canRedo).toBe(false);
    editor.history().onRedo();
    expect(committed()).toEqual(["B", "Pale", "Z"]);
  });

  it("never shows Saved after Undo until the commit is acknowledged", async () => {
    const editor = await openEditor();
    editor.rename("B");
    await settle();
    expect(statusText(editor.html())).toBe(TEXT.saved);

    let acknowledge: () => void = () => undefined;
    outbox.commit.mockImplementationOnce(() => new Promise<undefined>((resolve) => (acknowledge = () => resolve(undefined))));
    editor.history().onUndo();
    expect(statusText(editor.html())).toBe(TEXT.saving);
    expect(editor.html()).not.toContain(TEXT.saved);
    acknowledge();
    await settle();
    expect(statusText(editor.html())).toBe(TEXT.saved);
  });

  it("keeps a single status region from the save status", async () => {
    const editor = await openEditor();
    editor.rename("B");
    editor.history().onUndo();
    expect(editor.html().match(/role="status"/g)).toHaveLength(2);
    expect(editor.html()).not.toMatch(/<(?:div|p|span)[^>]*role="status"[^>]*>[^<]*(?:Undo|History)/);
  });
});

describe("editor history commits", () => {
  it("adds no entry for staged typing and exactly one once the edit is committed", async () => {
    const editor = await openEditor();
    editor.rename("P", "stage");
    editor.rename("Pa", "stage");
    editor.rename("Pal", "stage");
    expect(editor.history().entries).toHaveLength(0);
    editor.rename("Pale Ale", "now");
    expect(editor.history().entries).toHaveLength(1);
    expect(committed()).toEqual(["Pale Ale"]);
  });

  it("adds one entry when staged typing is committed by the idle flush", async () => {
    vi.useFakeTimers();
    const editor = await openEditor();
    editor.rename("P", "stage");
    editor.rename("Pa", "stage");
    expect(editor.history().entries).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(400);
    expect(editor.history().entries).toHaveLength(1);
    expect(labels(editor.history())).toEqual(["Name: Pale to Pa"]);
  });

  it("records nothing for an edit that leaves the body equal", async () => {
    const editor = await openEditor();
    editor.edit((body) => ({ ...body }), "now");
    expect(editor.history().entries).toHaveLength(0);
  });

  it("applies a jump two steps back as a single edit and keeps every later step listed", async () => {
    const editor = await openEditor();
    editor.rename("B");
    editor.rename("C");
    editor.rename("D");
    const firstStep = editor.history().entries.at(-1)!;
    expect(firstStep.label).toBe("Name: Pale to B");
    outbox.commit.mockClear();

    editor.history().onJump(firstStep.id);
    expect(committed()).toEqual(["B"]);
    expect(labels(editor.history())).toEqual(["Name: D to B", "Name: C to D", "Name: B to C", "Name: Pale to B"]);
    editor.history().onRedo();
    expect(committed()).toEqual(["B", "C"]);
  });

  it("lists a conflict Restore as a step", async () => {
    outbox.conflict = { version: 3, body: { ...newRecipeBody("Other device"), batchSizeL: 20 } };
    const editor = await openEditor();
    expect(editor.history().entries).toHaveLength(0);
    const notice = find(editor.tree(), ConflictNotice)!.props as ComponentProps<typeof ConflictNotice>;
    await createConflictActions(notice.deps).restore();
    expect(committed()).toEqual(["Other device"]);
    expect(labels(editor.history())[0]).toBe("Name: Pale to Other device and 1 more");
  });
});

describe("editor history focus", () => {
  it("keeps focus on Undo while more steps remain and moves to the History heading when Undo becomes disabled", async () => {
    const editor = await openEditor();
    editor.rename("B");
    editor.rename("C");
    focused = [];
    editor.history().onUndo();
    editor.tree();
    expect(focused).toEqual(["history-undo"]);
    focused = [];
    editor.history().onUndo();
    editor.tree();
    expect(focused).toEqual(["history-heading"]);
  });

  it("keeps focus on the clicked history entry after a jump", async () => {
    const editor = await openEditor();
    editor.rename("B");
    editor.rename("C");
    const first = editor.history().entries.at(-1)!;
    focused = [];
    editor.history().onJump(first.id);
    editor.tree();
    expect(focused).toEqual([`history-step-${first.id}`]);
  });
});

describe("editor history when not writable", () => {
  it("clears the stack and disables every button with a visible reason when the lock is lost, and edits nothing", async () => {
    const editor = await openEditor();
    editor.rename("B");
    editor.rename("C");
    expect(editor.history().entries).toHaveLength(2);
    outbox.commit.mockClear();

    editor.lose();
    const shown = editor.history();
    expect(shown.entries).toEqual([]);
    expect(shown.writable).toBe(false);
    const html = editor.html();
    expect(html).toMatch(/id="history-undo"[^>]*disabled=""/);
    expect(html).toMatch(/id="history-redo"[^>]*disabled=""/);
    expect(html).toContain(TEXT.historyReadOnly);

    shown.onUndo();
    shown.onRedo();
    expect(outbox.commit).not.toHaveBeenCalled();
  });

  it("renders a read-only list with every button disabled and the reason", () => {
    const html = renderToStaticMarkup(
      <EditHistory
        entries={[{ id: 2, label: "Name: B to C" }, { id: 1, label: "Name: A to B" }]}
        writable={false}
        canUndo
        canRedo
        open
        onToggle={() => undefined}
        onUndo={() => undefined}
        onRedo={() => undefined}
        onJump={() => undefined}
      />,
    );
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(4);
    expect(buttons.every((button) => button.includes('disabled=""'))).toBe(true);
    expect(html).toContain(TEXT.historyReadOnly);
    expect(html).toContain("Name: B to C");
  });
});

describe("a style that is not in the library", () => {
  const STYLES: StyleOption[] = [
    {
      id: "s1",
      name: "House pale",
      body: { ogMin: 1.04, ogMax: 1.048, fgMin: 1.008, fgMax: 1.012, ibuMin: 20, ibuMax: 40, srmMin: 3, srmMax: 6, abvMin: 4, abvMax: 5 },
    },
  ];
  const styled = (styleId: string | null): RecipeBody => ({ ...newRecipeBody("Pale"), styleId });

  async function compareView(yours: string | null, other: string | null) {
    outbox.body = styled(yours);
    outbox.conflict = { version: 3, body: styled(other) };
    const editor = await openEditor(STYLES);
    const notice = find(editor.tree(), ConflictNotice)!.props as ComponentProps<typeof ConflictNotice>;
    createConflictActions(notice.deps).toggle();
    return editor.html().match(/<section id="conflict-comparison".*?<\/section>/)![0];
  }

  const styleRow = (yours: string, other: string) =>
    new RegExp(`<th scope="row">Style</th><td[^>]*>${yours}</td><td[^>]*>${other}</td>`);

  it("reads No style in Compare for an id the library does not have", async () => {
    const view = await compareView("style-gone", "s1");
    expect(view).toMatch(styleRow("No style", "House pale"));
    expect(view).not.toContain("style-gone");
    expect(outbox.commit).not.toHaveBeenCalled();
  });

  it("reads No style in Compare for a null style id", async () => {
    const view = await compareView("s1", null);
    expect(view).toMatch(styleRow("House pale", "No style"));
  });

  it("reads No style in the History entry when the missing style is replaced", async () => {
    outbox.body = styled("style-gone");
    const editor = await openEditor(STYLES);
    editor.edit((body) => ({ ...body, styleId: "s1" }), "now");
    expect(labels(editor.history())).toEqual(["Style: No style to House pale"]);
  });
});
