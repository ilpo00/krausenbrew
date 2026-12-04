import { describe, expect, it } from "vitest";
import { EBC_PER_SRM, ebc, ebcToSrm } from "../../src/index";

describe("ebcToSrm", () => {
  it("converts known values", () => {
    expect(ebcToSrm(1.97)).toBeCloseTo(1, 12);
    expect(ebcToSrm(39.4)).toBeCloseTo(20, 12);
    expect(ebcToSrm(EBC_PER_SRM * 7.5)).toBeCloseTo(7.5, 12);
  });

  it("maps 0 to 0", () => {
    expect(ebcToSrm(0)).toBe(0);
  });

  it("round-trips with ebc", () => {
    for (const srm of [0, 0.5, 3.68, 20.39, 40, 100]) {
      expect(ebcToSrm(ebc(srm))).toBeCloseTo(srm, 12);
      expect(ebc(ebcToSrm(srm))).toBeCloseTo(srm, 12);
    }
  });
});
