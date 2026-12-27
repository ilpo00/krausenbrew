import { readFileSync } from "node:fs";
import { hooksOver, mount, unmount } from "../recipes/[id]/hooks-harness";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TapBeer } from "../../lib/tap/repository";
import ServingPage from "./page";
import { REFRESH_MS } from "./refresh";
import { ServingScreen } from "./serving-screen";
import { DISPLAY_ID, EXIT_ID, TEXT } from "./serving-view";
import { ServingViewV2 } from "./serving-view-v2";

const ui = vi.hoisted(() => ({ v2: true }));
const taps = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
vi.mock("next/link", () => ({ default: ({ href, className, children }: { href: string; className?: string; children: ReactNode }) => <a href={href} className={className}>{children}</a> }));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));
vi.mock("../ui-v2", () => ({ isV2: async () => ui.v2 }));
vi.mock("../../lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) }));
vi.mock("../../lib/supabase/browser", () => ({ createClient: () => ({}) }));
vi.mock("../../lib/tap/repository", () => ({ listTaps: taps.list }));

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

const view = (beers: TapBeer[]) => renderToStaticMarkup(<ServingViewV2 beers={beers} display={false} failed={false} onDisplay={() => undefined} onExit={() => undefined} />);
const blocks = (html: string) => html.match(/<li class="[^"]*beer[^>]*>/g) ?? [];

type NodeProps = { id?: string; children?: ReactNode; onClick?: () => void };

function find(node: ReactNode, id: string): ReactElement<NodeProps> | null {
  if (Array.isArray(node)) return node.reduce<ReactElement<NodeProps> | null>((found, child) => found ?? find(child, id), null);
  if (!isValidElement<NodeProps>(node)) return null;
  if (node.type === ServingViewV2) return find((node.type as (props: unknown) => ReactNode)(node.props), id);
  return node.props.id === id ? node : find(node.props.children, id);
}

function fakeDocument() {
  const focused: string[] = [];
  const listeners = new Map<string, () => void>();
  const events = { addEventListener: (type: string, listener: () => void) => listeners.set(type, listener), removeEventListener: () => undefined };
  const doc = { ...events, visibilityState: "visible", body: { dataset: {} as Record<string, string | undefined> }, getElementById: (id: string) => ({ focus: () => focused.push(id) }) };
  vi.stubGlobal("navigator", {});
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", events);
  return { doc, focused };
}

beforeEach(() => {
  taps.list.mockReset();
  ui.v2 = true;
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("/serving version", () => {
  const page = async (v2: boolean) => {
    ui.v2 = v2;
    taps.list.mockResolvedValue([beer(1)]);
    const element = (await ServingPage()) as ReactElement<{ initial: TapBeer[]; v2: boolean }>;
    const screen = mount(ServingScreen, element.props);
    const html = renderToStaticMarkup(screen.render());
    unmount();
    return html;
  };

  it("renders the v2 view with the switch on and the v1 markup with it off", async () => {
    const v2 = await page(true);
    expect(v2).toMatch(/^<main><div/);
    expect(v2).toContain('data-beer="pale"');

    const v1 = await page(false);
    expect(v1).toMatch(/^<main class="[^"]*screen/);
    expect(v1).not.toContain("data-beer");
    expect(v1).toContain('aria-hidden="true" style="background:#');
  });
});

describe("/serving v2 beers", () => {
  it("shows every figure, five taste scales and the brewed date", () => {
    const html = view([beer(1)]);
    expect(html).toContain(">Harbour Pale</h2>");
    expect(html).toContain(">American Pale Ale</p>");
    for (const [label, value] of [["ABV", "5.2%"], ["IBU", "38"], ["EBC", "12.0"], ["OG", "1.052"], ["FG", "1.011"]]) {
      expect(html).toContain(`<dt>${label}</dt><dd>${value}</dd>`);
    }
    for (const label of ["Bitterness", "Sweetness", "Body", "Fruitiness", "Roast"]) expect(html).toContain(`<span>${label}</span>`);
    expect(html).toContain('aria-label="4 of 5"');
    expect(html).toContain('aria-label="1 of 5"');
    expect(html.match(/>Not set</g)).toHaveLength(3);
    expect(html).toContain('<time dateTime="2026-12-01">1 Dec 2026</time>');
    expect(blocks(html)).toHaveLength(1);
    expect(html).toContain('data-count="1"');
  });

  it("shows unset taste and no brew date as such, for two beers with no placeholder", () => {
    const html = view([beer(1, { taste: {}, brewDate: null }), beer(2, { taste: {}, brewDate: null })]);
    expect(html.match(/>Not set</g)).toHaveLength(10);
    expect(html).not.toContain('role="img"');
    expect(html.match(/No brew date/g)).toHaveLength(2);
    expect(blocks(html)).toHaveLength(2);
    expect(html).toContain('data-count="2"');
    expect(view([beer(2)])).not.toMatch(/tap 1/i);
    expect(blocks(view([beer(2)]))).toHaveLength(1);
  });

  it("grounds each block in its own beer colour, with no swatch", () => {
    const [pale, dark] = blocks(view([beer(1), beer(2)]));
    expect(pale).toContain('data-beer="pale"');
    expect(dark).toContain('data-beer="dark"');
    for (const block of [pale, dark]) expect(block).toMatch(/style="--v2-beer:#[0-9A-F]{6}"/);
    expect(view([beer(1)])).not.toMatch(/swatch|aria-hidden/);
  });

  it("uses only v2 colours, no card around a beer and the large beer sizes", () => {
    const css = readFileSync(new URL("./serving-v2.module.css", import.meta.url), "utf8");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|--serving-|--accent/);
    const block = css.match(/^\.beer \{([^}]*)\}/m)![1];
    expect(block).toContain("background: var(--v2-beer);");
    expect(block).toContain("color: var(--v2-on-beer);");
    expect(block).not.toMatch(/border|shadow|radius|opacity/);
    expect(css.match(/main > \.screen \{[^}]*font-size: ([\d.]+)rem/)?.[1]).toBe("1.5");
    expect(Number(css.match(/^\.name \{[^}]*font-size: ([\d.]+)rem/m)?.[1]) * 16).toBeGreaterThanOrEqual(48);
    expect(Number(css.match(/\.beers\[data-count="1"\] \.name \{[^}]*font-size: ([\d.]+)rem/)?.[1]) * 16).toBeGreaterThanOrEqual(72);
    expect(css).toMatch(/line-clamp: 2;/);
    expect(css).not.toMatch(/font-size: (0\.|1rem|1\.[0-4])/);
  });
});

describe("/serving v2 screen", () => {
  it("leaves only Exit in Display mode, moves focus and keeps the last beers when a refresh fails", async () => {
    vi.useFakeTimers();
    const env = fakeDocument();
    const screen = mount(ServingScreen, { initial: [beer(1)], v2: true });
    const html = () => renderToStaticMarkup(screen.render());
    screen.render();
    screen.flushEffects();

    taps.list.mockResolvedValueOnce(null);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(html()).toContain("Harbour Pale");
    expect(html().match(/role="alert"/g)).toHaveLength(1);
    expect(html()).toContain('data-beer="pale"');

    find(screen.render(), DISPLAY_ID)!.props.onClick!();
    const display = html();
    screen.flushEffects();
    expect(display.match(/<button/g)).toHaveLength(1);
    expect(display).toContain(`id="${EXIT_ID}"`);
    expect(display).not.toMatch(/<a |<h1|<header|role="alert"/);
    expect(env.doc.body.dataset.display).toBe("true");
    expect(env.focused.at(-1)).toBe(EXIT_ID);

    find(screen.render(), EXIT_ID)!.props.onClick!();
    const restored = html();
    screen.flushEffects();
    expect(restored).toContain(`id="${DISPLAY_ID}"`);
    expect(env.doc.body.dataset.display).toBe("false");
    expect(env.focused.at(-1)).toBe(DISPLAY_ID);
  });

  it("shows the empty state with the Finished batches link", () => {
    const html = view([]);
    expect(html).toContain(TEXT.empty);
    expect(html).toMatch(/<a href="\/batches\/finished"[^>]*>Finished batches<\/a>/);
    expect(html).not.toContain("<li");
  });
});
