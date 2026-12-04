import { describe, expect, it } from "vitest";
import { styleFit } from "./style-fit";
import type { StyleBody } from "../library/style";

const style: StyleBody = {
  ogMin: 1.04, ogMax: 1.048, fgMin: 1.008, fgMax: 1.012,
  ibuMin: 20, ibuMax: 40, srmMin: 3, srmMax: 6, abvMin: 5.5, abvMax: 7.5,
};

describe("styleFit compares the values as displayed", () => {
  it("does not mark 5.49 % as below a 5.5 % minimum, since it shows as 5.5", () => {
    expect(styleFit("abv", 5.49, style).verdict).toBeNull();
  });
  it("marks 5.44 % as below, since it shows as 5.4", () => {
    expect(styleFit("abv", 5.44, style).verdict).toBe("below");
  });
  it("does not mark 1.0484 SG as above a 1.048 maximum, since it shows as 1.048", () => {
    expect(styleFit("og", 1.0484, style).verdict).toBeNull();
  });
  it("marks 1.0486 SG as above, since it shows as 1.049", () => {
    expect(styleFit("og", 1.0486, style).verdict).toBe("above");
  });
});
