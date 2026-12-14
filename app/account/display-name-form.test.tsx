import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hooksOver, mount, unmount } from "../recipes/[id]/hooks-harness";

const world = vi.hoisted(() => ({
  calls: [] as unknown[],
  refreshes: 0,
  answer: (() => Promise.resolve({ error: null })) as () => Promise<{ error: { message: string } | null }>,
}));

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => void world.refreshes++ }) }));
vi.mock("../../lib/supabase/browser", () => ({
  createClient: () => ({
    auth: {
      updateUser: (attributes: unknown) => {
        world.calls.push(attributes);
        return world.answer();
      },
    },
  }),
}));

import { DisplayNameForm } from "./display-name-form";

type Element = ReactElement<Record<string, unknown> & { children?: ReactNode }>;

function elements(node: ReactNode, type: string): Element[] {
  if (Array.isArray(node)) return node.flatMap((child) => elements(child, type));
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Element;
  return [...(element.type === type ? [element] : []), ...elements(element.props.children, type)];
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function form(initial = "") {
  const view = mount(DisplayNameForm, { initial });
  const input = () => elements(view.render(), "input")[0];
  const html = () => renderToStaticMarkup(<>{view.render()}</>).replaceAll("&#x27;", "'");
  const type = (value: string) => (input().props.onChange as (event: unknown) => void)({ target: { value } });
  const submit = async () => {
    void (elements(view.render(), "form")[0].props.onSubmit as (event: unknown) => Promise<void>)({ preventDefault: () => {} });
    await settle();
  };
  return { input, html, type, submit };
}

const SAVED = /<p role="status"[^>]*>Saved<\/p>/;

beforeEach(() => {
  world.calls = [];
  world.refreshes = 0;
  world.answer = () => Promise.resolve({ error: null });
});

afterEach(() => unmount());

describe("Display name", () => {
  it("is prefilled, limited to 40 characters and labelled", () => {
    const view = form("Ada");
    expect(view.input().props.value).toBe("Ada");
    expect(view.input().props.maxLength).toBe(40);
    expect(view.html()).toMatch(/<label for="display-name"[^>]*>Display name \(optional\)<\/label>/);
    expect(view.html()).toMatch(/<button type="submit"[^>]*>Save<\/button>/);
  });

  it("saves the trimmed name as display_name", async () => {
    const view = form();
    view.type("  Ada Lovelace  ");
    await view.submit();
    expect(world.calls).toEqual([{ data: { display_name: "Ada Lovelace" } }]);
  });

  it("saves an empty value to clear the name", async () => {
    const view = form("Ada");
    view.type("   ");
    await view.submit();
    expect(world.calls).toEqual([{ data: { display_name: "" } }]);
  });

  it("shows Saved only after the server accepts, then refreshes, and drops it on the next edit", async () => {
    let accept: () => void = () => {};
    world.answer = () => new Promise((resolve) => (accept = () => resolve({ error: null })));
    const view = form();
    view.type("Ada");
    await view.submit();
    await view.submit();
    expect(world.calls).toHaveLength(1);
    expect(view.html()).not.toContain("Saved");
    expect(world.refreshes).toBe(0);
    accept();
    await settle();
    expect(view.html()).toMatch(SAVED);
    expect(view.html().match(/role="status"/g)).toHaveLength(1);
    expect(world.refreshes).toBe(1);
    view.type("Ada L");
    expect(view.html()).not.toContain("Saved");
  });

  it("does not show Saved for a value edited while the save was running", async () => {
    let accept: () => void = () => {};
    world.answer = () => new Promise((resolve) => (accept = () => resolve({ error: null })));
    const view = form();
    view.type("Ada");
    await view.submit();
    view.type("Grace");
    accept();
    await settle();
    expect(view.html()).not.toContain("Saved");
  });

  it.each([
    ["an error", () => Promise.resolve({ error: { message: "boom" } })],
    ["a thrown request", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("shows an alert and keeps the typed text after %s", async (_label, answer) => {
    world.answer = answer;
    const view = form();
    view.type("Ada");
    await view.submit();
    expect(view.html()).toMatch(/<p role="alert"[^>]*>Couldn't save your name\. Try again\.<\/p>/);
    expect(view.input().props.value).toBe("Ada");
    expect(view.html()).not.toContain("Saved");
    expect(world.refreshes).toBe(0);
  });
});
