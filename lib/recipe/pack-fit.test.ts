import { describe, expect, it } from "vitest";
import { LIMITS } from "./fields";
import { ibuChange, packLabel, packOptions, parsePackG } from "./pack-fit";

const labelled = (massG: number, packG: number) =>
  packOptions(massG, packG).map((option) => ({ massG: option.massG, label: packLabel(option.quarters) }));

describe("packOptions", () => {
  it("offers 150 g and 200 g for 180 g with a 200 g pack", () => {
    expect(labelled(180, 200)).toEqual([
      { massG: 150, label: "3/4 of a pack" },
      { massG: 200, label: "1 pack" },
    ]);
  });

  it("offers 175 g and 200 g for 180 g with a 100 g pack", () => {
    expect(labelled(180, 100)).toEqual([
      { massG: 175, label: "7 quarter-packs" },
      { massG: 200, label: "2 packs" },
    ]);
  });

  it("returns only the amount itself when it is already on a quarter", () => {
    expect(labelled(150, 200)).toEqual([{ massG: 150, label: "3/4 of a pack" }]);
  });

  it("never offers 0 g", () => {
    expect(labelled(10, 100)).toEqual([{ massG: 25, label: "1/4 of a pack" }]);
    expect(packOptions(0, 100)).toEqual([]);
  });

  it("offers nothing above the amount limit", () => {
    expect(packOptions(4900, 3000)).toEqual([{ massG: 4500, quarters: 6 }]);
    expect(packOptions(4900, 3000).every((option) => option.massG <= LIMITS.massG.max)).toBe(true);
  });

  it("keeps quarters of odd pack sizes exact", () => {
    expect(packOptions(0.3, 1)).toEqual([
      { massG: 0.25, quarters: 1 },
      { massG: 0.5, quarters: 2 },
    ]);
  });
});

describe("packLabel", () => {
  it.each([
    [4, "1 pack"],
    [8, "2 packs"],
    [2, "1/2 of a pack"],
    [5, "5 quarter-packs"],
    [1, "1/4 of a pack"],
    [3, "3/4 of a pack"],
  ])("labels %i quarters as %s", (quarters, label) => {
    expect(packLabel(quarters)).toBe(label);
  });
});

describe("ibuChange", () => {
  it("is the difference of the shown values with its sign", () => {
    expect(ibuChange(30.04, 25.96)).toBe("−4.0");
    expect(ibuChange(30.04, 30.06)).toBe("+0.1");
    expect(ibuChange(30.01, 30.04)).toBe("0");
  });
});

describe("parsePackG", () => {
  it("accepts whole grams from 1 to 5000 only", () => {
    expect(parsePackG("100")).toEqual({ ok: true, value: 100 });
    expect(parsePackG("5000")).toEqual({ ok: true, value: 5000 });
    for (const text of ["0", "12.5", "5001", "", "abc"]) expect(parsePackG(text).ok).toBe(false);
  });
});
