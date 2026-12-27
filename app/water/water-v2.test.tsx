import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FIELDS } from "../../lib/water/body";
import type { WaterProfile } from "../../lib/water/repository";
import { FIELD_LABEL, MESSAGES } from "./messages";
import WaterPage from "./page";
import { WaterView } from "./water-view";

const ui = vi.hoisted(() => ({ v2: false, profiles: null as WaterProfile[] | null }));

vi.mock("../ui-v2", () => ({ isV2: async () => ui.v2 }));
vi.mock("../../lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u" } } }) } }) }));
vi.mock("../../lib/water/repository", () => ({ listWaterProfiles: async () => ui.profiles }));

const TAP: WaterProfile = {
  id: "p1",
  name: "Tap",
  version: 3,
  body: { calciumPpm: 51, magnesiumPpm: 11, sodiumPpm: 16, chloridePpm: 31, sulfatePpm: 41, bicarbonatePpm: 122.5 },
};

const page = async (v2: boolean, profiles: WaterProfile[] | null) => {
  ui.v2 = v2;
  ui.profiles = profiles;
  return renderToStaticMarkup(await WaterPage());
};

describe("water page version", () => {
  it("renders v1 without the new look and the v2 shell with it", async () => {
    const v1 = await page(false, [TAP]);
    expect(v1).toMatch(/^<main[^>]*><h1/);
    expect(v1).toContain(">Calcium (ppm)</label>");
    expect(v1).not.toContain("aria-expanded");
    expect(v1).not.toContain("<dl");

    const v2 = await page(true, [TAP]);
    expect(v2).toMatch(/^<main><div[^>]*><h1/);
    expect(v2).toContain('aria-label="Edit Tap"');
    expect(v2).not.toContain("(ppm)");
  });

  it("keeps the load-failed alert in the v2 shell", async () => {
    const html = await page(true, null);
    expect(html).toMatch(/^<main><div/);
    expect(html).toMatch(/<p role="alert"[^>]*>/);
    expect(html).toContain(MESSAGES.loadFailed.replace("'", "&#x27;"));
  });
});

describe("saved water profile card, new look", () => {
  it("shows the name and six saved ions, states ppm once and keeps the editor closed", () => {
    const html = renderToStaticMarkup(<WaterView initial={[TAP]} v2 />);
    expect(html).toContain(">Tap</h2>");
    for (const field of FIELDS) expect(html).toContain(`<dt>${FIELD_LABEL[field]}</dt><dd>${TAP.body[field]}</dd>`);
    expect(html.match(/ppm/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*aria-label="Edit Tap"/);
    expect(html).toMatch(/<div id="p1-editor"[^>]* hidden=""/);
    expect(html).not.toContain("Not saved");
  });
});
