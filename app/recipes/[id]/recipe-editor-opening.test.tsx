import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import type { LockState } from "../../../lib/outbox/doc-lock";
import { hooksOver, mount, unmount } from "./hooks-harness";
import { TEXT } from "./messages";
import { RecipeEditor } from "./recipe-editor";

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, replace: () => undefined }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const lock = vi.hoisted(() => ({ listeners: [] as Array<(state: string) => void> }));
const outbox = vi.hoisted(() => ({
  open: vi.fn(),
  commit: vi.fn(async () => undefined),
  body: null as unknown,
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
    conflict: () => null,
    commit: outbox.commit,
    endSession: () => undefined,
    release: async () => true,
  }),
}));
vi.mock("./open-recipe", () => ({ openRecipe: async () => ({ status: "ready", body: outbox.body }) }));
vi.mock("../../../lib/outbox/persist", () => ({ requestPersistentStorage: () => undefined }));

const serverBody = newRecipeBody("Server name");
const props = (server: { version: number; body: RecipeBody } | null) => ({
  userId: "u",
  recipeId: "r",
  server,
  styleOptions: [],
  equipment: [],
  waterProfiles: [],
  ingredients: [],
  batches: [],
  conflict: null,
});

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54421");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubGlobal("document", { addEventListener: () => undefined, removeEventListener: () => undefined, visibilityState: "visible", getElementById: () => null });
  vi.stubGlobal("window", { addEventListener: () => undefined, removeEventListener: () => undefined });
  lock.listeners = [];
  outbox.commit.mockClear();
  outbox.body = newRecipeBody("Outbox name");
});

afterEach(() => {
  unmount();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const VIEW_REGIONS = 1;
const statusRegions = (html: string) => html.match(/role="status"/g)?.length ?? 0;

describe("RecipeEditor while the lock is acquiring", () => {
  it("paints the server recipe name and view, not only the opening text", () => {
    const html = renderToStaticMarkup(<RecipeEditor {...props({ version: 1, body: serverBody })} />);
    expect(html).toMatch(/<h1[^>]*>Server name<\/h1>/);
    expect(html).toContain("<fieldset");
    expect(html).not.toContain(TEXT.opening);
  });

  it("is not editable: the frame is disabled, nothing is announced and nothing is committed", () => {
    const html = renderToStaticMarkup(<RecipeEditor {...props({ version: 1, body: serverBody })} />);
    expect(html).toMatch(/<fieldset[^>]*disabled/);
    expect(html).not.toContain(TEXT.lockedNotice);
    expect(html).not.toContain(TEXT.saved);
    expect(statusRegions(html)).toBe(VIEW_REGIONS);
    expect(outbox.commit).not.toHaveBeenCalled();
  });

  it("still shows the opening text when there is no server row", () => {
    const html = renderToStaticMarkup(<RecipeEditor {...props(null)} />);
    expect(html).toContain(TEXT.opening);
    expect(html).not.toContain("<h1");
  });
});

describe("RecipeEditor once the lock is held", () => {
  const settle = async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  };

  it("becomes editable with the outbox body and one Saved status", async () => {
    const view = mount(RecipeEditor, props({ version: 1, body: serverBody }));
    view.render();
    view.flushEffects();
    lock.listeners.forEach((listener) => listener("held" satisfies LockState));
    view.render();
    view.flushEffects();
    await settle();
    const html = renderToStaticMarkup(view.render());
    expect(html).toMatch(/<h1[^>]*>Outbox name<\/h1>/);
    expect(html).not.toMatch(/<fieldset[^>]*disabled/);
    expect(statusRegions(html)).toBe(VIEW_REGIONS + 1);
    expect(html.split(TEXT.saved)).toHaveLength(2);
  });

  it("shows the server recipe, disabled, between the lock being held and the outbox opening", () => {
    const view = mount(RecipeEditor, props({ version: 1, body: serverBody }));
    view.render();
    view.flushEffects();
    lock.listeners.forEach((listener) => listener("held" satisfies LockState));
    const html = renderToStaticMarkup(view.render());
    expect(html).toMatch(/<h1[^>]*>Server name<\/h1>/);
    expect(html).toMatch(/<fieldset[^>]*disabled/);
    expect(html).not.toContain(TEXT.saved);
    expect(statusRegions(html)).toBe(VIEW_REGIONS);
  });

  it("still ends on the opening text when there is no server row and no outbox draft yet", () => {
    const view = mount(RecipeEditor, props(null));
    view.render();
    view.flushEffects();
    lock.listeners.forEach((listener) => listener("held" satisfies LockState));
    expect(renderToStaticMarkup(view.render())).toContain(TEXT.opening);
  });
});
