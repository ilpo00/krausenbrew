import { fermentables, hops, yeasts } from "@krausenbrew/catalog";
import { describe, expect, it } from "vitest";
import { PRESET } from "../equipment/preset";
import { newRecipeBody, type RecipeBody } from "./body";
import { computeNumbers } from "./calc";
import { addLine, newLine, type Line } from "./edit";
import { LIMITS } from "./fields";
import { TARGET_LABEL, TOO_MUCH_LINE, fitToTarget, targetError, type FitOutcome } from "./fit-target";
import { TARGET_RANGE, UNREACHABLE } from "./workbench";

const NBSP = " ";

function body({ dry = true, malt = true, hopsOn = true }: { dry?: boolean; malt?: boolean; hopsOn?: boolean } = {}): RecipeBody {
  const pale = newLine({ type: "fermentable", ...fermentables[0] }, "f1", 60);
  const dark = newLine({ type: "fermentable", ...fermentables.find((item) => item.colourLovibond > 100)! }, "f2", 60);
  const bitter = newLine({ type: "hop", ...hops[0] }, "h1", 60);
  const aroma = newLine({ type: "hop", ...hops[1] }, "h2", 60);
  const dryHop = newLine({ type: "hop", ...hops[0] }, "h3", 60);
  const yeast = newLine({ type: "yeast", ...yeasts[0] }, "y1", 60);
  let next: RecipeBody = { ...newRecipeBody("Pale ale"), equipmentProfileId: "e1" };
  if (malt) {
    next = addLine(next, "fermentables", { ...pale, massKg: 4.5 } as Line);
    next = addLine(next, "fermentables", { ...dark, massKg: 0.5 } as Line);
  } else {
    next = addLine(next, "fermentables", { ...pale, massKg: 0 } as Line);
  }
  if (hopsOn) {
    next = addLine(next, "hops", { ...bitter, massG: 30, use: "boil", timeMin: 60 } as Line);
    next = addLine(next, "hops", { ...aroma, massG: 20, use: "boil", timeMin: 10 } as Line);
    if (dry) next = addLine(next, "hops", { ...dryHop, massG: 40, use: "dryHop", timeMin: 4320, temperatureC: null } as Line);
  }
  return addLine(next, "yeasts", yeast);
}

function ok(outcome: FitOutcome) {
  if (outcome.status !== "ok") throw new Error(`expected ok, got ${outcome.status}: ${outcome.message}`);
  return outcome;
}

const afterBody = (current: RecipeBody, outcome: ReturnType<typeof ok>) => outcome.update(current);
const massOf = (current: RecipeBody, id: string) =>
  [...current.fermentables.map((l) => [l.id, l.massKg] as const), ...current.hops.map((l) => [l.id, l.massG] as const)].find(([i]) => i === id)![1];

describe("fitToTarget values", () => {
  it.each([
    ["ibu", ""],
    ["ibu", "abc"],
    ["ibu", "121"],
    ["ibu", "-1"],
    ["og", "1.01"],
    ["og", "1.2"],
    ["ebc", "1"],
    ["ebc", "101"],
  ] as const)("rejects %s value %j with the allowed range and unit", (target, text) => {
    const outcome = fitToTarget(body(), PRESET, target, text);
    expect(outcome).toEqual({ status: "error", message: targetError(target) });
    expect(outcome.status === "error" && outcome.message).toContain(`${TARGET_LABEL[target].unit}.`);
  });

  it("names the range from TARGET_RANGE", () => {
    for (const target of ["ibu", "og", "ebc"] as const) {
      const message = targetError(target);
      expect(message).toContain(TARGET_RANGE[target].min.toFixed(target === "og" ? 3 : 1));
      expect(message).toContain(TARGET_RANGE[target].max.toFixed(target === "og" ? 3 : 1));
    }
  });

  it("accepts a comma as the decimal mark", () => {
    expect(fitToTarget(body(), PRESET, "og", "1,055").status).toBe("ok");
  });
});

describe("fitToTarget IBU", () => {
  it("scales every non-dry-hop line by one factor, leaves dry hops and malt, and lands on the target", () => {
    const current = body();
    const outcome = ok(fitToTarget(current, PRESET, "ibu", "45"));
    expect(outcome.lines.map((line) => line.id)).toEqual(["h1", "h2"]);
    expect(outcome.lines.every((line) => line.kind === "hops")).toBe(true);
    const next = afterBody(current, outcome);
    expect(next.fermentables).toEqual(current.fermentables);
    expect(massOf(next, "h3")).toBe(40);
    const ratios = ["h1", "h2"].map((id) => massOf(next, id) / massOf(current, id));
    expect(Math.abs(ratios[0] - ratios[1])).toBeLessThan(0.05);
    expect(computeNumbers(next, PRESET)!.ibu.toFixed(1)).toBe(outcome.targetAfter);
    expect(Number(outcome.targetAfter)).toBeCloseTo(45, 0);
    expect(outcome.targetNow).toBe(computeNumbers(current, PRESET)!.ibu.toFixed(1));
  });

  it("shows the amounts now and after, in grams", () => {
    const outcome = ok(fitToTarget(body(), PRESET, "ibu", "45"));
    expect(outcome.lines[0].now).toBe(`30${NBSP}g`);
    expect(outcome.lines[0].after).toMatch(/^\d+ g$/);
  });

  it("allows 0 and sets the bittering hops to 0 g", () => {
    const current = body();
    const next = afterBody(current, ok(fitToTarget(current, PRESET, "ibu", "0")));
    expect(massOf(next, "h1")).toBe(0);
    expect(massOf(next, "h2")).toBe(0);
    expect(massOf(next, "h3")).toBe(40);
  });

  it("lists nothing when the recipe already is on target", () => {
    const current = body();
    const now = computeNumbers(current, PRESET)!.ibu.toFixed(1);
    const outcome = ok(fitToTarget(current, PRESET, "ibu", now));
    expect(outcome.lines.length).toBeLessThanOrEqual(2);
    const same = ok(fitToTarget(afterBody(current, ok(fitToTarget(current, PRESET, "ibu", "45"))), PRESET, "ibu", "45"));
    expect(same.lines).toEqual([]);
  });

  it("explains a recipe with no hops", () => {
    expect(fitToTarget(body({ hopsOn: false }), PRESET, "ibu", "30")).toEqual({ status: "unreachable", message: UNREACHABLE.ibu });
  });

  it("explains a recipe with only dry hops", () => {
    const only = { ...body(), hops: body().hops.filter((line) => line.id === "h3") };
    expect(fitToTarget(only, PRESET, "ibu", "30")).toEqual({ status: "unreachable", message: UNREACHABLE.ibu });
  });
});

describe("fitToTarget OG", () => {
  it("scales every fermentable by one factor, leaves hops, and lands on the target", () => {
    const current = body();
    const outcome = ok(fitToTarget(current, PRESET, "og", "1.060"));
    expect(outcome.lines.map((line) => line.id)).toEqual(["f1", "f2"]);
    expect(outcome.lines.every((line) => line.kind === "fermentables")).toBe(true);
    const next = afterBody(current, outcome);
    expect(next.hops).toEqual(current.hops);
    expect(computeNumbers(next, PRESET)!.og.toFixed(3)).toBe(outcome.targetAfter);
    expect(outcome.targetAfter).toBe("1.060");
    expect(outcome.lines[0].now).toBe(`4.50${NBSP}kg`);
  });

  it("explains a recipe whose malt weighs nothing", () => {
    const outcome = fitToTarget(body({ malt: false }), PRESET, "og", "1.050");
    expect(outcome).toEqual({ status: "unreachable", message: UNREACHABLE.og });
  });
});

describe("fitToTarget colour", () => {
  it("changes only fermentables and lands on the target", () => {
    const current = body();
    const now = computeNumbers(current, PRESET)!.ebc;
    const target = String(Math.round(now) + 4);
    const outcome = ok(fitToTarget(current, PRESET, "ebc", target));
    expect(outcome.lines.every((line) => line.kind === "fermentables")).toBe(true);
    const next = afterBody(current, outcome);
    expect(next.hops).toEqual(current.hops);
    expect(computeNumbers(next, PRESET)!.ebc.toFixed(1)).toBe(outcome.targetAfter);
    expect(Math.abs(Number(outcome.targetAfter) - Number(target))).toBeLessThan(0.3);
  });

  it("explains a colour the grain bill cannot reach", () => {
    const pale = { ...body(), fermentables: body().fermentables.filter((line) => line.id === "f1") };
    expect(fitToTarget(pale, PRESET, "ebc", "100")).toEqual({ status: "unreachable", message: UNREACHABLE.ebc });
  });
});

describe("fitToTarget limits and rounding", () => {
  it("shows the too-much message and no result above the per-line kg limit", () => {
    const heavy = { ...body(), batchSizeL: 1000, fermentables: body().fermentables.map((line) => ({ ...line, potentialPpg: 1 })) };
    expect(fitToTarget(heavy, PRESET, "og", String(TARGET_RANGE.og.max))).toEqual({ status: "unreachable", message: TOO_MUCH_LINE });
    expect(TOO_MUCH_LINE).toContain(String(LIMITS.massKg.max));
  });

  it("shows the too-much message above the per-line gram limit", () => {
    const strong = { ...body(), batchSizeL: 1000, hops: body().hops.map((line) => ({ ...line, alphaAcidPercent: 0.1 })) };
    expect(fitToTarget(strong, PRESET, "ibu", String(TARGET_RANGE.ibu.max))).toEqual({ status: "unreachable", message: TOO_MUCH_LINE });
  });

  it("never shows 0 for a positive amount that rounds to zero", () => {
    const tiny = { ...body(), hops: body().hops.map((line) => (line.id === "h1" ? { ...line, massG: 0.2 } : line)) };
    const outcome = ok(fitToTarget(tiny, PRESET, "ibu", "30"));
    const line = outcome.lines.find((item) => item.id === "h1")!;
    expect(line.now).toBe(`<1${NBSP}g`);
    const small = { ...body(), fermentables: body().fermentables.map((item) => ({ ...item, massKg: 0.004 })) };
    const kg = fitToTarget(small, PRESET, "og", "1.050");
    if (kg.status === "ok") expect(kg.lines.map((item) => item.now)).toEqual([`<0.01${NBSP}kg`, `<0.01${NBSP}kg`]);
  });

  it("reports the after figure from the rounded amounts, not the solver's", () => {
    const current = body();
    const outcome = ok(fitToTarget(current, PRESET, "ibu", "33.3"));
    expect(outcome.targetAfter).toBe(computeNumbers(outcome.update(current), PRESET)!.ibu.toFixed(1));
    const next = outcome.update(current);
    expect(Number.isInteger(massOf(next, "h1"))).toBe(true);
  });

  it("returns an unreachable reason when the numbers cannot be computed", () => {
    expect(fitToTarget(body(), null, "ibu", "30").status).toBe("unreachable");
  });
});
