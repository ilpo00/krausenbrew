import { fermentables, hops } from "@krausenbrew/catalog";
import { describe, expect, it } from "vitest";
import { dayOfYearUTC, pickBuildAround } from "./build-around";

const ALL = [...hops.map((hop) => ({ type: "hop", ...hop })), ...fermentables.map((item) => ({ type: "fermentable", ...item }))];

describe("pickBuildAround", () => {
  it("cycles through hops then malts by UTC day of year", () => {
    expect(ALL).toHaveLength(45);
    expect(pickBuildAround(new Date("2026-01-01T00:00:00Z"))).toEqual({ type: "hop", ...hops[0] });
    expect(pickBuildAround(new Date("2026-01-21T00:00:00Z"))).toEqual({ type: "fermentable", ...fermentables[0] });
    expect(pickBuildAround(new Date("2026-12-31T12:00:00Z"))).toEqual(ALL[364 % ALL.length]);
    expect(pickBuildAround(new Date("2028-12-31T12:00:00Z"))).toEqual(ALL[365 % ALL.length]);
  });

  it("uses the UTC calendar date, not the local one", () => {
    expect(dayOfYearUTC(new Date("2026-01-01T23:30:00-02:00"))).toBe(2);
    expect(pickBuildAround(new Date("2026-01-01T23:30:00-02:00"))).toEqual(ALL[1]);
  });
});
