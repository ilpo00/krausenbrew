import { fermentables, hops, yeasts } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { EquipmentBody } from "../../../lib/equipment/body";
import { PRESET } from "../../../lib/equipment/preset";
import { newRecipeBody, type HopLine, type RecipeBody } from "../../../lib/recipe/body";
import { computeNumbers } from "../../../lib/recipe/calc";
import { addLine, newLine, updateLine, type Line } from "../../../lib/recipe/edit";
import { format } from "../../../lib/recipe/style-fit";
import { TEXT } from "./messages";
import { PackFitPreview } from "./pack-fit-panel";

const NBSP = "\u00a0";

function body(hopOver: Partial<HopLine> = {}): RecipeBody {
  const malt = newLine({ type: "fermentable", ...fermentables[0] }, "f1", 60);
  const hop = newLine({ type: "hop", ...hops[0] }, "h1", 60);
  const yeast = newLine({ type: "yeast", ...yeasts[0] }, "y1", 60);
  let next: RecipeBody = { ...newRecipeBody("Pale ale"), equipmentProfileId: "e1" };
  next = addLine(next, "fermentables", { ...malt, massKg: 5 } as Line);
  next = addLine(next, "hops", { ...hop, massG: 180, timeMin: 60, use: "boil", ...hopOver } as Line);
  return addLine(next, "yeasts", yeast);
}

function render(current: RecipeBody, { packText = "100", picked = null, equipment = PRESET }: { packText?: string; picked?: number | null; equipment?: EquipmentBody | null } = {}) {
  return renderToStaticMarkup(
    <PackFitPreview
      line={current.hops[0]}
      body={current}
      equipment={equipment}
      packText={packText}
      picked={picked}
      onPackText={() => undefined}
      onPick={() => undefined}
      onAccept={() => undefined}
      onCancel={() => undefined}
    />,
  );
}

const shownIbu = (current: RecipeBody) => Number(format("ibu", computeNumbers(current, PRESET)!.ibu));
const radios = (html: string) => html.match(/type="radio"/g)?.length ?? 0;

describe("pack fit panel", () => {
  it("shows both options with the engine's IBU after and the change from the shown IBU now", () => {
    const current = body();
    const html = render(current);
    expect(radios(html)).toBe(2);
    const now = shownIbu(current);
    expect(html).toContain(`IBU now ${now.toFixed(1)}${NBSP}IBU`);
    for (const [massG, quarters, label] of [[175, 7, "7 quarter-packs"], [200, 8, "2 packs"]] as const) {
      const after = shownIbu(updateLine(current, "hops", "h1", { massG }));
      const change = Math.round((after - now) * 10) / 10;
      const sign = change > 0 ? "+" : change < 0 ? "−" : "";
      expect(html).toContain(`${massG}${NBSP}g (${label})`);
      expect(html).toContain(`data-testid="h1-fit-ibu-${quarters}">, ${after.toFixed(1)}${NBSP}IBU (${sign}${Math.abs(change).toFixed(1)})<`);
    }
    expect(html).toMatch(/role="group" aria-labelledby="h1-fit-title"/);
    expect(html).toContain(`id="h1-fit-title" tabindex="-1"`);
  });

  it("blocks Accept with a reason until an amount is picked", () => {
    const html = render(body());
    expect(html).not.toContain("checked");
    expect(html).toMatch(/aria-disabled="true"[^>]*aria-describedby="h1-fit-accept-reason"[^>]*>Accept</);
    expect(html).toContain(TEXT.packFitPickFirst);
    const picked = render(body(), { picked: 175 });
    expect(picked).toMatch(/<button[^>]*>Accept</);
    expect(picked).not.toMatch(/aria-disabled="true"[^>]*>Accept</);
    expect(picked).not.toContain(TEXT.packFitPickFirst);
  });

  it("says a dry hop's rounding changes no IBU and still lists its options", () => {
    const html = render(body({ use: "dryHop", temperatureC: null }));
    expect(html).toContain("Dry-hop rounding changes no IBU");
    expect(html).not.toContain("IBU now");
    expect(html).not.toContain("-fit-ibu-");
    expect(html).not.toContain(`${NBSP}IBU`);
    expect(radios(html)).toBe(2);
  });

  it("says an amount on a quarter already fits, with no radios and no Accept", () => {
    const html = render(body({ massG: 150 }), { packText: "200" });
    expect(html).toContain(`150${NBSP}g already fits 3/4 of a pack`);
    expect(radios(html)).toBe(0);
    expect(html).not.toContain(">Accept<");
  });

  it.each(["0", "12.5"])("shows the field error and no options for pack size %s", (packText) => {
    const html = render(body(), { packText });
    expect(html).toContain("Enter a whole number of grams from 1 to 5000.");
    expect(html).toContain('aria-invalid="true"');
    expect(radios(html)).toBe(0);
  });

  it("keeps the options usable when the numbers can't be computed", () => {
    const html = render(body(), { equipment: null, picked: 200 });
    expect(html.replaceAll("&#x27;", "'")).toContain(TEXT.substituteNoNumbers);
    expect(radios(html)).toBe(2);
    expect(html).not.toMatch(/aria-disabled="true"[^>]*>Accept</);
  });
});
