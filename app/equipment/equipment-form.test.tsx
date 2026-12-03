import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FIELDS } from "../../lib/equipment/body";
import { PRESET } from "../../lib/equipment/preset";
import { previewVolumes } from "../../lib/equipment/preview";
import { EquipmentForm } from "./equipment-form";
import { FIELD_COPY, MESSAGES, fieldError } from "./messages";

function render(body = PRESET) {
  return renderToStaticMarkup(
    <EquipmentForm id="p" initialVersion={1} initialBody={body} initialVolumes={previewVolumes(body)} />,
  );
}

describe("equipment form", () => {
  it("shows every field with its unit and the preset marker, and no reset action", () => {
    const html = render();
    for (const field of FIELDS) {
      expect(html).toContain(`id="${field}"`);
      expect(html).toContain(`>${FIELD_COPY[field].label}</label>`);
    }
    expect(html.match(/>preset</g)).toHaveLength(7);
    expect(html).not.toContain(">changed<");
    expect(html).not.toMatch(/>Reset</);
    expect(html).toContain('value="79.4"');
    expect(html).toContain("Reset all to preset");
  });

  it("marks a changed field and offers its reset", () => {
    const html = render({ ...PRESET, boilOffLPerHour: 3 });
    expect(html.match(/>changed</g)).toHaveLength(1);
    expect(html).toContain('aria-label="Reset Boil-off to preset"');
  });

  it("shows the sample volumes from the engine", () => {
    const html = render();
    const { preBoilL, mashL, spargeL } = previewVolumes(PRESET);
    expect(html).toContain(`${preBoilL.toFixed(2)} L`);
    expect(html).toContain(`${mashL.toFixed(2)} L`);
    expect(html).toContain(`${spargeL.toFixed(2)} L`);
  });
});

describe("copy", () => {
  it("names the allowed range", () => {
    expect(fieldError("boilOffLPerHour", true)).toBe("Boil-off must be 0 L/h or more.");
    expect(fieldError("efficiency", true)).toBe("Efficiency must be above 0 and at most 100 %.");
    expect(fieldError("batchSizeL", false)).toBe("Enter a number. Batch size must be above 0 L.");
  });

  it("has no exclamation marks", () => {
    const all = [...Object.values(MESSAGES), ...Object.values(FIELD_COPY).flatMap((c) => [c.label, c.help])];
    expect(all.join("")).not.toContain("!");
  });
});
