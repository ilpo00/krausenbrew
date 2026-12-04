import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FERMENTATION_STEPS_MAX, newRecipeBody, type FermentationStep, type RecipeBody } from "../../../lib/recipe/body";
import { NBSP, parseLimited, parseWhole } from "../../../lib/recipe/fields";
import {
  FermentationSection,
  createFermentationActions,
  fermentationAddId,
  fermentationNameId,
  type FermentationActions,
} from "./fermentation-section";
import { TEXT } from "./messages";

const NOOP: FermentationActions = { add: () => undefined, remove: () => undefined, move: () => undefined };
const steps = (count: number): FermentationStep[] =>
  Array.from({ length: count }, (_, i) => ({ id: `s${i}`, name: `Step ${i + 1}`, temperatureC: 18 + i, days: 5 + i }));
const bodyWith = (count: number): RecipeBody => ({ ...newRecipeBody("x"), fermentationSteps: steps(count) });
const render = (body: RecipeBody) =>
  renderToStaticMarkup(<FermentationSection body={body} edit={() => undefined} actions={NOOP} />);
const button = (html: string, id: string) => html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))![0];

describe("fermentation section", () => {
  it("lists steps with labelled name, temperature and days fields", () => {
    const html = render(bodyWith(2));
    expect(html).toContain(">Fermentation</h2>");
    expect(html.match(/>Name<\/label>/g)).toHaveLength(2);
    expect(html.match(/>Temperature<\/label>/g)).toHaveLength(2);
    expect(html.match(/>°C<\/span>/g)).toHaveLength(2);
    expect(html.match(/>days<\/span>/g)).toHaveLength(2);
    expect(html).toContain('inputMode="numeric"');
    expect(html.match(/>Days<\/label>/g)).toHaveLength(2);
    expect(html).toContain(`18${NBSP}°C · 5${NBSP}days`);
    expect(html).toContain('aria-label="Move Step 1 up"');
    expect(html).toContain('aria-label="Remove Step 2"');
    expect(html).toContain("Fermentation steps are saved with the recipe.");
  });

  it("shows the empty state and no Remove buttons for an empty or missing list", () => {
    const empty = render(bodyWith(0));
    expect(empty).toContain("No fermentation steps yet.");
    expect(empty).not.toContain(">Remove<");
    expect(render(newRecipeBody("x"))).toContain("No fermentation steps yet.");
  });

  it("never disables Remove, even on the only step", () => {
    const html = render(bodyWith(1));
    expect(button(html, "s0-remove")).not.toContain("aria-disabled");
  });

  it("disables Up on the first and Down on the last step with reasons", () => {
    const html = render(bodyWith(3));
    expect(button(html, "s0-up")).toContain('aria-disabled="true"');
    expect(button(html, "s0-up")).toContain('aria-describedby="s0-up-reason"');
    expect(button(html, "s1-up")).not.toContain("aria-disabled");
    expect(button(html, "s1-down")).not.toContain("aria-disabled");
    expect(button(html, "s2-down")).toContain('aria-disabled="true"');
    expect(html).toContain(TEXT.fermentationFirst);
    expect(html).toContain(TEXT.fermentationFinal);
  });

  it("disables Add step with a reason at the limit only", () => {
    const full = render(bodyWith(FERMENTATION_STEPS_MAX));
    expect(button(full, fermentationAddId)).toContain('aria-disabled="true"');
    expect(button(full, fermentationAddId)).toContain('aria-describedby="fermentation-add-reason"');
    expect(full).toContain(TEXT.fermentationMax);
    const room = render(bodyWith(FERMENTATION_STEPS_MAX - 1));
    expect(button(room, fermentationAddId)).not.toContain("aria-disabled");
    expect(room).not.toContain(TEXT.fermentationMax);
  });

  it("rejects a temperature of 41 and days of 2.5 with the limit message", () => {
    expect(parseLimited("41", "fermentationTemperatureC")).toEqual({
      ok: false,
      error: `Enter a number from 0 to 40${NBSP}°C.`,
    });
    expect(parseLimited("40", "fermentationTemperatureC")).toEqual({ ok: true, value: 40 });
    expect(parseWhole("2.5", "fermentationDays")).toEqual({
      ok: false,
      error: "Enter a whole number of days from 1 to 365.",
    });
    expect(parseWhole("366", "fermentationDays").ok).toBe(false);
  });
});

describe("fermentation focus", () => {
  function harness(initial: RecipeBody) {
    let body = initial;
    const focus: string[] = [];
    const edit = (update: (current: RecipeBody) => RecipeBody) => {
      const next = update(body);
      if (next === body) return false;
      body = next;
      return true;
    };
    const actions = createFermentationActions(edit, (id) => focus.push(id), () => "fresh");
    return { actions, focus, body: () => body };
  }

  it("focuses the new step's Name field after add, and renders that id and Primary, 20 C, 7 days", () => {
    const h = harness(bodyWith(2));
    h.actions.add();
    expect(h.focus).toEqual([fermentationNameId("fresh")]);
    const html = render(h.body());
    expect(html).toContain('id="fresh-name"');
    expect(html).toContain(`20${NBSP}°C · 7${NBSP}days`);
  });

  it("focuses Add step after remove, and renders that id", () => {
    const h = harness(bodyWith(1));
    h.actions.remove("s0");
    expect(h.focus).toEqual([fermentationAddId]);
    expect(render(h.body())).toContain(`id="${fermentationAddId}"`);
  });

  it("focuses the moved step's same direction button after move", () => {
    const h = harness(bodyWith(3));
    h.actions.move("s1", -1, "up");
    h.actions.move("s1", 1, "down");
    expect(h.focus).toEqual(["s1-up", "s1-down"]);
  });

  it("does not move focus when nothing changes", () => {
    const h = harness(bodyWith(1));
    h.actions.remove("nope");
    h.actions.move("s0", -1, "up");
    expect(h.focus).toEqual([]);
    const full = harness(bodyWith(FERMENTATION_STEPS_MAX));
    full.actions.add();
    expect(full.focus).toEqual([]);
  });
});
