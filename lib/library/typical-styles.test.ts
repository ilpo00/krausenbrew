import { describe, expect, it } from "vitest";
import { checkStyle } from "./style";
import { TYPICAL_STYLES } from "./typical-styles";

describe("typical styles", () => {
  it("offers at least fifty, each with a unique name and a valid body", () => {
    expect(TYPICAL_STYLES.length).toBeGreaterThanOrEqual(50);
    expect(new Set(TYPICAL_STYLES.map((item) => item.name.toLowerCase())).size).toBe(TYPICAL_STYLES.length);
    for (const { name, body } of TYPICAL_STYLES) expect(checkStyle(name, body).ok, name).toBe(true);
  });
});
