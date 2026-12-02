import { describe, expect, it } from "vitest";
import { ENGINE_VERSION } from "../../src/index";
import pkg from "../../package.json";

describe("brew-calc package", () => {
  it("exports the package version as ENGINE_VERSION", () => {
    expect(ENGINE_VERSION).toBe(pkg.version);
  });

  it("has no runtime dependencies", () => {
    expect(pkg.dependencies).toEqual({});
  });
});
