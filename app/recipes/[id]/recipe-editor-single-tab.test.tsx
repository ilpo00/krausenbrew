import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newRecipeBody } from "../../../lib/recipe/body";
import { createDocLock, type DocLock, type DocLockOptions } from "../../../lib/outbox/doc-lock";
import { fakeChannels, fakeLocks } from "../../../lib/outbox/doc-lock.fakes";
import { hooksOver, mount, unmount } from "./hooks-harness";
import { TEXT } from "./messages";
import { RecipeEditor } from "./recipe-editor";

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, replace: () => undefined }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const world = vi.hoisted(() => ({
  locks: null as unknown,
  createChannel: null as unknown,
  created: [] as Array<{ release(): void }>,
  body: null as unknown,
}));

vi.mock("../../../lib/outbox/doc-lock", async (original) => {
  const real = await original<typeof import("../../../lib/outbox/doc-lock")>();
  return {
    ...real,
    createDocLock: (table: string, id: string, options: DocLockOptions = {}) => {
      const lock = real.createDocLock(table, id, { ...options, locks: world.locks as never, createChannel: world.createChannel as never });
      world.created.push(lock);
      return lock;
    },
  };
});
vi.mock("../../../lib/outbox/browser", () => ({
  getOutbox: () => ({
    subscribe: () => () => undefined,
    status: () => ({ status: "synced", reason: null, localStoreFailed: false }),
    conflict: () => null,
    commit: async () => undefined,
    endSession: () => undefined,
    release: async () => true,
  }),
}));
vi.mock("./open-recipe", () => ({ openRecipe: async () => ({ status: "ready", body: world.body }) }));
vi.mock("../../../lib/outbox/persist", () => ({ requestPersistentStorage: () => undefined }));

const NOTICE = "Open in another tab";
const props = {
  userId: "u",
  recipeId: "single-tab",
  server: { version: 1, body: newRecipeBody("Server name") },
  styleOptions: [],
  equipment: [],
  waterProfiles: [],
  ingredients: [],
  batches: [],
  conflict: null,
};

const pageEvents = new Map<string, Array<() => void>>();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54421");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  pageEvents.clear();
  vi.stubGlobal("document", { addEventListener: () => undefined, removeEventListener: () => undefined, visibilityState: "visible", getElementById: () => null });
  vi.stubGlobal("window", {
    addEventListener: (type: string, listener: () => void) => pageEvents.set(type, [...(pageEvents.get(type) ?? []), listener]),
    removeEventListener: (type: string, listener: () => void) => pageEvents.set(type, (pageEvents.get(type) ?? []).filter((other) => other !== listener)),
  });
  world.locks = fakeLocks();
  world.createChannel = fakeChannels();
  world.created = [];
  world.body = newRecipeBody("Outbox name");
});

afterEach(() => {
  unmount();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function watch(view: ReturnType<typeof mount<typeof props, ReturnType<typeof RecipeEditor>>>, untilMs: number) {
  const seen: string[] = [];
  for (let at = 0; at <= untilMs; at += 25) {
    view.flushEffects();
    seen.push(renderToStaticMarkup(view.render()));
    await wait(25);
  }
  view.flushEffects();
  seen.push(renderToStaticMarkup(view.render()));
  return seen;
}

describe("RecipeEditor in a single tab", () => {
  it("never shows the other-tab notice after a reload, and ends editable with Brew this enabled", async () => {
    const previous = createDocLock("recipe", props.recipeId);
    await wait(20);
    expect(previous.state()).toBe("held");
    pageEvents.get("pagehide")?.forEach((listener) => listener());
    setTimeout(() => previous.release(), 150);

    const view = mount(RecipeEditor, props);
    const seen = await watch(view, 400);

    expect(seen.some((html) => html.includes(NOTICE))).toBe(false);
    const last = seen[seen.length - 1];
    expect(last).not.toMatch(/<fieldset[^>]*disabled/);
    expect(last).not.toContain(TEXT.brewReadOnly);
  });

  it("never shows the notice when the tab navigates away and back", async () => {
    const first = mount(RecipeEditor, props);
    await watch(first, 100);
    pageEvents.get("pagehide")?.forEach((listener) => listener());
    world.created.forEach((lock) => lock.release());

    const second = mount(RecipeEditor, props);
    const seen = await watch(second, 300);

    expect(seen.some((html) => html.includes(NOTICE))).toBe(false);
    expect(seen[seen.length - 1]).not.toContain(TEXT.brewReadOnly);
  });

  it("returns a blocked tab to editable, with the notice gone and no countdown, when the holder disappears", async () => {
    const holder = createDocLock("recipe", props.recipeId);
    await wait(20);
    const view = mount(RecipeEditor, props);
    const blocked = await watch(view, 100);
    expect(blocked[blocked.length - 1]).toContain(NOTICE);

    holder.release();
    const after = await watch(view, 200);
    const last = after[after.length - 1];
    expect(last).not.toContain(NOTICE);
    expect(last).not.toMatch(/<fieldset[^>]*disabled/);
    expect(last).not.toMatch(/\d+\s*(s|sec|seconds)\b/);
  });
});

export type { DocLock };
