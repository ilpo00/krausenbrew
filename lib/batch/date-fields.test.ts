import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentTimeField, localDate, localDateTime, measuredAtIso, openPicker } from "./date-fields";

beforeEach(() => {
  vi.stubEnv("TZ", "Pacific/Auckland");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("local values", () => {
  it("builds the date and date-time from local parts", () => {
    const now = new Date("2026-12-04T23:05:42Z");
    expect(localDate(now)).toBe("2026-12-05");
    expect(localDateTime(now)).toBe("2026-12-05T12:05");
  });

  it("follows a zone behind UTC too", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    expect(localDateTime(new Date("2026-01-01T03:07:00Z"))).toBe("2025-12-31T19:07");
  });
});

describe("measuredAtIso", () => {
  const filled = new Date("2026-12-04T10:00:12.000Z");
  const submitted = new Date("2026-12-04T10:07:45.250Z");

  it("starts unchanged at the current local minute", () => {
    expect(currentTimeField(filled)).toEqual({ value: "2026-12-04T23:00", changed: false });
  });

  it("gives an untouched field the submit instant, seconds kept", () => {
    expect(measuredAtIso(currentTimeField(filled), submitted)).toBe("2026-12-04T10:07:45.250Z");
  });

  it("gives a changed field the entered local time", () => {
    expect(measuredAtIso({ value: "2026-11-30T08:15", changed: true }, submitted)).toBe("2026-11-29T19:15:00.000Z");
  });

  it.each(["", "not a time"])("rejects a changed value of %j", (value) => {
    expect(measuredAtIso({ value, changed: true }, submitted)).toBeNull();
  });
});

describe("openPicker", () => {
  it("calls showPicker once, on the element", () => {
    const element = { showPicker: vi.fn() };
    openPicker({ currentTarget: element });
    expect(element.showPicker).toHaveBeenCalledTimes(1);
    expect(element.showPicker.mock.contexts[0]).toBe(element);
  });

  it("does nothing without showPicker", () => {
    expect(() => openPicker({ currentTarget: {} })).not.toThrow();
  });

  it("swallows an exception from showPicker", () => {
    const showPicker = vi.fn(() => {
      throw new Error("NotAllowedError");
    });
    expect(() => openPicker({ currentTarget: { showPicker } })).not.toThrow();
    expect(showPicker).toHaveBeenCalledTimes(1);
  });
});
