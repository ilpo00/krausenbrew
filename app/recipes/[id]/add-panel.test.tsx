import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OwnIngredient } from "../../../lib/library/repository";
import { IngredientForm } from "../../library/ingredient-form";
import { AddPanel, AddPanelView } from "./add-panel";
import { mount, unmount } from "./hooks-harness";

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...(await import("./hooks-harness")).hooksOver(await original<typeof import("react")>()) }));

afterEach(unmount);

type Panel = Parameters<typeof AddPanel>[0];
type ViewProps = Parameters<typeof AddPanelView>[0];

const OWN_HOP: OwnIngredient = { id: "own-1", name: "Nelson Sauvin", kind: "hop", body: { alphaAcidPercent: 12 } };
const NOTHING = "Nothing matches. Try another word.";
const ADD = "Add it as your own ingredient";

function panelProps(over: Partial<Panel> = {}): Panel {
  return { kind: "hops", title: "Hops", type: "hop", ingredients: [], onPick: vi.fn(), onCancel: vi.fn(), ...over };
}

function viewProps(over: Partial<ViewProps> = {}): ViewProps {
  return { ...panelProps(), query: "", adding: false, onQuery: vi.fn(), onAdding: vi.fn(), onCreated: vi.fn(), ...over };
}

function html(props: ViewProps) {
  return renderToStaticMarkup(<AddPanelView {...props} />);
}

describe("AddPanel add as your own", () => {
  it("shows the button with the empty message when a non-empty query matches nothing", () => {
    const out = html(viewProps({ query: "zzzzqq" }));
    expect(out).toContain(NOTHING);
    expect(out).toContain(ADD);
  });

  it("shows the button after the results when there are matches, and none for an empty query", () => {
    const out = html(viewProps({ query: "cascade" }));
    expect(out).toContain("Enter picks the first");
    expect(out.indexOf("</ul>")).toBeLessThan(out.indexOf(ADD));
    expect(out.indexOf(ADD)).toBeLessThan(out.indexOf(">Cancel<"));
    expect(html(viewProps({ query: "" }))).not.toContain(ADD);
    expect(html(viewProps({ query: "   " }))).not.toContain(ADD);
  });

  it.each(["fermentable", "hop", "yeast"] as const)("opens the form for %s with the kind fixed and the name prefilled", (type) => {
    const out = html(viewProps({ type, query: "  zzzzqq ", adding: true }));
    expect(out).not.toContain("<select");
    expect(out).toContain(`Type: ${type[0].toUpperCase()}${type.slice(1)}`);
    expect(out).toContain('value="zzzzqq"');
    expect(out).not.toContain("Search");
    const numbers = [...out.matchAll(/<input[^>]*inputMode="decimal"[^>]*>|<input[^>]*inputmode="decimal"[^>]*>/g)];
    expect(numbers.length).toBeGreaterThan(0);
    for (const [input] of numbers) expect(input).toContain('value=""');
  });

  it("returns to the search from the form with Cancel and Escape without cancelling the picker", () => {
    const onAdding = vi.fn();
    const onCancel = vi.fn();
    const form = AddPanelView(viewProps({ adding: true, onAdding, onCancel, query: "zz" }));
    (form.props as { onCancel: () => void }).onCancel();
    expect(onAdding).toHaveBeenCalledWith(false);
    expect(onCancel).not.toHaveBeenCalled();
    expect(form.type).toBe(IngredientForm);
  });

  it("picks the created ingredient once, keeps it in the list and keeps the query on return", () => {
    const props = panelProps({ onPick: vi.fn() });
    const picker = mount(AddPanel, props);
    const view = () => picker.render().props as ViewProps;
    view().onQuery("nelson");
    expect(view().query).toBe("nelson");
    view().onAdding(true);
    expect(view().adding).toBe(true);
    view().onCreated(OWN_HOP);
    expect(props.onPick).toHaveBeenCalledTimes(1);
    expect(props.onPick).toHaveBeenCalledWith(OWN_HOP);
    expect(view().ingredients).toContain(OWN_HOP);
    view().onAdding(false);
    expect(view().query).toBe("nelson");
    expect(html({ ...view(), query: "nelson" })).toContain("Yours");
    expect(props.onCancel).not.toHaveBeenCalled();
  });

  it("focuses the search input when the form closes", () => {
    const picker = mount(AddPanel, panelProps());
    const view = () => picker.render().props as ViewProps;
    const focus = vi.fn();
    (view().inputRef as { current: unknown }).current = { focus };
    picker.flushEffects();
    expect(focus).toHaveBeenCalledTimes(1);
    view().onAdding(true);
    view();
    picker.flushEffects();
    expect(focus).toHaveBeenCalledTimes(1);
    view().onAdding(false);
    view();
    picker.flushEffects();
    expect(focus).toHaveBeenCalledTimes(2);
  });
});
