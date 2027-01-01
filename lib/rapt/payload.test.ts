import { describe, expect, it } from "vitest";
import { parsePayload } from "./payload";

describe("parsePayload", () => {
  it("reads specific gravity and Celsius", () => {
    expect(parsePayload('{"device":"Pill","gravity":1.048,"temperature":19.5}')).toEqual({
      gravity: 1.048,
      temperature: 19.5,
      device: "Pill",
    });
  });

  it("reads gravity sent in points and numbers sent as text", () => {
    expect(parsePayload('{"gravity":"1048","temperature":"19.5"}')).toEqual({
      gravity: 1.048,
      temperature: 19.5,
      device: null,
    });
  });

  it("leaves out what is missing or not a number", () => {
    expect(parsePayload('{"gravity":"@gravity","temperature":""}')).toEqual({ gravity: null, temperature: null, device: null });
  });

  it("refuses what is not a JSON object", () => {
    for (const text of ["", "nonsense", "[1]", "null", "7"]) expect(parsePayload(text)).toBeNull();
  });
});
