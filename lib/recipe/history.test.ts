import { describe, expect, it } from "vitest";
import { newRecipeBody, type RecipeBody } from "./body";
import type { Names } from "./compare";
import { MAX_STEPS, canRedo, canUndo, clear, createHistory, jump, record, redo, same, stepLabel, undo, type History } from "./history";

const NBSP = "\u00a0";
const names: Names = {
  style: (id) => id ?? "None",
  equipment: (id) => id ?? "None",
  waterProfile: (id) => id ?? "None",
};

const named = (name: string): RecipeBody => ({ ...newRecipeBody("Pale"), name });
const hop = (massG: number) => ({ id: "h1", name: "Citra", form: "pellet" as const, massG, alphaAcidPercent: 12, use: "boil" as const, timeMin: 30, temperatureC: null });

function after(...bodies: RecipeBody[]): History {
  return bodies.reduce((history, body) => record(history, body), createHistory(named("A")));
}

describe("history record", () => {
  it("records one step per changed body", () => {
    const history = after(named("B"), named("C"));
    expect(history.steps.map((step) => [step.before.name, step.after.name])).toEqual([
      ["A", "B"],
      ["B", "C"],
    ]);
    expect(history.cursor).toBe(2);
  });

  it("ignores an unchanged body, including a deep copy", () => {
    const history = after(named("B"), JSON.parse(JSON.stringify(named("B"))));
    expect(history.steps).toHaveLength(1);
  });

  it("ignores a body that only needs normalising to match", () => {
    const bare: Partial<RecipeBody> = named("A");
    delete bare.mashSteps;
    const history = createHistory(named("A"));
    expect(record(history, bare as RecipeBody)).toBe(history);
  });

  it("drops the oldest step beyond 20 and keeps undo within the kept bodies", () => {
    let history = createHistory(named("0"));
    for (let i = 1; i <= MAX_STEPS + 5; i += 1) history = record(history, named(String(i)));
    expect(history.steps).toHaveLength(MAX_STEPS);
    expect(history.steps[0].after.name).toBe("6");
    expect(history.steps.at(-1)?.after.name).toBe("25");
    let steps = 0;
    for (let move = undo(history); move; move = undo(move.history)) {
      steps += 1;
      history = move.history;
      if (steps > MAX_STEPS + 5) break;
    }
    expect(steps).toBeLessThanOrEqual(MAX_STEPS * 2);
    expect(history.line[history.cursor].name).toBe("5");
  });

  it("drops the redo tail on a new step", () => {
    const undone = undo(after(named("B"), named("C")))!.history;
    expect(canRedo(undone)).toBe(true);
    const next = record(undone, named("D"));
    expect(canRedo(next)).toBe(false);
    expect(next.line.map((body) => body.name)).toEqual(["A", "B", "D"]);
  });

  it("records nothing once cleared", () => {
    expect(record(clear(), named("B")).steps).toEqual([]);
  });
});

describe("history undo, redo and jump", () => {
  it("is unavailable with nothing recorded", () => {
    const history = createHistory(named("A"));
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);
    expect(undo(history)).toBeNull();
    expect(redo(history)).toBeNull();
  });

  it("undo returns the previous body, lists itself as a step and makes redo available", () => {
    const history = after(named("B"), named("C"));
    const move = undo(history)!;
    expect(move.target.name).toBe("B");
    expect(move.history.steps.map((step) => [step.before.name, step.after.name])).toEqual([
      ["A", "B"],
      ["B", "C"],
      ["C", "B"],
    ]);
    expect(canRedo(move.history)).toBe(true);
    const again = redo(move.history)!;
    expect(again.target.name).toBe("C");
    expect(canRedo(again.history)).toBe(false);
    expect(again.history.steps).toHaveLength(4);
  });

  it("is unavailable to undo past the first body and to redo past the last", () => {
    const first = undo(after(named("B")))!.history;
    expect(canUndo(first)).toBe(false);
    expect(undo(first)).toBeNull();
    expect(canRedo(after(named("B")))).toBe(false);
  });

  it("leaves Redo unavailable after any new step, whatever came before", () => {
    const history = record(undo(undo(after(named("B"), named("C")))!.history)!.history, named("Z"));
    expect(canRedo(history)).toBe(false);
    expect(redo(history)).toBeNull();
  });

  it("jumps to the body after an earlier step, keeps later steps and keeps Redo for the body left", () => {
    const history = after(named("B"), named("C"), named("D"));
    const move = jump(history, history.steps[0].id)!;
    expect(move.target.name).toBe("B");
    expect(move.history.steps).toHaveLength(4);
    expect(move.history.steps.slice(0, 3)).toEqual(history.steps);
    expect(redo(move.history)!.target.name).toBe("C");
    expect(undo(move.history)!.target.name).toBe("A");
  });

  it("jumps to a body whose place on the line was dropped by a new edit, as a new step", () => {
    const base = after(named("B"), named("C"));
    const cStep = base.steps[1];
    const dropped = record(undo(undo(base)!.history)!.history, named("Z"));
    const move = jump(dropped, cStep.id)!;
    expect(move.target.name).toBe("C");
    expect(move.history.line.map((body) => body.name)).toEqual(["A", "Z", "C"]);
    expect(canRedo(move.history)).toBe(false);
  });

  it("ignores a jump to the current body or to an unknown step", () => {
    const history = after(named("B"));
    expect(jump(history, history.steps[0].id)).toBeNull();
    expect(jump(history, 999)).toBeNull();
  });
});

describe("same", () => {
  it("compares deeply and ignores undefined keys", () => {
    expect(same({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(same({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(same({ a: [1] }, { a: [2] })).toBe(false);
    expect(same([], {})).toBe(false);
  });
});

describe("stepLabel", () => {
  const label = (before: RecipeBody, afterBody: RecipeBody) => stepLabel({ id: 1, before, after: afterBody }, names);

  it("names a changed name as before to after", () => {
    expect(label(named("Pale"), named("Pale Ale"))).toBe("Name: Pale to Pale Ale");
  });

  it("names a hop amount change with the hop and the amounts", () => {
    const before = { ...named("A"), hops: [hop(30)] };
    const next = { ...named("A"), hops: [hop(25)] };
    expect(label(before, next)).toBe(`Hop: Citra, 25${NBSP}g, boil: Amount 30${NBSP}g to 25${NBSP}g`);
  });

  it("names an added and a removed line", () => {
    expect(label(named("A"), { ...named("A"), hops: [hop(30)] })).toBe(`Hop added: Citra, 30${NBSP}g, boil`);
    expect(label({ ...named("A"), hops: [hop(30)] }, named("A"))).toBe(`Hop removed: Citra, 30${NBSP}g, boil`);
  });

  it("shows the first change and how many more when a step has several", () => {
    const before = { ...named("Pale"), hops: [hop(30)] };
    const next = { ...named("Pale Ale"), batchSizeL: 20, hops: [hop(25)] };
    expect(label(before, next)).toBe("Name: Pale to Pale Ale and 2 more");
  });

  it("names a water salt and a mash step change", () => {
    const water = { ...named("A").water, mashSalts: { ...named("A").water.mashSalts, gypsum: 1.5 } };
    expect(label(named("A"), { ...named("A"), water })).toBe(`Water: Mash gypsum: 0${NBSP}g to 1.5${NBSP}g`);
    const steps = [{ id: "s", temperatureC: 70, timeMin: 45 }];
    expect(label(named("A"), { ...named("A"), mashSteps: steps })).toContain("Mash step");
  });

  it("falls back to a generic label for a change that is not compared", () => {
    expect(label(named("A"), { ...named("A"), notes: "x" })).toBe("Other details changed");
  });
});
