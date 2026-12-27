import { IDBFactory } from "fake-indexeddb";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DocLockOptions } from "../../../lib/outbox/doc-lock";
import { fakeChannels, fakeLocks } from "../../../lib/outbox/doc-lock.fakes";
import { Outbox } from "../../../lib/outbox/outbox";
import { openDraftStore } from "../../../lib/outbox/store";
import { TransportError, type DraftStore, type SaveRequest, type Transport } from "../../../lib/outbox/types";
import { newRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import type { ConflictVersion } from "../../../lib/recipe/compare";
import type { LoadedRecipe } from "../../../lib/recipe/repository";
import { hooksOver, mount, unmount, withRealHooks } from "./hooks-harness";
import { TEXT } from "./messages";
import { RecipeEditor } from "./recipe-editor";
import { RecipeReading } from "./recipe-reading";
import { RecipeView } from "./recipe-view";

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, replace: () => undefined }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const world = vi.hoisted(() => ({
  locks: null as unknown,
  createChannel: null as unknown,
  outbox: null as unknown,
  loadRecipe: vi.fn(),
  loadConflictRevision: vi.fn(),
}));

vi.mock("../../../lib/outbox/doc-lock", async (original) => {
  const real = await original<typeof import("../../../lib/outbox/doc-lock")>();
  return {
    ...real,
    createDocLock: (table: string, id: string, options: DocLockOptions = {}) =>
      real.createDocLock(table, id, { ...options, locks: world.locks as never, createChannel: world.createChannel as never }),
  };
});
vi.mock("../../../lib/outbox/browser", () => ({ getOutbox: () => world.outbox }));
vi.mock("../../../lib/outbox/persist", () => ({ requestPersistentStorage: () => undefined }));
vi.mock("../../../lib/supabase/browser", () => ({ createClient: () => ({}) }));
vi.mock("../../../lib/recipe/repository", async (original) => ({
  ...(await original<typeof import("../../../lib/recipe/repository")>()),
  loadRecipe: world.loadRecipe,
  loadConflictRevision: world.loadConflictRevision,
}));

const withBoil = (boilTimeMin: number): RecipeBody => ({ ...newRecipeBody("Ale"), boilTimeMin });
const found = (version: number, body: RecipeBody): LoadedRecipe => ({ status: "found", version, body });

let recipeId = "";
let counter = 0;
let saves: SaveRequest[] = [];
let online = true;
let store: DraftStore;
let outbox: Outbox;
const pageEvents = new Map<string, Set<(event: { persisted: boolean }) => void>>();

const props = (conflict: ConflictVersion | null = null) => ({
  userId: "u",
  recipeId,
  server: { version: 1, body: withBoil(60) },
  styleOptions: [],
  equipment: [],
  waterProfiles: [],
  ingredients: [],
  batches: [],
  conflict,
});

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54421");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  pageEvents.clear();
  vi.stubGlobal("document", { addEventListener: () => undefined, removeEventListener: () => undefined, visibilityState: "visible", getElementById: () => null });
  vi.stubGlobal("window", {
    addEventListener: (type: string, listener: () => void) => pageEvents.set(type, (pageEvents.get(type) ?? new Set()).add(listener)),
    removeEventListener: (type: string, listener: () => void) => pageEvents.get(type)?.delete(listener),
  });
  recipeId = `back-${++counter}`;
  saves = [];
  online = true;
  store = openDraftStore("u", new IDBFactory());
  const transport: Transport = {
    save: async (request) => {
      if (!online) throw new TransportError("network");
      saves.push(request);
      return { status: "ok", version: request.expectedVersion + 1 };
    },
    sendEvents: async () => undefined,
    insertRow: async () => ({ status: "ok" }),
    keepRevision: async () => ({ status: "ok" }),
    refreshSession: async () => true,
    currentUserId: async () => "u",
  };
  outbox = new Outbox({ ownerId: "u", store, transport });
  world.outbox = outbox;
  world.locks = fakeLocks();
  world.createChannel = fakeChannels();
  world.loadRecipe.mockReset();
  world.loadConflictRevision.mockReset().mockResolvedValue(null);
});

afterEach(async () => {
  unmount();
  await outbox.discard("recipe", recipeId);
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

function openEditor(conflict: ConflictVersion | null = null) {
  const view = mount(RecipeEditor, props(conflict));
  const html = () => renderToStaticMarkup(view.render());
  const settle = async () => {
    for (let i = 0; i < 12; i += 1) {
      view.render();
      view.flushEffects();
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    return html();
  };
  const shown = () => find(view.render(), RecipeView)!.props as ComponentProps<typeof RecipeView>;
  return { html, settle, shown };
}

const pageShow = (persisted: boolean) => pageEvents.get("pageshow")?.forEach((listener) => listener({ persisted }));
const editable = (html: string) => html.includes("<fieldset") && !/<fieldset[^>]*disabled/.test(html);

describe("RecipeEditor opens the newest version", () => {
  it("reads the row before opening on a first mount and edits the loaded body", async () => {
    let answer: (loaded: LoadedRecipe) => void = () => undefined;
    world.loadRecipe.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const opened = vi.spyOn(outbox, "open");
    const editor = openEditor();
    expect(editable(await editor.settle())).toBe(false);
    expect(world.loadRecipe).toHaveBeenCalledTimes(1);
    expect(opened).not.toHaveBeenCalled();

    answer(found(2, withBoil(90)));
    expect(editable(await editor.settle())).toBe(true);
    expect(editor.shown().body.boilTimeMin).toBe(90);
    editor.shown().actions.edit((body) => ({ ...body, name: "Renamed" }), "now");
    await editor.settle();
    await outbox.send("recipe", recipeId);
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({ expectedVersion: 2, overwriteReason: null, body: { name: "Renamed", boilTimeMin: 90 } });
  });

  it("shows the load error and commits nothing when the read fails and there is no draft", async () => {
    world.loadRecipe.mockResolvedValue({ status: "failed" });
    const commit = vi.spyOn(outbox, "commit");
    const html = await openEditor().settle();
    expect(html).toContain(renderToStaticMarkup(<>{TEXT.loadFailed}</>));
    expect(html).not.toContain("<input");
    expect(commit).not.toHaveBeenCalled();
  });
});

describe("RecipeEditor restored from the back/forward cache", () => {
  it("releases and reopens with the newer server body only when the page was persisted", async () => {
    world.loadRecipe.mockResolvedValue(found(1, withBoil(60)));
    const release = vi.spyOn(outbox, "release");
    const editor = openEditor();
    await editor.settle();
    world.loadRecipe.mockResolvedValue(found(2, withBoil(75)));

    pageShow(false);
    await editor.settle();
    expect(world.loadRecipe).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();
    expect(editor.shown().body.boilTimeMin).toBe(60);

    pageShow(true);
    expect(editable(editor.html())).toBe(false);
    expect(editable(await editor.settle())).toBe(true);
    expect(world.loadRecipe).toHaveBeenCalledTimes(2);
    expect(release).toHaveBeenCalledTimes(1);
    expect(editor.shown().body.boilTimeMin).toBe(75);
  });

  it("keeps its body and stays editable when the release is refused", async () => {
    world.loadRecipe.mockResolvedValue(found(1, withBoil(60)));
    const editor = openEditor();
    await editor.settle();
    online = false;
    vi.spyOn(store, "put").mockRejectedValue(new Error("no storage"));
    editor.shown().actions.edit((body) => ({ ...body, boilTimeMin: 90 }), "now");
    await editor.settle();
    world.loadRecipe.mockResolvedValue(found(2, withBoil(75)));

    pageShow(true);
    expect(editable(await editor.settle())).toBe(true);
    expect(world.loadRecipe).toHaveBeenCalledTimes(1);
    expect(editor.shown().body.boilTimeMin).toBe(90);
    editor.shown().actions.edit((body) => ({ ...body, name: "Still typing" }), "now");
    await editor.settle();
    expect(editor.shown().body).toMatchObject({ name: "Still typing", boilTimeMin: 90 });
  });
});

describe("RecipeEditor conflict notice from the page load", () => {
  const notice = renderToStaticMarkup(<>{TEXT.conflictNotice}</>);
  const pageConflict = { version: 0, body: withBoil(45) };

  it("shows the page-load conflict only while the row is still at the page-load version", async () => {
    world.loadRecipe.mockResolvedValue(found(1, withBoil(60)));
    expect(await openEditor(pageConflict).settle()).toContain(notice);
    expect(world.loadConflictRevision).not.toHaveBeenCalled();
  });

  it("drops the page-load conflict when the newest revision does not belong to the fresh version", async () => {
    world.loadRecipe.mockResolvedValue(found(4, withBoil(90)));
    world.loadConflictRevision.mockResolvedValue({ version: 0, body: withBoil(45) });
    const html = await openEditor(pageConflict).settle();
    expect(editable(html)).toBe(true);
    expect(world.loadConflictRevision).toHaveBeenCalledTimes(1);
    expect(html).not.toContain(notice);
  });

  it("shows the conflict of the fresh version", async () => {
    world.loadRecipe.mockResolvedValue(found(4, withBoil(90)));
    world.loadConflictRevision.mockResolvedValue({ version: 3, body: withBoil(75) });
    expect(await openEditor(pageConflict).settle()).toContain(notice);
  });
});

describe("RecipeEditor with the reading view opens the newest version", () => {
  function openReading() {
    const view = mount(RecipeEditor, { ...props(), ui: "2" as const });
    const settle = async () => {
      for (let i = 0; i < 12; i += 1) {
        view.render();
        view.flushEffects();
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      const tree = view.render();
      return withRealHooks(() => renderToStaticMarkup(tree));
    };
    const reading = () => find(view.render(), RecipeReading)!.props as ComponentProps<typeof RecipeReading>;
    const editing = () => find(view.render(), RecipeView)!.props as ComponentProps<typeof RecipeView>;
    return { settle, reading, editing };
  }

  it("paints the page row read-only, then shows, edits and saves the loaded row", async () => {
    let answer: (loaded: LoadedRecipe) => void = () => undefined;
    world.loadRecipe.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const editor = openReading();
    await editor.settle();
    expect(editor.reading()).toMatchObject({ readOnly: true, body: { boilTimeMin: 60 } });
    expect(await editor.reading().run.start()).toEqual({ ok: false, reason: "failed" });

    answer(found(2, withBoil(90)));
    await editor.settle();
    expect(editor.reading()).toMatchObject({ readOnly: false, body: { boilTimeMin: 90 } });

    editor.reading().onEdit();
    editor.editing().actions.edit((body) => ({ ...body, name: "Renamed" }), "now");
    await editor.settle();
    await outbox.send("recipe", recipeId);
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({ expectedVersion: 2, overwriteReason: null, body: { name: "Renamed", boilTimeMin: 90 } });
  });

  it("reads the row again when the page is restored from the back/forward cache", async () => {
    world.loadRecipe.mockResolvedValue(found(1, withBoil(60)));
    const editor = openReading();
    await editor.settle();
    world.loadRecipe.mockResolvedValue(found(2, withBoil(75)));
    pageShow(true);
    expect(editor.reading().readOnly).toBe(true);
    await editor.settle();
    expect(editor.reading()).toMatchObject({ readOnly: false, body: { boilTimeMin: 75 } });
  });

  it("shows the load error instead of the page row when the read fails", async () => {
    world.loadRecipe.mockResolvedValue({ status: "failed" });
    const html = await openReading().settle();
    expect(html).toContain(renderToStaticMarkup(<>{TEXT.loadFailed}</>));
    expect(html).not.toContain("recipe-ground");
  });
});
