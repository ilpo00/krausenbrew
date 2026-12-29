import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ALL_FIELDS, type EquipmentBody } from "../../lib/equipment/body";
import { PRESET } from "../../lib/equipment/preset";
import { previewVolumes } from "../../lib/equipment/preview";
import type { StoredProfile } from "../../lib/equipment/repository";
import { EquipmentForm } from "./equipment-form";
import { FIELD_COPY, MESSAGES } from "./messages";
import EquipmentPage from "./page";

const ui = vi.hoisted(() => ({ v2: false, profile: null as StoredProfile | null }));

vi.mock("../ui-v2", () => ({ isV2: async () => ui.v2 }));
vi.mock("../../lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u" } } }) } }) }));
vi.mock("../../lib/equipment/repository", () => ({ loadOrCreateProfile: async () => ui.profile }));

const PROFILE: StoredProfile = { id: "p", name: "Brew Monk 30 L", version: 1, body: PRESET };

const page = async (v2: boolean, profile: StoredProfile | null) => {
  ui.v2 = v2;
  ui.profile = profile;
  return renderToStaticMarkup(await EquipmentPage());
};

const form = (body: EquipmentBody = PRESET) =>
  renderToStaticMarkup(
    <EquipmentForm id="p" initialVersion={1} initialBody={body} initialVolumes={previewVolumes(body)} v2 />,
  );

const toggle = (title: string, count: string) =>
  new RegExp(`<button[^>]*aria-expanded="false"[^>]*><span[^>]*>${title}</span> <span[^>]*>${count}</span>`);

describe("equipment page version", () => {
  it("renders v1 without the new look and the v2 shell with it", async () => {
    const v1 = await page(false, PROFILE);
    expect(v1).toMatch(/^<main[^>]*><h1/);
    expect(v1).toContain(">Mash</h2>");
    expect(v1).toContain(">Boil and transfer</h2>");
    expect(v1).not.toContain("aria-expanded");

    const v2 = await page(true, PROFILE);
    expect(v2).toMatch(/^<main><div[^>]*><h1/);
    expect(v2).toContain("aria-expanded");
  });

  it("keeps the load-failed alert in the v2 shell", async () => {
    const html = await page(true, null);
    expect(html).toMatch(/^<main><div/);
    expect(html).toMatch(/<p role="alert"[^>]*>/);
    expect(html).toContain(MESSAGES.loadFailed.replace("'", "&#x27;"));
  });
});

describe("equipment form, new look", () => {
  it("puts the essentials, Save and the preview before two closed disclosures holding the rest", () => {
    const html = form();
    const order = [
      "Based on the",
      'id="batchSizeL"',
      'id="efficiency"',
      'type="submit"',
      'id="preview-title"',
      'aria-controls="group-mash-content"',
      'id="group-mash-content" hidden=""',
      'id="mashDeadSpaceL"',
      'id="mashRatioLPerKg"',
      'id="grainAbsorptionLPerKg"',
      'aria-controls="group-boil-and-transfer-content"',
      'id="group-boil-and-transfer-content" hidden=""',
      'id="lossesL"',
      'id="boilOffLPerHour"',
      'id="maxPreBoilL"',
      "Reset all to preset",
      'id="reset-help"',
    ].map((part) => html.indexOf(part));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html.match(/aria-expanded="false"/g)).toHaveLength(2);
    for (const field of ALL_FIELDS) {
      const { label, unit, help } = FIELD_COPY[field];
      expect(html.split(`id="${field}"`)).toHaveLength(2);
      expect(html.split(`>${label}</label>`)).toHaveLength(2);
      expect(html).toContain(`>${unit}</span>`);
      expect(html).toContain(help.replace("'", "&#x27;"));
    }
    expect(html.match(/>preset</g)).toHaveLength(8);
  });

  it("shows the field count at the preset and the changed count otherwise", () => {
    const preset = form();
    expect(preset).toMatch(toggle("Mash", "3 values"));
    expect(preset).toMatch(toggle("Boil and transfer", "3 values"));

    const changed = form({ ...PRESET, mashDeadSpaceL: 5, lossesL: 1, boilOffLPerHour: 3 });
    expect(changed).toMatch(toggle("Mash", "1 changed"));
    expect(changed).toMatch(toggle("Boil and transfer", "2 changed"));
    expect(changed.match(/>changed</g)).toHaveLength(3);
  });
});
