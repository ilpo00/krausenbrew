import { describe, expect, it } from "vitest";
import { MASH_STEPS_MAX, newRecipeBody, type RecipeBody } from "./body";
import { addMashStep, moveMashStep, removeMashStep, updateMashStep } from "./mash";

const ids = (body: RecipeBody) => body.mashSteps!.map((step) => step.id);
const three = (): RecipeBody => ({
  ...newRecipeBody("x"),
  mashSteps: [
    { id: "a", temperatureC: 55, timeMin: 10 },
    { id: "b", temperatureC: 66, timeMin: null },
    { id: "c", temperatureC: 72, timeMin: 20 },
  ],
});

describe("mash step helpers", () => {
  it("adds a step that copies the last temperature, with no time", () => {
    const next = addMashStep(three(), "d");
    expect(next.mashSteps![3]).toEqual({ id: "d", temperatureC: 72, timeMin: null });
  });

  it("adds to a body without steps using the default step", () => {
    const legacy: Partial<RecipeBody> = { ...newRecipeBody("x") };
    delete legacy.mashSteps;
    expect(addMashStep(legacy as RecipeBody, "n").mashSteps).toHaveLength(2);
  });

  it("refuses to add past the limit", () => {
    let body = newRecipeBody("x");
    for (let i = 1; i < MASH_STEPS_MAX; i++) body = addMashStep(body, `s${i}`);
    expect(body.mashSteps).toHaveLength(MASH_STEPS_MAX);
    expect(addMashStep(body, "extra")).toBe(body);
  });

  it("updates one step and leaves the others", () => {
    const body = three();
    const next = updateMashStep(body, "b", { temperatureC: 68, timeMin: 45 });
    expect(next.mashSteps![1]).toEqual({ id: "b", temperatureC: 68, timeMin: 45 });
    expect(next.mashSteps![0]).toBe(body.mashSteps![0]);
  });

  it("removes a step but never the last one", () => {
    expect(ids(removeMashStep(three(), "b"))).toEqual(["a", "c"]);
    const single = newRecipeBody("x");
    expect(removeMashStep(single, single.mashSteps![0].id)).toBe(single);
    expect(removeMashStep(three(), "missing")).toEqual(three());
  });

  it("moves a step and ignores moves past the ends", () => {
    expect(ids(moveMashStep(three(), "b", -1))).toEqual(["b", "a", "c"]);
    expect(ids(moveMashStep(three(), "b", 1))).toEqual(["a", "c", "b"]);
    const body = three();
    expect(moveMashStep(body, "a", -1)).toBe(body);
    expect(moveMashStep(body, "c", 1)).toBe(body);
  });
});
