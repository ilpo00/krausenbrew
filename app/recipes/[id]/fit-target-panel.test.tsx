import { fermentables, hops, yeasts } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import { newRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import { addLine, newLine, type Line } from "../../../lib/recipe/edit";
import { fitToTarget, targetError } from "../../../lib/recipe/fit-target";
import { UNREACHABLE } from "../../../lib/recipe/workbench";
import { hooksOver, mount, unmount } from "./hooks-harness";
import { FitTargetPreview } from "./fit-target-panel";
import { TEXT } from "./messages";

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));

function body(withHops = true): RecipeBody {
  const malt = newLine({ type: "fermentable", ...fermentables[0] }, "f1", 60);
  const hop = newLine({ type: "hop", ...hops[0] }, "h1", 60);
  const yeast = newLine({ type: "yeast", ...yeasts[0] }, "y1", 60);
  let next: RecipeBody = { ...newRecipeBody("Pale ale"), equipmentProfileId: "e1" };
  next = addLine(next, "fermentables", { ...malt, massKg: 5 } as Line);
  if (withHops) next = addLine(next, "hops", { ...hop, massG: 30, use: "boil", timeMin: 60 } as Line);
  return addLine(next, "yeasts", yeast);
}

type Props = Parameters<typeof FitTargetPreview>[0];

function props(over: Partial<Props> = {}): Props {
  return {
    body: body(),
    equipment: PRESET,
    target: "ibu",
    text: "45",
    onTarget: () => undefined,
    onText: () => undefined,
    onApply: () => undefined,
    onCancel: () => undefined,
    ...over,
  };
}

const render = (over: Partial<Props> = {}) => renderToStaticMarkup(<FitTargetPreview {...props(over)} />);

const applyButton = (html: string) => html.match(/<button[^>]*>Apply<\/button>/)![0];

describe("fit to target panel", () => {
  it("lists the changed line and the target now and after in one status region", () => {
    const html = render();
    const outcome = fitToTarget(body(), PRESET, "ibu", "45");
    if (outcome.status !== "ok") throw new Error("expected ok");
    expect(html).toContain(`Cascade: ${outcome.lines[0].now} to ${outcome.lines[0].after}`);
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toContain(`${outcome.targetNow} IBU now, ${outcome.targetAfter} IBU after.`);
    expect(applyButton(html)).not.toContain("aria-disabled");
    expect(html).toContain('id="fit-target-title" tabindex="-1"');
  });

  it.each(["", "abc", "500"])("shows the range error and a disabled Apply for %j", (text) => {
    const html = render({ text });
    expect(html).toContain(targetError("ibu"));
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="fit-target-error"');
    expect(applyButton(html)).toContain('aria-disabled="true"');
    expect(applyButton(html)).toContain('aria-describedby="fit-target-error"');
    expect(html.match(/role="status"/g)).toHaveLength(1);
  });

  it("does not call onApply from a disabled Apply", () => {
    const onApply = vi.fn();
    const view = mount(FitTargetPreview, props({ text: "abc", onApply }));
    const clicked = clickApply(view.render());
    expect(clicked).toBe(true);
    expect(onApply).not.toHaveBeenCalled();
    unmount();
  });

  it("explains a recipe with no hops in the status region and offers no Apply", () => {
    const html = render({ body: body(false), text: "30" });
    expect(html).toContain(UNREACHABLE.ibu);
    expect(applyButton(html)).toContain('aria-disabled="true"');
    expect(applyButton(html)).toContain('aria-describedby="fit-target-status"');
    expect(html.match(/role="status"/g)).toHaveLength(1);
  });

  it("explains a recipe with no malt weight for a gravity target", () => {
    const empty = { ...body(), fermentables: body().fermentables.map((line) => ({ ...line, massKg: 0 })) };
    const html = render({ body: empty, target: "og", text: "1.050" });
    expect(html).toContain(UNREACHABLE.og);
    expect(applyButton(html)).toContain('aria-disabled="true"');
  });

  it("says nothing changes when the recipe already fits", () => {
    const fitted = fitToTarget(body(), PRESET, "ibu", "45");
    if (fitted.status !== "ok") throw new Error("expected ok");
    const html = render({ body: fitted.update(body()) });
    expect(html).toContain(TEXT.fitTargetNoChange);
    expect(html).not.toContain("fit-target-lines");
    expect(applyButton(html)).toContain('aria-disabled="true"');
  });

  it("passes the fitted update to onApply", () => {
    const onApply = vi.fn();
    const view = mount(FitTargetPreview, props({ onApply }));
    clickApply(view.render());
    expect(onApply).toHaveBeenCalledTimes(1);
    const update = onApply.mock.calls[0][0] as (body: RecipeBody) => RecipeBody;
    expect(update(body()).hops[0].massG).not.toBe(30);
    unmount();
  });

  it("cancels on Escape and on Cancel", () => {
    const onCancel = vi.fn();
    const view = mount(FitTargetPreview, props({ onCancel }));
    const tree = view.render();
    const preventDefault = vi.fn();
    (findProps(tree, (p) => typeof p.onKeyDown === "function")!.onKeyDown as (e: unknown) => void)({ key: "Escape", preventDefault });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(preventDefault).toHaveBeenCalled();
    (findProps(tree, (p) => p.children === "Cancel")!.onClick as () => void)();
    expect(onCancel).toHaveBeenCalledTimes(2);
    unmount();
  });

  it("focuses its heading when it opens", () => {
    const view = mount(FitTargetPreview, props());
    view.render();
    const focus = vi.fn();
    (view.slot(0) as { current: unknown }).current = { focus };
    view.flushEffects();
    expect(focus).toHaveBeenCalledTimes(1);
    unmount();
  });
});

type Node = { props?: Record<string, unknown> } | null;

function findProps(node: unknown, match: (props: Record<string, unknown>) => boolean): Record<string, unknown> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findProps(child, match);
      if (hit) return hit;
    }
    return null;
  }
  const element = node as Node;
  if (typeof element !== "object" || element === null || !element.props) return null;
  if (match(element.props)) return element.props;
  return findProps(element.props.children, match);
}

function clickApply(tree: unknown): boolean {
  const apply = findProps(tree, (p) => p.children === TEXT.fitTargetApply);
  (apply!.onClick as () => void)();
  return true;
}
