import { describe, expect, it } from "vitest";
import { DEFAULT_UI, parseUi, UI_COOKIE } from "./ui-version";

describe("parseUi", () => {
  it("accepts 1 and 2", () => {
    expect(parseUi("1")).toBe("1");
    expect(parseUi("2")).toBe("2");
  });

  it.each([undefined, "", "3", "v2", " 2"])("gives the default for %j", (value) => {
    expect(parseUi(value)).toBe(DEFAULT_UI);
  });

  it("defaults to 1 in the ui cookie", () => {
    expect(DEFAULT_UI).toBe("1");
    expect(UI_COOKIE).toBe("ui");
  });
});
