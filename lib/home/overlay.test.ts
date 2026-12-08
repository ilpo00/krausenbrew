import { describe, expect, it } from "vitest";
import { localIsNewer } from "./overlay";

describe("localIsNewer", () => {
  it("is true for a higher local base version, dirty or not", () => {
    expect(localIsNewer(3, { baseVersion: 4, dirty: false })).toBe(true);
    expect(localIsNewer(3, { baseVersion: 4, dirty: true })).toBe(true);
  });

  it("is true for the same version only when the local copy is dirty", () => {
    expect(localIsNewer(3, { baseVersion: 3, dirty: true })).toBe(true);
    expect(localIsNewer(3, { baseVersion: 3, dirty: false })).toBe(false);
  });

  it("is false for a lower local base version, dirty or not", () => {
    expect(localIsNewer(3, { baseVersion: 2, dirty: false })).toBe(false);
    expect(localIsNewer(3, { baseVersion: 2, dirty: true })).toBe(false);
  });
});
