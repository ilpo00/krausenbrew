import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hooksOver, mount, unmount } from "../../recipes/[id]/hooks-harness";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { TAP_TITLE_ID, TapSection, type TapActions } from "./tap-section";

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

type NodeProps = { id?: string; children?: ReactNode; onClick?: () => Promise<void>; onChange?: (event: { target: { value: string } }) => void };

function find(node: ReactNode, match: (element: ReactElement<NodeProps>) => boolean): ReactElement<NodeProps> | null {
  if (Array.isArray(node)) return node.reduce<ReactElement<NodeProps> | null>((found, child) => found ?? find(child, match), null);
  if (!isValidElement<NodeProps>(node)) return null;
  return match(node) ? node : find(node.props.children, match);
}

const text = (node: ReactNode): string =>
  Array.isArray(node) ? node.map(text).join("") : isValidElement<NodeProps>(node) ? text(node.props.children) : typeof node === "string" ? node : "";

const button = (tree: ReactNode, label: string) => find(tree, (el) => el.type === "button" && text(el.props.children) === label);

function setup(initialSlot: 1 | 2 | null, actions: Partial<TapActions> = {}) {
  const tap: TapActions = { put: vi.fn(async () => true), takeOff: vi.fn(async () => true), ...actions };
  const view = mount(TapSection, { initialSlot, actions: tap });
  return { tap, view, tree: () => view.render() };
}

describe("TapSection", () => {
  it("puts the chosen tap and shows the result in the single status region", async () => {
    const { tap, view, tree } = setup(null);
    expect(button(tree(), "Take off tap 1")).toBeNull();
    find(tree(), (el) => el.props.id === "tap-choice")!.props.onChange!({ target: { value: "2" } });
    await button(tree(), "Put on tap")!.props.onClick!();
    expect(tap.put).toHaveBeenCalledWith(2);
    const html = renderToStaticMarkup(view.render());
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toMatch(/role="status"[^>]*>Put on tap 2\.</);
    expect(html).toContain("This beer is on tap 2.");
    expect(html).toContain("Take off tap 2");
  });

  it("shows a failure in the single status region and keeps the control", async () => {
    const { tap, view, tree } = setup(null, { put: vi.fn(async () => false) });
    await button(tree(), "Put on tap")!.props.onClick!();
    expect(tap.put).toHaveBeenCalledWith(1);
    const html = renderToStaticMarkup(view.render());
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toMatch(/role="status"[^>]*>Couldn&#x27;t change the tap\. Give it another go\.</);
    expect(html).toMatch(/<button[^>]*>Put on tap<\/button>/);
    expect(html).not.toContain("Take off tap");
  });

  it("takes the beer off its tap and moves focus to the Tap heading", async () => {
    const focus = vi.fn();
    vi.stubGlobal("document", { getElementById: vi.fn((id: string) => (id === TAP_TITLE_ID ? { focus } : null)) });
    const { tap, view, tree } = setup(2);
    view.flushEffects();
    expect(renderToStaticMarkup(view.render())).toContain("This beer is on tap 2.");
    await button(tree(), "Take off tap 2")!.props.onClick!();
    expect(tap.takeOff).toHaveBeenCalledWith(2);
    const html = renderToStaticMarkup(view.render());
    expect(html).not.toContain("Take off tap");
    expect(html).toMatch(/role="status"[^>]*>Taken off tap 2\.</);
    expect(focus).not.toHaveBeenCalled();
    view.flushEffects();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(html).toMatch(new RegExp(`<h2 id="${TAP_TITLE_ID}" tabindex="-1"`));
  });

  it("keeps the Take off button and does not move focus when taking off fails", async () => {
    const focus = vi.fn();
    vi.stubGlobal("document", { getElementById: () => ({ focus }) });
    const { view, tree } = setup(1, { takeOff: vi.fn(async () => false) });
    view.flushEffects();
    await button(tree(), "Take off tap 1")!.props.onClick!();
    view.render();
    view.flushEffects();
    expect(focus).not.toHaveBeenCalled();
    expect(renderToStaticMarkup(view.render())).toContain("Take off tap 1");
  });
});
