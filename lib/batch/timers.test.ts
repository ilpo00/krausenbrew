import { describe, expect, it } from "vitest";
import { validateBatchBody } from "./body";
import { EQUIPMENT, WATER, recipe } from "./fixture";
import { buildBatchBody } from "./snapshot";
import { STALE_AFTER_MS, boilMinutesLeft, clock, nextBoilAddition, remainingMs, startTimer, stopTimer } from "./timers";

const base = recipe();
const hop = { ...base.hops[0], use: "boil" as const, massG: 20 };
const BODY = buildBatchBody({
  recipeId: "r1",
  recipe: { ...base, boilTimeMin: 60, hops: [{ ...hop, id: "a", timeMin: 60 }, { ...hop, id: "b", timeMin: 10 }], misc: [] },
  equipment: EQUIPMENT,
  waterProfiles: WATER,
})!;
const NOW = 1_800_000_000_000;
const min = (value: number) => value * 60_000;
const BOILING = startTimer(BODY, "boil", 60, NOW);

describe("brew day timers", () => {
  it("counts down from the wall clock and stays at zero", () => {
    expect(remainingMs(BOILING, "boil", NOW + min(15))).toBe(min(45));
    expect(remainingMs(BOILING, "boil", NOW + min(61))).toBe(0);
    expect(remainingMs(BOILING, "boil", NOW + min(60) + STALE_AFTER_MS + 1)).toBeNull();
    expect(remainingMs(BODY, "boil", NOW)).toBeNull();
    expect(validateBatchBody(BOILING)).toBe(true);
    expect(validateBatchBody({ ...BODY, timers: { boil: "soon" } })).toBe(false);
  });

  it("removes the timers key when the last one stops", () => {
    expect(stopTimer(BOILING, "boil").timers).toBeUndefined();
  });

  it("names the next unticked addition and the boil minutes left", () => {
    expect(boilMinutesLeft(BOILING, NOW + min(15) + 1)).toBe(44);
    expect(nextBoilAddition(BOILING, NOW)).toEqual({ stepId: "hop-a", inMs: 0 });
    expect(nextBoilAddition({ ...BOILING, ticked: ["hop-a"] }, NOW + min(20))).toEqual({ stepId: "hop-b", inMs: min(30) });
    expect(nextBoilAddition({ ...BOILING, ticked: ["hop-a", "hop-b"] }, NOW)).toBeNull();
  });

  it("writes times as m:ss, with hours when needed", () => {
    expect([clock(0), clock(59_001), clock(min(90))]).toEqual(["0:00", "1:00", "1:30:00"]);
  });
});
