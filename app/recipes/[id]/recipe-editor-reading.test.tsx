import { hooksOver, mount, unmount, withRealHooks } from "./hooks-harness";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import type { BatchBody } from "../../../lib/batch/body";
import { PRESET } from "../../../lib/equipment/preset";
import { Outbox } from "../../../lib/outbox/outbox";
import { openDraftStore } from "../../../lib/outbox/store";
import { TransportError, type FailureClass, type SaveRequest, type SaveResponse, type Transport } from "../../../lib/outbox/types";
import type { LockState } from "../../../lib/outbox/doc-lock";
import type { DocStatus } from "../../../lib/outbox/types";
import { newRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import type { UiVersion } from "../../../lib/ui-version";
import { BatchSection } from "./batch-section";
import type { BrewRun } from "./use-brew";
import { LOCK_NOTICE_ID } from "./lock-notice";
import { TEXT } from "./messages";
import { RecipeEditor } from "./recipe-editor";
import { BrewArea, EDIT_BUTTON_ID, RecipeReading } from "./recipe-reading";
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
  real: null as null | import("../../../lib/outbox/outbox").Outbox,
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
  getOutbox: () => outbox.real ?? ({
    subscribe: () => () => undefined,
    status: () => outbox.status as DocStatus,
    conflict: () => outbox.conflict,
    commit: outbox.commit,
    endSession: () => undefined,
    release: async () => true,
  }),
}));
vi.mock("./open-recipe", () => ({
  openRecipe: async () => {
    await outbox.real?.open("recipe", "r", 1, { version: 1, body: outbox.body });
    return { status: "ready", body: outbox.body };
  },
}));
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
  outbox.real = null;
});

afterEach(() => {
  unmount();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const settle = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

const until = async (check: () => boolean) => {
  for (let i = 0; i < 200; i += 1) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve));
  }
  throw new Error("condition not met");
};

type Held = { request: SaveRequest; answer: (response?: SaveResponse) => void; fail: (failure: FailureClass) => void };

function realOutbox() {
  const saves: Held[] = [];
  const transport: Transport = {
    save: (request) =>
      new Promise((resolve, reject) =>
        saves.push({
          request,
          answer: (response = { status: "ok", version: request.expectedVersion + 1 }) => resolve(response),
          fail: (failure) => reject(new TransportError(failure)),
        }),
      ),
    sendEvents: async () => undefined,
    insertRow: async () => ({ status: "ok" }),
    keepRevision: async () => ({ status: "ok" }),
    refreshSession: async () => false,
    currentUserId: async () => "u",
  };
  const store = openDraftStore("u", new IDBFactory());
  const real = new Outbox({ ownerId: "u", store, transport });
  const create = vi.spyOn(real, "create");
  outbox.real = real;
  const batches = () => create.mock.calls.map((call) => call[3] as BatchBody);
  const recipeSaves = () => saves.filter((save) => save.request.table === "recipe");
  return { real, store, saves: recipeSaves, batches };
}

const Part = ({ element }: { element: Element }) => (element.type as (props: unknown) => React.ReactNode)(element.props);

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
  const run = () => (find(tree(), (element) => element.type === RecipeReading || element.type === BatchSection)!.props as { run: BrewRun }).run;
  const stage = (name: string, mode: "stage" | "now" = "stage") =>
    (part(RecipeView) as ComponentProps<typeof RecipeView>).actions.edit((body) => ({ ...body, name }), mode);
  return { tree, html, part, heading, press, run, stage };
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
});

type View = "reading" | "editing";

async function openWith(view: View) {
  const editor = await openEditor("2");
  await until(() => editor.html().includes("Outbox name") && !editor.part(RecipeReading).readOnly);
  editor.part(RecipeReading).onEdit();
  return {
    ...editor,
    goTo: () => {
      if (view === "reading") editor.press(TEXT.doneEditing);
    },
  };
}

const BOTH = ["reading", "editing"] as const;
const because = (why: string) => TEXT.brewUnsaved(why).replaceAll("'", "&#x27;");

describe("Brew this waits for the save", () => {
  it.each(BOTH)("sends a staged edit, waits and makes one batch of it from the %s view", async (view) => {
    const server = realOutbox();
    const editor = await openWith(view);
    editor.stage("Edited name");
    editor.goTo();

    let result: unknown = "waiting";
    void editor.run().start().then((value) => (result = value));
    await until(() => server.saves().length === 1);
    expect(result).toBe("waiting");
    expect(server.batches()).toHaveLength(0);

    server.saves()[0].answer();
    await until(() => result !== "waiting");
    expect(result).toMatchObject({ ok: true });
    expect(server.batches().map((batch) => batch.recipe_snapshot.recipe.name)).toEqual(["Edited name"]);
  });

  it("waits for a commit still being written to this computer before it sends", async () => {
    const server = realOutbox();
    const editor = await openWith("editing");
    let written = () => undefined as void;
    const put = server.store.put.bind(server.store);
    vi.spyOn(server.store, "put").mockImplementationOnce(async (draft) => {
      await new Promise<void>((resolve) => (written = resolve));
      await put(draft);
    });
    editor.stage("Edited name", "now");
    const started = editor.run().start();
    await settle();
    expect(server.saves()).toHaveLength(0);

    written();
    await until(() => server.saves().length === 1);
    server.saves()[0].answer();
    expect(await started).toMatchObject({ ok: true });
  });

  it("saves an edit made while the save is in flight and puts it in the batch", async () => {
    const server = realOutbox();
    const editor = await openWith("editing");
    editor.stage("First edit");
    const started = editor.run().start();
    await until(() => server.saves().length === 1);

    editor.stage("Second edit", "now");
    server.saves()[0].answer();
    await until(() => server.saves().length === 2);
    expect(server.batches()).toHaveLength(0);
    server.saves()[1].answer();

    expect(await started).toMatchObject({ ok: true });
    expect((server.saves()[1].request.body as RecipeBody).name).toBe("Second edit");
    expect(server.batches().map((batch) => batch.recipe_snapshot.recipe.name)).toEqual(["Second edit"]);
  });

  it.each([
    ["rejected", (save: Held) => save.answer({ status: "rejected", reason: "invalid_body" }), "invalid_body"],
    ["local-only", (save: Held) => save.fail("network"), null],
    ["auth-required", (save: Held) => save.fail("auth"), null],
  ] as const)("makes no batch when the save ends %s", async (status, end, reason) => {
    const server = realOutbox();
    const editor = await openWith("editing");
    editor.stage("Edited name");
    const started = editor.run().start();
    await until(() => server.saves().length === 1);
    end(server.saves()[0]);

    expect(await started).toMatchObject({ ok: false, reason: "unsaved", save: { status, reason } });
    expect(server.batches()).toHaveLength(0);
  });

  it("makes no batch when the tab loses write access during the wait, though the outbox says synced", async () => {
    const server = realOutbox();
    const editor = await openWith("editing");
    editor.stage("Edited name");
    const started = editor.run().start();
    await until(() => server.saves().length === 1);

    lock.listeners.forEach((listener) => listener("blocked"));
    const released = server.real.release("recipe", "r");
    server.saves()[0].answer();
    await released;

    expect(await started).toMatchObject({ ok: false, reason: "unsaved" });
    expect(server.real.status("recipe", "r").status).toBe("synced");
    expect(server.batches()).toHaveLength(0);
  });

  it.each(BOTH)("names the failed save and its reason in one alert in the %s view", async (view) => {
    const server = realOutbox();
    const editor = await openWith(view);
    editor.stage("Edited name");
    editor.goTo();
    const started = editor.run().start();
    await until(() => server.saves().length === 1);
    server.saves()[0].answer({ status: "rejected", reason: "unknown_reference" });
    await started;

    const tree = editor.tree();
    const area = find(tree, (element) => element.type === (view === "reading" ? RecipeReading : BatchSection))!;
    const part =
      view === "reading"
        ? find(withRealHooks(() => (area.type as (props: unknown) => unknown)(area.props)), (element) => element.type === BrewArea)!
        : area;
    const html = renderToStaticMarkup(withRealHooks(() => <Part element={part} />));
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).toContain(because("its style or equipment is gone"));
    expect(html).not.toContain("Wait for Saved");
  });

  it("stays busy across a view switch and makes only one batch", async () => {
    const server = realOutbox();
    const editor = await openWith("editing");
    editor.stage("Edited name");
    const started = editor.run().start();
    await until(() => server.saves().length === 1);

    for (const next of [() => editor.press(TEXT.doneEditing), () => editor.part(RecipeReading).onEdit()]) {
      next();
      const run = editor.run();
      expect(run.busy).toBe(true);
      const html = renderToStaticMarkup(<BatchSection canBrew batches={[]} run={run} />);
      expect(html).toMatch(new RegExp(`<button[^>]*aria-disabled="true"[^>]*>${TEXT.brewStarting}</button>`));
      expect(await run.start()).toBeNull();
    }

    server.saves()[0].answer();
    await started;
    expect(server.batches()).toHaveLength(1);
  });
});
