import { describe, expect, it } from "vitest";
import { NBSP } from "../recipe/fields";
import {
  hopAmount,
  kgAmount,
  kgNumber,
  miscAmount,
  miscNumber,
  roundHopG,
  roundKg,
  roundMisc,
  roundYeast,
  yeastAmount,
  yeastNumber,
} from "./format";

const RAW = 0.28997861320378865;

describe("kg formatter", () => {
  it("shows at most 2 decimals and trims zeros", () => {
    expect(kgNumber(RAW)).toBe("0.29");
    expect(kgNumber(3.06)).toBe("3.06");
    expect(kgNumber(4)).toBe("4");
    expect(kgAmount(RAW)).toBe(`0.29${NBSP}kg`);
  });

  it("pins the boundaries 0.005 and 0.995", () => {
    expect(kgNumber(0.005)).toBe(String(Number((0.005).toFixed(2))));
    expect(kgNumber(0.995)).toBe(String(Number((0.995).toFixed(2))));
    expect(kgNumber(0.0049)).toBe("0.0049");
  });

  it("never shows a positive amount as 0 and does not throw", () => {
    expect(kgNumber(0.004)).toBe("0.004");
    expect(() => kgNumber(1e-100)).not.toThrow();
    expect(kgNumber(1e-100)).not.toBe("0");
    expect(kgNumber(0)).toBe("0");
  });
});

describe("hop formatter", () => {
  it("shows 1 decimal and keeps tiny amounts", () => {
    expect(hopAmount(RAW)).toBe(`0.3${NBSP}g`);
    expect(hopAmount(0.04)).toBe(`0.04${NBSP}g`);
  });
});

describe("misc formatter", () => {
  it("shows at most 1 decimal in the line's unit", () => {
    expect(miscAmount(RAW, "g")).toBe(`0.3${NBSP}g`);
    expect(miscAmount(2, "each")).toBe(`2${NBSP}each`);
  });

  it("pins 0.05 and 0.95 as toFixed(1) gives", () => {
    expect(miscNumber(0.05)).toBe(String(Number((0.05).toFixed(1))));
    expect(miscNumber(0.95)).toBe(String(Number((0.95).toFixed(1))));
  });

  it("keeps the small-decimal form below 0.05 and never shows 0", () => {
    expect(miscNumber(0.04)).toBe("0.04");
    expect(miscNumber(1e-100)).not.toBe("0");
    expect(() => miscAmount(1e-100, "g")).not.toThrow();
  });
});

describe("yeast formatter", () => {
  it("shows whole numbers", () => {
    expect(yeastNumber(2)).toBe("2");
    expect(yeastNumber(1.4)).toBe("1");
    expect(yeastAmount(1.4)).toBe(`1${NBSP}pack`);
    expect(yeastAmount(2)).toBe(`2${NBSP}packs`);
  });
});

describe("rounding functions", () => {
  it("round per kind", () => {
    expect(roundKg(RAW)).toBe(0.29);
    expect(roundHopG(RAW)).toBe(0.3);
    expect(roundMisc(RAW)).toBe(0.3);
    expect(roundYeast(1.4)).toBe(1);
  });

  it("lift a positive amount that rounds to 0 to the smallest step", () => {
    expect(roundKg(0.001)).toBe(0.01);
    expect(roundHopG(0.01)).toBe(0.1);
    expect(roundMisc(1e-6)).toBe(0.1);
    expect(roundKg(0)).toBe(0);
  });
});
