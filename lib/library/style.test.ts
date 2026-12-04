import { describe, expect, it } from "vitest";
import { STYLE_FIELDS, checkStyle, checkStyleTexts, displayRange } from "./style";

const PALE = { ogMin: 1.044, ogMax: 1.056, fgMin: 1.008, fgMax: 1.014, ibuMin: 20, ibuMax: 40, srmMin: 3, srmMax: 7, abvMin: 4.5, abvMax: 5.5 };

describe("checkStyle", () => {
  it("accepts a complete body and trims the name", () => {
    expect(checkStyle(" Pale ", PALE)).toEqual({ ok: true, name: "Pale", body: PALE });
    expect(checkStyle("Same", { ...PALE, abvMin: 5, abvMax: 5 }).ok).toBe(true);
  });

  it("rejects out-of-range, wrong-typed and missing fields", () => {
    expect(checkStyle("S", { ...PALE, ogMax: 1.3 })).toEqual({ ok: false, errors: { ogMax: "range" } });
    expect(checkStyle("S", { ...PALE, ibuMin: "20" })).toEqual({ ok: false, errors: { ibuMin: "number" } });
    expect(checkStyle("S", { ...PALE, srmMax: 101 })).toEqual({ ok: false, errors: { srmMax: "range" } });
    const { abvMax: _omitted, ...missing } = PALE;
    void _omitted;
    expect(checkStyle("S", missing)).toEqual({ ok: false, errors: { abvMax: "range" } });
    expect(checkStyle("", PALE)).toEqual({ ok: false, errors: { name: "range" } });
    expect(checkStyle("S", null).ok).toBe(false);
  });

  it("flags a minimum above its maximum on the maximum", () => {
    expect(checkStyle("S", { ...PALE, ibuMin: 50, ibuMax: 40 })).toEqual({ ok: false, errors: { ibuMax: "order" } });
  });
});

describe("checkStyleTexts", () => {
  const texts = {
    ogMin: "1.044", ogMax: "1.056", fgMin: "1.008", fgMax: "1.014", ibuMin: "20", ibuMax: "40", srmMin: "5.91", srmMax: "13.79", abvMin: "4.5", abvMax: "5.5",
  };

  it("converts colour from EBC to the stored degrees", () => {
    const result = checkStyleTexts("Pale", texts);
    expect(result.errors).toEqual({});
    expect(result.body.srmMin).toBeCloseTo(3, 10);
    expect(result.body.srmMax).toBeCloseTo(7, 10);
  });

  it("reports blank and out-of-range fields in rendered order", () => {
    const result = checkStyleTexts("", { ...texts, ogMin: "", fgMax: "1.5", srmMax: "5" });
    expect(result.errors).toEqual({ name: "range", ogMin: "number", fgMax: "range", srmMax: "order" });
    expect(result.order.find((field) => result.errors[field])).toBe("name");
    expect(result.order).toEqual(["name", ...STYLE_FIELDS]);
  });

  it("shows the colour range in EBC", () => {
    expect(displayRange("srm")).toEqual({ min: 0, max: 197 });
  });
});
