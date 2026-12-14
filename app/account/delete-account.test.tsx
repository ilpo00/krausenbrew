import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hooksOver, mount, unmount } from "../recipes/[id]/hooks-harness";

type Outcome = { error: { message: string } | null } | "throw" | "hang";

const world = vi.hoisted(() => ({
  log: [] as string[],
  outcome: { error: null } as { error: { message: string } | null } | "throw" | "hang",
  database: "success" as "success" | "error" | "blocked" | "throw",
  signOut: "ok" as "ok" | "error" | "throw",
  finish: undefined as undefined | ((result: { error: null }) => void),
}));

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: (path: string) => void world.log.push(`push ${path}`), refresh: () => void world.log.push("refresh") }),
}));
vi.mock("../../lib/supabase/browser", () => ({
  createClient: () => ({
    rpc: (name: string) => ({
      abortSignal: () => {
        world.log.push(`rpc ${name}`);
        if (world.outcome === "throw") return Promise.reject(new TypeError("Failed to fetch"));
        if (world.outcome === "hang") return new Promise((resolve) => (world.finish = resolve));
        return Promise.resolve(world.outcome);
      },
    }),
    auth: {
      signOut: async ({ scope }: { scope: string }) => {
        world.log.push(`sign out ${scope}`);
        if (world.signOut === "throw") throw new TypeError("Failed to fetch");
        return { error: world.signOut === "error" ? { message: "boom" } : null };
      },
    },
  }),
}));

import { DeleteAccount } from "./delete-account";

type Element = ReactElement<Record<string, unknown> & { children?: ReactNode; ref?: { current: unknown } }>;

function elements(node: ReactNode, type: string): Element[] {
  if (Array.isArray(node)) return node.flatMap((child) => elements(child, type));
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Element;
  return [...(element.type === type ? [element] : []), ...elements(element.props.children, type)];
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const unescape = (html: string) => html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"');

function account() {
  const view = mount(DeleteAccount, { userId: "u1" });
  let tree: ReactNode;
  const render = () => {
    tree = view.render();
    view.flushEffects();
    return tree;
  };
  const dialog = () => elements(render(), "dialog")[0];
  const button = (label: string) =>
    elements(render(), "button").find((element) => element.props.children === label)!;
  const confirmButton = () => elements(dialog(), "button")[1];
  const input = () => elements(dialog(), "input")[0];
  const click = async (element: Element) => {
    (element.props.onClick as () => void)();
    await settle();
    render();
  };
  const opener = () => button("Delete account");
  const open = async () => {
    opener().props.ref!.current = { focus: () => void world.log.push("focus Delete account") };
    await click(opener());
  };
  const type = (value: string) => {
    (input().props.onChange as (event: unknown) => void)({ target: { value } });
    render();
  };
  const escape = () => {
    (dialog().props.onKeyDown as (event: unknown) => void)({
      key: "Escape",
      shiftKey: false,
      preventDefault: () => {},
      currentTarget: { querySelectorAll: () => [] },
    });
    render();
  };
  const nativeCancel = () => {
    (dialog().props.onCancel as (event: unknown) => void)({ preventDefault: () => {} });
    render();
  };
  const html = () => unescape(renderToStaticMarkup(<>{render()}</>));
  render();
  return { open, type, escape, nativeCancel, click, button, confirmButton, input, dialog, html };
}

beforeEach(() => {
  Object.assign(world, { log: [], outcome: { error: null }, database: "success", signOut: "ok", finish: undefined });
  vi.stubGlobal("document", { activeElement: null });
  vi.stubGlobal("indexedDB", {
    deleteDatabase: (name: string) => {
      world.log.push(`delete database ${name}`);
      if (world.database === "throw") throw new Error("SecurityError");
      const request: Record<string, (() => void) | undefined> = {};
      queueMicrotask(() => request[`on${world.database}`]?.());
      return request;
    },
  });
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

describe("Delete account dialog", () => {
  it("names what is removed, says it cannot be undone and suggests Download my data", async () => {
    const view = account();
    expect(view.html()).not.toContain("<dialog");
    await view.open();
    const html = view.html();
    expect(html).toMatch(/<dialog[^>]*role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="delete-account-title"/);
    for (const removed of [
      "Your account",
      "your sign-in",
      "recipes",
      "batches",
      "readings",
      "taps",
      "equipment profiles",
      "water profiles",
      "your own ingredients and styles",
    ]) {
      expect(html).toContain(removed);
    }
    expect(html).toContain("This cannot be undone.");
    expect(html).toContain("Download my data first");
    expect(html).toMatch(/<label[^>]*for="delete-account-word"[^>]*>Type <strong>delete<\/strong> to confirm<\/label>/);
    expect(html).toMatch(/<input[^>]*autoCapitalize="none"[^>]*autoCorrect="off"[^>]*spellCheck="false"/i);
  });

  it.each(["", "Delete", "DELETE", "delete "])("keeps Delete my account disabled for %j", async (value) => {
    const view = account();
    await view.open();
    view.type(value);
    expect(view.confirmButton().props["aria-disabled"]).toBe(true);
    expect(view.confirmButton().props["aria-describedby"]).toBe("delete-account-instruction");
    await view.click(view.confirmButton());
    expect(world.log).toEqual([]);
  });

  it("enables Delete my account for the word delete", async () => {
    const view = account();
    await view.open();
    view.type("delete");
    expect(view.confirmButton().props["aria-disabled"]).toBeUndefined();
  });

  it.each([
    ["Cancel", (view: ReturnType<typeof account>) => view.click(view.button("Cancel"))],
    ["Escape", async (view: ReturnType<typeof account>) => view.escape()],
    ["the native cancel event", async (view: ReturnType<typeof account>) => view.nativeCancel()],
  ])("closes on %s, clears the field and returns focus without deleting", async (_label, dismiss) => {
    const view = account();
    await view.open();
    view.type("delete");
    await dismiss(view);
    expect(view.html()).not.toContain("<dialog");
    expect(world.log).toEqual(["focus Delete account"]);
    await view.open();
    expect(view.input().props.value).toBe("");
  });

  it("deletes once and cannot be dismissed while the call is running", async () => {
    world.outcome = "hang";
    const view = account();
    await view.open();
    view.type("delete");
    const confirm = view.confirmButton();
    await view.click(confirm);
    await view.click(confirm);
    await view.click(view.confirmButton());
    await view.click(view.button("Cancel"));
    view.escape();
    view.nativeCancel();
    const reopened: string[] = [];
    (view.dialog().props.onClose as (event: unknown) => void)({
      currentTarget: { open: false, showModal: () => void reopened.push("showModal") },
    });
    expect(reopened).toEqual(["showModal"]);
    expect(view.html()).toContain("<dialog");
    expect(view.button("Cancel").props["aria-disabled"]).toBe(true);
    expect(view.confirmButton().props["aria-disabled"]).toBe(true);
    expect(world.log).toEqual(["rpc delete_account"]);
    world.finish!({ error: null });
    await settle();
  });

  it.each<[string, Outcome]>([
    ["returns an error", { error: { message: "boom" } }],
    ["throws", "throw"],
  ])("stays open with an alert and touches nothing else when delete_account %s", async (_label, outcome) => {
    world.outcome = outcome;
    const view = account();
    await view.open();
    view.type("delete");
    await view.click(view.confirmButton());
    expect(view.html()).toMatch(/<p role="alert"[^>]*>Couldn't delete your account\. Try again\.<\/p>/);
    expect(world.log).toEqual(["rpc delete_account"]);
    expect(view.confirmButton().props["aria-disabled"]).toBeUndefined();

    world.outcome = { error: null };
    await view.click(view.confirmButton());
    expect(world.log.slice(1, 3)).toEqual(["rpc delete_account", "delete database krausenbrew-drafts-u1"]);
  });

  it("deletes the drafts database, signs out locally, then goes to / and refreshes", async () => {
    const view = account();
    await view.open();
    view.type("delete");
    await view.click(view.confirmButton());
    expect(world.log).toEqual([
      "rpc delete_account",
      "delete database krausenbrew-drafts-u1",
      "sign out local",
      "push /",
      "refresh",
    ]);
  });

  it.each([
    ["the drafts delete fails", { database: "error" }],
    ["the drafts delete is blocked", { database: "blocked" }],
    ["the drafts delete throws", { database: "throw" }],
    ["sign-out returns an error", { signOut: "error" }],
    ["sign-out throws", { signOut: "throw" }],
  ] as const)("still goes to / with no alert when %s", async (_label, failure) => {
    Object.assign(world, failure);
    const view = account();
    await view.open();
    view.type("delete");
    await view.click(view.confirmButton());
    expect(world.log.slice(-3)).toEqual(["sign out local", "push /", "refresh"]);
    expect(view.html()).not.toContain('role="alert"');
  });
});
