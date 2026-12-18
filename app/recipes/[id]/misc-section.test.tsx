import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MISC_MAX_LINES, newRecipeBody, type MiscLine, type RecipeBody } from "../../../lib/recipe/body";
import { updateMiscLine } from "../../../lib/recipe/misc";
import { parseLimited, parseWhole } from "../../../lib/recipe/fields";
import { TEXT } from "./messages";
import { MiscSection, createMiscActions, miscAddId, miscNameId, type MiscActions } from "./misc-section";

const NOOP: MiscActions = { add: () => undefined, remove: () => undefined };
const lines = (count: number, patch: Partial<MiscLine> = {}): MiscLine[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `m${i}`,
    name: `Item ${i}`,
    amount: 1 + i,
    unit: "g",
    stage: "boil",
    timeMin: 10,
    notes: "",
    ...patch,
  }));
const bodyWith = (misc: MiscLine[]): RecipeBody => ({ ...newRecipeBody("x"), misc });
const render = (body: RecipeBody) => renderToStaticMarkup(<MiscSection body={body} edit={() => undefined} actions={NOOP} />);
const button = (html: string, id: string) => html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))![0];

describe("misc section", () => {
  it("renders the heading and Add button with no lines when empty", () => {
    const html = render(newRecipeBody("x"));
    expect(html).toContain(">Misc</h2>");
    expect(html).toContain(`>${TEXT.miscAdd}</button>`);
    expect(html).not.toContain("<li");
    expect(button(html, miscAddId)).not.toContain("aria-disabled");
  });

  it("renders labelled fields and a Remove button named for the line", () => {
    const html = render(bodyWith(lines(2)));
    for (const label of ["Name", "Amount", "Unit", "Stage", "Notes"]) {
      expect(html.match(new RegExp(`>${label}</label>`, "g"))).toHaveLength(2);
    }
    expect(html).toContain('aria-labelledby="m0-title m0-amount-label"');
    expect(html).toContain('aria-label="Remove Item 1"');
    expect(html).not.toContain(">g</span>");
    expect(html).toContain("They appear on the brew-day steps and the shopping list.");
  });

  it("shows Time for mash and boil lines and not for the others", () => {
    for (const stage of ["mash", "boil"] as const) {
      expect(render(bodyWith(lines(1, { stage })))).toContain(">Time (optional)</label>");
    }
    for (const stage of ["whirlpool", "fermentation", "packaging"] as const) {
      expect(render(bodyWith(lines(1, { stage, timeMin: null })))).not.toContain("Time (optional)");
    }
  });

  it("disables Add with a stated reason at the limit only", () => {
    const full = render(bodyWith(lines(MISC_MAX_LINES)));
    expect(button(full, miscAddId)).toContain('aria-disabled="true"');
    expect(button(full, miscAddId)).toContain('aria-describedby="misc-add-reason"');
    expect(full).toContain(TEXT.miscMax);
    const room = render(bodyWith(lines(MISC_MAX_LINES - 1)));
    expect(button(room, miscAddId)).not.toContain("aria-disabled");
    expect(room).not.toContain(TEXT.miscMax);
  });

  it("rejects an invalid amount and a fractional time with the range message", () => {
    for (const text of ["0", "-1", "1001", "abc", ""]) {
      expect(parseWhole(text, "miscAmount").ok).toBe(false);
    }
    expect(parseWhole("1000", "miscAmount")).toEqual({ ok: true, value: 1000 });
    expect(parseWhole("301", "miscTimeMin")).toEqual({ ok: false, error: expect.stringContaining("from 0 to 300\u00a0min") });
    expect(parseWhole("1.5", "miscTimeMin")).toEqual({ ok: false, error: "Enter a whole number of minutes from 0 to 300." });
    expect(parseWhole("400", "miscTimeMin")).toEqual({ ok: false, error: expect.stringContaining("Enter a number from 0 to 300") });
  });
});

describe("misc actions", () => {
  function harness(initial: RecipeBody) {
    let body = initial;
    const focus: string[] = [];
    const modes: string[] = [];
    const edit = (update: (current: RecipeBody) => RecipeBody, mode: string) => {
      const next = update(body);
      if (next === body) return false;
      body = next;
      modes.push(mode);
      return true;
    };
    const actions = createMiscActions(edit, (id) => focus.push(id), () => "fresh");
    return { actions, focus, modes, edit, body: () => body };
  }

  it("adds a line, focuses its name field, and renders that id", () => {
    const h = harness(newRecipeBody("x"));
    h.actions.add();
    expect(h.body().misc).toEqual([
      { id: "fresh", name: "New addition", amount: 1, unit: "g", stage: "boil", timeMin: null, notes: "" },
    ]);
    expect(h.focus).toEqual([miscNameId("fresh")]);
    expect(h.modes).toEqual(["now"]);
    expect(render(h.body())).toContain('id="fresh-name"');
  });

  it("removes a line and focuses Add", () => {
    const h = harness(bodyWith(lines(2)));
    h.actions.remove("m0");
    expect(h.body().misc!.map((l) => l.id)).toEqual(["m1"]);
    expect(h.focus).toEqual([miscAddId]);
    expect(render(h.body())).toContain(`id="${miscAddId}"`);
  });

  it("applies name, amount, unit and stage edits to the body", () => {
    let body = bodyWith(lines(1));
    body = updateMiscLine(body, "m0", { name: "Salt" });
    body = updateMiscLine(body, "m0", { amount: 3 });
    body = updateMiscLine(body, "m0", { unit: "tsp" });
    body = updateMiscLine(body, "m0", { stage: "packaging" });
    expect(body.misc![0]).toMatchObject({ name: "Salt", amount: 3, unit: "tsp", stage: "packaging", timeMin: null });
  });

  it("does not move focus when nothing changes", () => {
    const h = harness(newRecipeBody("x"));
    h.actions.remove("zz");
    expect(h.focus).toEqual([]);
    const full = harness(bodyWith(lines(MISC_MAX_LINES)));
    full.actions.add();
    expect(full.focus).toEqual([]);
  });
});

describe("misc amount field", () => {
  it("fills a raw float amount rounded to 1 dp without editing the body", () => {
    let edits = 0;
    const html = renderToStaticMarkup(
      <MiscSection body={bodyWith(lines(1, { amount: 0.28997861320378865 }))} edit={() => void (edits += 1)} actions={NOOP} />,
    );
    expect(html.match(/<input[^>]*id="m0-amount"[^>]*>/)![0]).toContain('value="0.3"');
    expect(edits).toBe(0);
  });

  it("stages typed input exactly", () => {
    expect(parseLimited("0.123", "miscAmount")).toEqual({ ok: true, value: 0.123 });
  });
});
