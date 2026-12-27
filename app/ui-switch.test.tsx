import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hooksOver, mount, unmount } from "./recipes/[id]/hooks-harness";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

type Input = ReactElement<{
  checked: boolean;
  onChange: (event: { target: { checked: boolean } }) => void;
  ref: { current: unknown };
}>;

let UiSwitch: typeof import("./ui-switch").UiSwitch;

function setup(initial: "1" | "2", protocol: string) {
  const written: string[] = [];
  vi.stubGlobal("location", { protocol });
  vi.stubGlobal("document", {
    set cookie(value: string) {
      written.push(value);
    },
  });
  const props = { initial };
  const view = mount(UiSwitch, props);
  const input = () => (view.render() as ReactElement<{ children: [Input, string] }>).props.children[0];
  const choose = (checked: boolean) => input().props.onChange({ target: { checked } });
  const details = { open: false };
  const focus = vi.fn();
  const commit = (next = props.initial) => {
    props.initial = next;
    input().props.ref.current = { closest: (selector: string) => (selector === "details" ? details : null), focus };
    view.flushEffects();
  };
  return { written, input, choose, commit, details, focus };
}

describe("New look switch", () => {
  beforeEach(async () => {
    vi.resetModules();
    ({ UiSwitch } = await import("./ui-switch"));
  });

  afterEach(() => {
    unmount();
    vi.unstubAllGlobals();
    router.refresh.mockClear();
  });

  it.each([
    ["on http", "http:", ""],
    ["with Secure on https", "https:", "; Secure"],
  ])("writes the ui cookie and refreshes in both directions %s", (_label, protocol, secure) => {
    const { written, input, choose } = setup("1", protocol);
    expect(input().props.checked).toBe(false);

    choose(true);
    expect(input().props.checked).toBe(true);
    expect(router.refresh).toHaveBeenCalledTimes(1);

    choose(false);
    expect(input().props.checked).toBe(false);
    expect(router.refresh).toHaveBeenCalledTimes(2);

    expect(written).toEqual([
      `ui=2; Path=/; Max-Age=31536000; SameSite=Lax${secure}`,
      `ui=1; Path=/; Max-Age=31536000; SameSite=Lax${secure}`,
    ]);
  });

  it.each(["1", "2"] as const)("leaves focus and the disclosure alone on a first mount with ui=%s", (initial) => {
    const { commit, details, focus } = setup(initial, "http:");
    commit();
    expect(focus).not.toHaveBeenCalled();
    expect(details.open).toBe(false);
  });

  it.each([
    ["1", "2"],
    ["2", "1"],
  ] as const)("opens the disclosure and takes focus when remounted after a toggle from %s to %s", (from, to) => {
    const before = setup(from, "http:");
    before.commit();
    before.choose(to === "2");
    before.commit();
    expect(before.focus).not.toHaveBeenCalled();

    const after = setup(to, "http:");
    after.commit();
    expect(after.details.open).toBe(true);
    expect(after.focus).toHaveBeenCalledTimes(1);

    const later = setup(to, "http:");
    later.commit();
    expect(later.focus).not.toHaveBeenCalled();
  });

  it("leaves no focus request behind when the toggled switch stays mounted", () => {
    const footer = setup("1", "http:");
    footer.commit();
    footer.choose(true);
    footer.commit("2");
    expect(footer.focus).toHaveBeenCalledTimes(1);

    const later = setup("2", "http:");
    later.commit();
    expect(later.focus).not.toHaveBeenCalled();
    expect(later.details.open).toBe(false);
  });
});
