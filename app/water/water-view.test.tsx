import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FIELDS } from "../../lib/water/body";
import type { WaterProfile } from "../../lib/water/repository";
import { FIELD_LABEL, MESSAGES, fieldError, invalidNotice } from "./messages";
import { WaterView } from "./water-view";

const TAP: WaterProfile = {
  id: "p1",
  name: "Tap",
  version: 3,
  body: { calciumPpm: 50, magnesiumPpm: 10, sodiumPpm: 15, chloridePpm: 30, sulfatePpm: 40, bicarbonatePpm: 122 },
};

describe("water profiles page", () => {
  it("lists each profile with its six ions in ppm and a delete action", () => {
    const html = renderToStaticMarkup(<WaterView initial={[TAP]} />);
    expect(html).toContain(">Tap</h2>");
    for (const field of FIELDS) {
      expect(html).toContain(`id="p1-${field}"`);
      expect(html).toContain(`>${FIELD_LABEL[field]} (ppm)</label>`);
    }
    expect(html).toContain('value="122"');
    expect(html).toContain('aria-label="Delete Tap"');
    expect(html).toContain(">New profile</button>");
    expect(html).not.toContain(MESSAGES.empty);
  });

  it("explains an empty list", () => {
    expect(renderToStaticMarkup(<WaterView initial={[]} />)).toContain(MESSAGES.empty);
  });

  it("names the allowed range with a non-breaking space before the unit", () => {
    expect(fieldError("calciumPpm", "5000", true)).toBe("Calcium must be between 0 and 1000 ppm.");
    expect(fieldError("sodiumPpm", "abc", false)).toBe("Enter a number. Sodium must be between 0 and 1000 ppm.");
  });

  it("asks for a number, not a range, when an ion is blank", () => {
    expect(fieldError("magnesiumPpm", "  ", false)).toBe(
      "Enter a number for magnesium. Use 0 if your water report doesn't list it.",
    );
    expect(invalidNotice(["", "abc"])).toBe("fillFields");
    expect(invalidNotice(["", "1001"])).toBe("fixFields");
    expect(invalidNotice(["-1"])).toBe("fixFields");
    expect(invalidNotice([])).toBe("checkFields");
    expect(MESSAGES.checkFields).not.toMatch(/out of range/);
    expect(MESSAGES.fillFields).not.toMatch(/range/);
    expect(MESSAGES.fixFields).toMatch(/out of range/);
  });

  it("has no exclamation marks", () => {
    expect(Object.values(MESSAGES).join("")).not.toContain("!");
  });
});
