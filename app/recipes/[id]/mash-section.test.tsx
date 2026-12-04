import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MASH_STEPS_MAX, newRecipeBody, type MashStepLine, type RecipeBody } from "../../../lib/recipe/body";
import { NBSP } from "../../../lib/recipe/fields";
import { TEXT } from "./messages";
import { MashSection, createMashActions, mashAddId, mashTemperatureId, type MashActions } from "./mash-section";

const NOOP: MashActions = { add: () => undefined, remove: () => undefined, move: () => undefined };
const steps = (count: number): MashStepLine[] =>
  Array.from({ length: count }, (_, i) => ({ id: `s${i}`, temperatureC: 60 + i, timeMin: i === 0 ? 30 : null }));
const bodyWith = (count: number): RecipeBody => ({ ...newRecipeBody("x"), mashSteps: steps(count) });
const render = (body: RecipeBody) =>
  renderToStaticMarkup(<MashSection body={body} edit={() => undefined} actions={NOOP} />);
const button = (html: string, id: string) => html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))![0];

describe("mash section", () => {
  it("lists steps with labelled temperature and optional time fields and visible units", () => {
    const html = render(bodyWith(2));
    expect(html).toContain(">Mash steps</h2>");
    expect(html).toContain(">Step 1</strong>");
    expect(html).toContain(">Step 2</strong>");
    expect(html.match(/>Temperature<\/label>/g)).toHaveLength(2);
    expect(html.match(/>Time \(optional\)<\/label>/g)).toHaveLength(2);
    expect(html.match(/>°C<\/span>/g)).toHaveLength(2);
    expect(html.match(/>min<\/span>/g)).toHaveLength(2);
    expect(html).toContain('aria-labelledby="s0-name s0-temperature-label"');
    expect(html).toContain(`60${NBSP}°C · 30${NBSP}min`);
    expect(html).toContain(`>61${NBSP}°C<`);
    expect(html).toContain('aria-label="Move Step 1 up"');
    expect(html).toContain('aria-label="Remove Step 2"');
  });

  it("disables Remove with a stated reason on the last remaining step", () => {
    const html = render(bodyWith(1));
    expect(button(html, "s0-remove")).toContain('aria-disabled="true"');
    expect(button(html, "s0-remove")).toContain('aria-describedby="mash-remove-reason"');
    expect(html).toContain(`id="mash-remove-reason" class="`);
    expect(html).toContain(TEXT.mashLast);
    expect(button(html, "s0-up")).toContain('aria-disabled="true"');
    expect(button(html, "s0-down")).toContain('aria-disabled="true"');
  });

  it("enables Remove and the inner move buttons when there is room", () => {
    const html = render(bodyWith(3));
    expect(button(html, "s0-remove")).not.toContain("aria-disabled");
    expect(html).not.toContain(TEXT.mashLast);
    expect(button(html, "s0-up")).toContain('aria-disabled="true"');
    expect(button(html, "s1-up")).not.toContain("aria-disabled");
    expect(button(html, "s1-down")).not.toContain("aria-disabled");
    expect(button(html, "s2-down")).toContain('aria-disabled="true"');
    expect(html).toContain(TEXT.mashFirst);
    expect(html).toContain(TEXT.mashFinal);
  });

  it("disables Add step with a reason at the limit only", () => {
    const full = render(bodyWith(MASH_STEPS_MAX));
    expect(button(full, mashAddId)).toContain('aria-disabled="true"');
    expect(button(full, mashAddId)).toContain('aria-describedby="mash-add-reason"');
    expect(full).toContain(TEXT.mashMax);
    const room = render(bodyWith(MASH_STEPS_MAX - 1));
    expect(button(room, mashAddId)).not.toContain("aria-disabled");
    expect(room).not.toContain(TEXT.mashMax);
  });

  it("shows the default step for a body without mashSteps", () => {
    const legacy: Partial<RecipeBody> = { ...newRecipeBody("x") };
    delete legacy.mashSteps;
    expect(render(legacy as RecipeBody)).toContain(`66${NBSP}°C`);
  });
});

describe("mash focus", () => {
  function harness(initial: RecipeBody) {
    let body = initial;
    const focus: string[] = [];
    const edit = (update: (current: RecipeBody) => RecipeBody) => {
      const next = update(body);
      if (next === body) return false;
      body = next;
      return true;
    };
    const actions = createMashActions(edit, (id) => focus.push(id), () => "fresh");
    return { actions, focus, body: () => body };
  }

  it("focuses the new step's temperature field after add, and renders that id", () => {
    const h = harness(bodyWith(2));
    h.actions.add();
    expect(h.focus).toEqual([mashTemperatureId("fresh")]);
    expect(render(h.body())).toContain('id="fresh-temperature"');
  });

  it("focuses Add step after remove, and renders that id", () => {
    const h = harness(bodyWith(2));
    h.actions.remove("s0");
    expect(h.focus).toEqual([mashAddId]);
    expect(render(h.body())).toContain(`id="${mashAddId}"`);
  });

  it("focuses the moved step's same direction button after move", () => {
    const h = harness(bodyWith(3));
    h.actions.move("s1", -1, "up");
    h.actions.move("s1", 1, "down");
    expect(h.focus).toEqual(["s1-up", "s1-down"]);
  });

  it("does not move focus when the action changes nothing", () => {
    const h = harness(bodyWith(1));
    h.actions.remove("s0");
    h.actions.move("s0", -1, "up");
    expect(h.focus).toEqual([]);
    const full = harness(bodyWith(MASH_STEPS_MAX));
    full.actions.add();
    expect(full.focus).toEqual([]);
  });
});
