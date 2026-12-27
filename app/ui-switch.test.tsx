import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hooksOver, mount, unmount } from "./recipes/[id]/hooks-harness";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { UiSwitch } from "./ui-switch";

type Input = ReactElement<{ checked: boolean; onChange: (event: { target: { checked: boolean } }) => void }>;

function setup(initial: "1" | "2", protocol: string) {
  const written: string[] = [];
  vi.stubGlobal("location", { protocol });
  vi.stubGlobal("document", {
    set cookie(value: string) {
      written.push(value);
    },
  });
  const view = mount(UiSwitch, { initial });
  const input = () => (view.render() as ReactElement<{ children: [Input, string] }>).props.children[0];
  const choose = (checked: boolean) => input().props.onChange({ target: { checked } });
  return { written, input, choose };
}

describe("New look switch", () => {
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
});
