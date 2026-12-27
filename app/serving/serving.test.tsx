import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hooksOver, mount, unmount } from "../recipes/[id]/hooks-harness";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import type { TapBeer } from "../../lib/tap/repository";

const server = vi.hoisted(() => ({ user: { id: "u1" } as { id: string } | null }));
const taps = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
vi.mock("next/link", () => ({ default: ({ href, className, children }: { href: string; className?: string; children: ReactNode }) => <a href={href} className={className}>{children}</a> }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  },
}));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: server.user } }) } }),
}));
vi.mock("../../lib/supabase/browser", () => ({ createClient: () => ({}) }));
vi.mock("../ui-v2", () => ({ isV2: async () => false }));
vi.mock("../../lib/tap/repository", () => ({ listTaps: taps.list }));

import ServingPage from "./page";
import { startRefresh, REFRESH_MS } from "./refresh";
import { ServingScreen } from "./serving-screen";
import { DISPLAY_ID, EXIT_ID, ServingView } from "./serving-view";

const beer = (slot: 1 | 2, patch: Partial<TapBeer> = {}): TapBeer => ({
  slot,
  batchId: `b${slot}`,
  name: slot === 1 ? "Harbour Pale" : "Night Shift Stout",
  styleName: slot === 1 ? "American Pale Ale" : "Oatmeal Stout",
  abv: slot === 1 ? 5.24 : 6.8,
  ibu: slot === 1 ? 38.4 : 31,
  ebc: slot === 1 ? 12 : 80,
  og: 1.052,
  fg: 1.011,
  brewDate: "2026-12-01",
  taste: { bitterness: 4, roast: 1 },
  ...patch,
});

const noop = () => undefined;
const view = (beers: TapBeer[], extra: { display?: boolean; failed?: boolean } = {}) =>
  renderToStaticMarkup(<ServingView beers={beers} display={extra.display ?? false} failed={extra.failed ?? false} onDisplay={noop} onExit={noop} />);

type Listener = () => void;

function fakeEnvironment() {
  const listeners = new Map<string, Set<Listener>>();
  const target = {
    addEventListener: vi.fn((type: string, listener: Listener) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(listener)),
    removeEventListener: vi.fn((type: string, listener: Listener) => void listeners.get(type)?.delete(listener)),
  };
  const fire = (type: string) => listeners.get(type)?.forEach((listener) => listener());
  const focused: string[] = [];
  const doc = {
    ...target,
    visibilityState: "visible",
    body: { dataset: {} as Record<string, string | undefined> },
    getElementById: (id: string) => ({ focus: () => focused.push(id) }),
  };
  const sentinels: { release: ReturnType<typeof vi.fn>; fireRelease: () => void }[] = [];
  const request = vi.fn(async () => {
    const releaseListeners: Listener[] = [];
    const sentinel = {
      release: vi.fn(async () => undefined),
      addEventListener: (_: string, listener: Listener) => releaseListeners.push(listener),
      fireRelease: () => releaseListeners.forEach((listener) => listener()),
    };
    sentinels.push(sentinel);
    return sentinel;
  });
  vi.stubGlobal("navigator", { wakeLock: { request } });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", { ...target, addEventListener: (type: string, listener: Listener) => doc.addEventListener(`window:${type}`, listener), removeEventListener: (type: string, listener: Listener) => doc.removeEventListener(`window:${type}`, listener) });
  return { doc, request, sentinels, focused, fireWindow: (type: string) => fire(`window:${type}`), fireDocument: fire, listeners };
}

beforeEach(() => {
  taps.list.mockReset();
  server.user = { id: "u1" };
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

type NodeProps = { id?: string; children?: ReactNode; onClick?: () => void };

function find(node: ReactNode, id: string): ReactElement<NodeProps> | null {
  if (Array.isArray(node)) return node.reduce<ReactElement<NodeProps> | null>((found, child) => found ?? find(child, id), null);
  if (!isValidElement<NodeProps>(node)) return null;
  if (typeof node.type === "function" && node.type === ServingView) return find((node.type as (props: unknown) => ReactNode)(node.props), id);
  return node.props.id === id ? node : find(node.props.children, id);
}

describe("/serving beers", () => {
  it("renders one beer with every figure, the colour swatch and five taste scales", () => {
    const html = view([beer(1)]);
    expect(html).toContain(">Harbour Pale</h2>");
    expect(html).toContain("American Pale Ale");
    expect(html).toContain("<dt>ABV</dt><dd>5.2%</dd>");
    expect(html).toContain("<dt>IBU</dt><dd>38</dd>");
    expect(html).toMatch(/<dt>EBC<\/dt><dd[^>]*><span[^>]*aria-hidden="true" style="background:#[0-9A-F]{6}"><\/span>12\.0<\/dd>/);
    expect(html).toContain("<dt>OG</dt><dd>1.052</dd>");
    expect(html).toContain("<dt>FG</dt><dd>1.011</dd>");
    expect(html).toContain('<time dateTime="2026-12-01">1 Dec 2026</time>');
    for (const label of ["Bitterness", "Sweetness", "Body", "Fruitiness", "Roast"]) expect(html).toContain(`<span>${label}</span>`);
    expect(html).toContain('aria-label="4 of 5"');
    expect(html).toContain('aria-label="1 of 5"');
    expect(html.match(/>Not set</g)).toHaveLength(3);
    expect(html).toContain('data-count="1"');
    expect(html.match(/<li class="[^"]*beer/g)).toHaveLength(1);
    expect(html).not.toContain("Nothing is on tap");
  });

  it("renders two beers side by side with no placeholder for an empty tap", () => {
    const html = view([beer(1), beer(2)]);
    expect(html.match(/<li class="[^"]*beer/g)).toHaveLength(2);
    expect(html).toContain('data-count="2"');
    expect(html.indexOf("Harbour Pale")).toBeLessThan(html.indexOf("Night Shift Stout"));
    const css = readFileSync(new URL("./serving.module.css", import.meta.url), "utf8");
    expect(css.match(/\.beers \{([^}]*)\}/)?.[1]).toContain("grid-auto-flow: column;");
    expect(view([beer(2)])).not.toMatch(/tap 1|Tap 1/);
    expect(view([beer(2)]).match(/<li class="[^"]*beer/g)).toHaveLength(1);
  });

  it("shows unset taste as unset, with no control, and no brew date as such", () => {
    const html = view([beer(1, { taste: {}, brewDate: null, styleName: null })]);
    expect(html.match(/>Not set</g)).toHaveLength(5);
    expect(html).not.toContain('role="img"');
    expect(html).toContain("No brew date");
    expect(html).not.toContain("American Pale Ale");
  });

  it("sizes the beer name at 48 px or more and the rest at 24 px or more", () => {
    const css = readFileSync(new URL("./serving.module.css", import.meta.url), "utf8");
    expect(css.match(/\.screen \{[^}]*font-size: ([\d.]+)rem/)?.[1]).toBe("1.5");
    expect(Number(css.match(/\.name \{[^}]*font-size: ([\d.]+)rem/)?.[1]) * 16).toBeGreaterThanOrEqual(48);
    expect(css).not.toMatch(/font-size: (0\.|1rem|1\.[0-4])/);
  });
});

describe("/serving page", () => {
  it("shows the empty state with a link to finished batches when no beer is on tap", () => {
    const html = view([]);
    expect(html).toContain("Nothing is on tap.");
    expect(html).toMatch(/<a href="\/batches\/finished"[^>]*>Finished batches<\/a>/);
    expect(html).not.toContain("<li");
  });

  it("redirects to sign-in when signed out", async () => {
    server.user = null;
    await expect(ServingPage()).rejects.toThrow("NEXT_REDIRECT /sign-in");
    expect(taps.list).not.toHaveBeenCalled();
  });

  it("loads the taps for a signed-in user", async () => {
    taps.list.mockResolvedValue([beer(1)]);
    const element = (await ServingPage()) as ReactElement<{ initial: TapBeer[] }>;
    expect(element.type).toBe(ServingScreen);
    expect(element.props.initial).toEqual([beer(1)]);
  });
});

describe("Display mode", () => {
  it("removes every button, link and nav control except the return control, which restores them", () => {
    const env = fakeEnvironment();
    const screen = mount(ServingScreen, { initial: [] as TapBeer[] });
    const normal = () => renderToStaticMarkup(screen.render());
    screen.render();
    screen.flushEffects();
    expect(normal()).toContain(`id="${DISPLAY_ID}"`);
    expect(normal()).toContain("<a ");
    expect(env.doc.body.dataset.display).toBe("false");

    find(screen.render(), DISPLAY_ID)!.props.onClick!();
    const display = normal();
    screen.flushEffects();
    expect(display.match(/<button/g)).toHaveLength(1);
    expect(display).toContain(`id="${EXIT_ID}"`);
    expect(display).toMatch(/<button[^>]*aria-label="Exit display mode"/);
    expect(display).not.toMatch(/<a |<nav|<h1|role="alert"/);
    expect(env.doc.body.dataset.display).toBe("true");
    expect(env.focused.at(-1)).toBe(EXIT_ID);

    find(screen.render(), EXIT_ID)!.props.onClick!();
    const restored = normal();
    screen.flushEffects();
    expect(restored).toContain(`id="${DISPLAY_ID}"`);
    expect(restored).toContain("<a ");
    expect(env.doc.body.dataset.display).toBe("false");
    expect(env.focused.at(-1)).toBe(DISPLAY_ID);
  });

  it("hides the app nav while on and shows no refresh alert", () => {
    const css = readFileSync(new URL("../base.css", import.meta.url), "utf8");
    expect(css).toMatch(/body\[data-display="true"\] > nav \{\s*display: none;/);
    expect(view([beer(1)], { display: true, failed: true })).not.toContain("role=\"alert\"");
    expect(view([beer(1)], { failed: true }).match(/role="alert"/g)).toHaveLength(1);
  });
});

describe("wake lock", () => {
  it("requests the lock on the page and again on visibilitychange to visible", async () => {
    const env = fakeEnvironment();
    const screen = mount(ServingScreen, { initial: [beer(1)] });
    screen.render();
    screen.flushEffects();
    await settle();
    expect(env.request).toHaveBeenCalledTimes(1);

    env.sentinels[0].fireRelease();
    env.doc.visibilityState = "hidden";
    env.fireDocument("visibilitychange");
    await settle();
    expect(env.request).toHaveBeenCalledTimes(1);

    env.doc.visibilityState = "visible";
    env.fireDocument("visibilitychange");
    await settle();
    expect(env.request).toHaveBeenCalledTimes(2);
  });
});

describe("refresh", () => {
  it("refetches on window focus and every 60 seconds, and stops on unmount", async () => {
    vi.useFakeTimers();
    const env = fakeEnvironment();
    const load = vi.fn(async () => undefined);
    const stop = startRefresh(load, window);
    expect(REFRESH_MS).toBe(60_000);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(1);
    env.fireWindow("focus");
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(load).toHaveBeenCalledTimes(4);

    stop();
    expect(vi.getTimerCount()).toBe(0);
    env.fireWindow("focus");
    await vi.advanceTimersByTimeAsync(180_000);
    expect(load).toHaveBeenCalledTimes(4);
    expect(env.listeners.get("window:focus")?.size ?? 0).toBe(0);
  });

  it("does not start a second fetch while one is running", async () => {
    vi.useFakeTimers();
    const env = fakeEnvironment();
    let finish: () => void = noop;
    const load = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    startRefresh(load, window);
    env.fireWindow("focus");
    env.fireWindow("focus");
    expect(load).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    env.fireWindow("focus");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("shows the new taps after a refetch and keeps the last good beers when one fails", async () => {
    vi.useFakeTimers();
    const env = fakeEnvironment();
    const screen = mount(ServingScreen, { initial: [beer(1)] });
    const html = () => renderToStaticMarkup(screen.render());
    screen.render();
    screen.flushEffects();

    taps.list.mockResolvedValueOnce([beer(1), beer(2)]);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(html()).toContain("Night Shift Stout");
    expect(html()).not.toContain('role="alert"');

    taps.list.mockResolvedValueOnce(null);
    env.fireWindow("focus");
    await vi.advanceTimersByTimeAsync(0);
    const failed = html();
    expect(failed).toContain("Harbour Pale");
    expect(failed).toContain("Night Shift Stout");
    expect(failed.match(/role="alert"/g)).toHaveLength(1);

    taps.list.mockResolvedValueOnce([beer(2)]);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    const recovered = html();
    expect(recovered).not.toContain("Harbour Pale");
    expect(recovered).not.toContain('role="alert"');
    expect(taps.list).toHaveBeenCalledTimes(3);
  });
});
