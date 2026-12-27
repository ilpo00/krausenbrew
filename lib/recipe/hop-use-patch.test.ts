import type { HopUse } from "@krausenbrew/brew-calc";
import { describe, expect, it } from "vitest";
import { HOP_USES } from "./body";
import { hopUsePatch } from "./hop-use";

const EXPECTED: Record<HopUse, object> = {
  mash: { use: "mash", temperatureC: null },
  firstWort: { use: "firstWort", timeMin: 75, temperatureC: null },
  boil: { use: "boil", timeMin: 75, temperatureC: null },
  hopStand: { use: "hopStand", timeMin: 20, temperatureC: null },
  dryHop: { use: "dryHop", timeMin: 0, temperatureC: null },
};

describe("hopUsePatch", () => {
  it.each(HOP_USES)("sets the defaults for %s", (use) => {
    expect(hopUsePatch(use, 75)).toStrictEqual(EXPECTED[use]);
  });

  it("clears the temperature when a whirlpool line goes back to boil", () => {
    const stand = { use: "hopStand", timeMin: 20, temperatureC: 80 };
    expect({ ...stand, ...hopUsePatch("boil", 75) }).toEqual({ use: "boil", timeMin: 75, temperatureC: null });
  });
});
