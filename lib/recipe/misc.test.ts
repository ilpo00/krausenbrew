import { describe, expect, it } from "vitest";
import { MISC_MAX_LINES, newRecipeBody, type MiscLine, type RecipeBody } from "./body";
import { addMiscLine, removeMiscLine, updateMiscLine } from "./misc";

const line = (id: string, patch: Partial<MiscLine> = {}): MiscLine => ({
  id,
  name: id,
  amount: 2,
  unit: "g",
  stage: "boil",
  timeMin: 10,
  notes: "",
  ...patch,
});
const withLines = (...misc: MiscLine[]): RecipeBody => ({ ...newRecipeBody("x"), misc });

describe("misc helpers", () => {
  it("adds a line with the defaults", () => {
    const next = addMiscLine(withLines(line("a")), "b");
    expect(next.misc).toHaveLength(2);
    expect(next.misc![1]).toEqual({ id: "b", name: "New addition", amount: 1, unit: "g", stage: "boil", timeMin: null, notes: "" });
  });

  it("gives an old body without misc a list after add", () => {
    const old: Partial<RecipeBody> = { ...newRecipeBody("x") };
    delete old.misc;
    expect(addMiscLine(old as RecipeBody, "a").misc).toHaveLength(1);
  });

  it("updates only the named line", () => {
    const next = updateMiscLine(withLines(line("a"), line("b")), "b", { name: "Salt", amount: 3, unit: "tsp", notes: "n" });
    expect(next.misc![0]).toEqual(line("a"));
    expect(next.misc![1]).toMatchObject({ id: "b", name: "Salt", amount: 3, unit: "tsp", notes: "n" });
  });

  it("clears the time when the stage has none, and keeps it for mash", () => {
    expect(updateMiscLine(withLines(line("a")), "a", { stage: "fermentation" }).misc![0].timeMin).toBeNull();
    expect(updateMiscLine(withLines(line("a")), "a", { stage: "mash" }).misc![0].timeMin).toBe(10);
  });

  it("removes a line, and does nothing for an unknown id", () => {
    expect(removeMiscLine(withLines(line("a"), line("b")), "a").misc!.map((l) => l.id)).toEqual(["b"]);
    const body = withLines(line("a"));
    expect(removeMiscLine(body, "zz")).toBe(body);
  });

  it("does nothing at the maximum", () => {
    const full = withLines(...Array.from({ length: MISC_MAX_LINES }, (_, i) => line(`m${i}`)));
    expect(addMiscLine(full, "extra")).toBe(full);
  });
});
