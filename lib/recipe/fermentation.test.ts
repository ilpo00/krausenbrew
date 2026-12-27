import { describe, expect, it } from "vitest";
import { FERMENTATION_STEPS_MAX, newRecipeBody, type FermentationStep, type RecipeBody } from "./body";
import {
  addFermentationStep,
  fermentationDays,
  moveFermentationStep,
  removeFermentationStep,
  updateFermentationStep,
} from "./fermentation";

const step = (id: string, patch: Partial<FermentationStep> = {}): FermentationStep => ({
  id,
  name: id,
  temperatureC: 18,
  days: 5,
  ...patch,
});
const withSteps = (...fermentationSteps: FermentationStep[]): RecipeBody => ({ ...newRecipeBody("x"), fermentationSteps });
const ids = (body: RecipeBody) => body.fermentationSteps!.map((s) => s.id);

describe("fermentation helpers", () => {
  it("sums the days over no field, no steps, one step and several", () => {
    expect(fermentationDays(newRecipeBody("x"))).toBe(0);
    expect(fermentationDays(withSteps())).toBe(0);
    expect(fermentationDays(withSteps(step("a", { days: 1 })))).toBe(1);
    expect(fermentationDays(withSteps(step("a", { days: 10 }), step("b", { days: 3 })))).toBe(13);
  });

  it("adds a Primary step at 20 C for 7 days to a body with no field", () => {
    const next = addFermentationStep(newRecipeBody("x"), "a");
    expect(next.fermentationSteps).toEqual([{ id: "a", name: "Primary", temperatureC: 20, days: 7 }]);
  });

  it("does not add at the maximum", () => {
    const full = withSteps(...Array.from({ length: FERMENTATION_STEPS_MAX }, (_, i) => step(`s${i}`)));
    expect(addFermentationStep(full, "new")).toBe(full);
  });

  it("updates only the named step", () => {
    const next = updateFermentationStep(withSteps(step("a"), step("b")), "b", { name: "Lager", days: 20 });
    expect(next.fermentationSteps![0]).toEqual(step("a"));
    expect(next.fermentationSteps![1]).toEqual(step("b", { name: "Lager", days: 20 }));
  });

  it("removes a step, allows zero steps, and ignores an unknown id", () => {
    const one = withSteps(step("a"));
    expect(removeFermentationStep(one, "a").fermentationSteps).toEqual([]);
    expect(removeFermentationStep(one, "nope")).toBe(one);
  });

  it("moves a step and does nothing at the ends or for an unknown id", () => {
    const body = withSteps(step("a"), step("b"), step("c"));
    expect(ids(moveFermentationStep(body, "b", -1))).toEqual(["b", "a", "c"]);
    expect(ids(moveFermentationStep(body, "b", 1))).toEqual(["a", "c", "b"]);
    expect(moveFermentationStep(body, "a", -1)).toBe(body);
    expect(moveFermentationStep(body, "c", 1)).toBe(body);
    expect(moveFermentationStep(body, "zz", 1)).toBe(body);
  });
});
