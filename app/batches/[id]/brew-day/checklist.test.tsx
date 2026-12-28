import { starters } from "@krausenbrew/catalog";
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EQUIPMENT, WATER, recipe } from "../../../../lib/batch/fixture";
import { generateSteps } from "../../../../lib/batch/brew-day";
import { buildBatchBody } from "../../../../lib/batch/snapshot";
import { starterToBody } from "../../../../lib/recipe/starter";
import { Checklist } from "./checklist";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const base = recipe();
const body = (ticked?: string[]) => {
  const next = buildBatchBody({
    recipeId: "r1",
    recipe: { ...base, water: { ...base.water, mashSalts: { ...base.water.mashSalts, gypsum: 3 } } },
    equipment: EQUIPMENT,
    waterProfiles: WATER,
  })!;
  return ticked ? { ...next, ticked } : next;
};

function findAll(node: ReactNode, match: (element: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) return node.flatMap((child) => findAll(child, match));
  if (typeof node !== "object" || node === null || !("props" in node)) return [];
  const element = node as ReactElement<Record<string, unknown>>;
  const own = match(element) ? [element] : [];
  return [...own, ...findAll(element.props.children as ReactNode, match)];
}

const html = (ticked?: string[]) => renderToStaticMarkup(<Checklist body={body(ticked)} batchId="b1" onToggle={() => undefined} onGrainTemperature={() => undefined} onChangeBody={() => undefined} />);

describe("Checklist", () => {
  it("renders every step as a checkbox with a visible label", () => {
    const b = body();
    const steps = generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot);
    const markup = html();
    expect(markup.match(/type="checkbox"/g)).toHaveLength(steps.length);
    expect(markup.match(/<label[^>]*><input type="checkbox"/g)).toHaveLength(steps.length);
    for (const step of steps) expect(markup).toContain(step.title.replace("&", "&amp;"));
  });

  it("calls the tick action with the step id and the new state", () => {
    const onToggle = vi.fn();
    const tree = Checklist({ body: body(), batchId: "b1", onToggle, onGrainTemperature: () => undefined, onChangeBody: () => undefined });
    const boxes = findAll(tree, (element) => element.type === "input");
    (boxes[2].props.onChange as (event: { target: { checked: boolean } }) => void)({ target: { checked: true } });
    expect(onToggle).toHaveBeenCalledExactlyOnceWith("mash", true);
  });

  it("shows ticked ids as checked and ignores ids that are no longer steps", () => {
    const markup = html(["mash", "gone-step"]);
    expect(markup.match(/checked=""/g)).toHaveLength(1);
    expect(markup).toContain("1 of");
    expect(markup).not.toContain("gone-step");
  });

  it("shows nothing as ticked for a batch saved without ticks", () => {
    expect(html()).not.toContain('checked=""');
  });

  it("lists the dry hop of the Citra starter before its warm finish", () => {
    const citra = starters.find((starter) => starter.slug === "citra-pale-ale")!;
    const next = buildBatchBody({ recipeId: "r1", recipe: { ...starterToBody(citra), equipmentProfileId: base.equipmentProfileId }, equipment: EQUIPMENT, waterProfiles: WATER })!;
    const text = renderToStaticMarkup(<Checklist body={next} batchId="b1" onToggle={() => undefined} onGrainTemperature={() => undefined} onChangeBody={() => undefined} />);
    expect(text.indexOf("Primary: ")).toBeLessThan(text.indexOf("Dry hop: "));
    expect(text.indexOf("Dry hop: ")).toBeLessThan(text.indexOf("Warm finish: "));
  });

  it("has no timer, countdown or time element", () => {
    const markup = html();
    expect(markup).not.toMatch(/role="timer"|<time/);
    expect(markup).not.toMatch(/countdown|timer/i);
  });

  it("joins every number to its unit with a non-breaking space", () => {
    const text = html().replace(/<[^>]+>/g, " ");
    expect(text).not.toMatch(/\d (L|g|min|°C|SG)\b/);
    expect(text).toMatch(/\d (L|g|min|°C|SG)/);
  });

  it("links the OG step to the readings on the batch page", () => {
    expect(html()).toContain('href="/batches/b1#readings-title"');
  });
});
