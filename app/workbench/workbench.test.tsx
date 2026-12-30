import { calculateRecipe } from "@krausenbrew/brew-calc";
import { catalog, starters } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PRESET } from "../../lib/equipment/preset";
import { toEngineInputs } from "../../lib/recipe/body";
import { NBSP } from "../../lib/recipe/fields";
import { starterToBody } from "../../lib/recipe/starter";
import { format } from "../../lib/recipe/style-fit";
import { starterAmounts, targetRange } from "../../lib/recipe/workbench";
import { Workbench } from "./workbench";

const starter = starters[0];
const html = renderToStaticMarkup(<Workbench starter={starter} />);

function tags(name: string) {
  return html.match(new RegExp(`<${name}\\b[^>]*>`, "g")) ?? [];
}

function labelText(id: string) {
  const match = html.match(new RegExp(`<label for="${id}">(.*?)</label>`));
  return match?.[1].replace(/<[^>]+>/g, "");
}

describe("Workbench server markup", () => {
  it("shows the starter's numbers, a range input and output per line, and the yeast and mash temperature", () => {
    const { recipe, equipment } = toEngineInputs(starterToBody(starter), PRESET);
    const result = calculateRecipe(recipe, equipment);
    expect(html).toContain(`>${format("og", result.og)}</dd>`);
    expect(html).toContain(`>${format("fg", result.fg)}</dd>`);
    expect(html).toContain(`>${format("abv", result.abv)}${NBSP}%</dd>`);
    expect(html).toContain(`>${format("ibu", result.ibu)}${NBSP}IBU</dd>`);
    expect(html).toContain(`>${format("ebc", result.ebc)}${NBSP}EBC</dd>`);

    const inputs = tags("input");
    expect(inputs).toHaveLength(3 + starter.fermentables.length + starter.hops.length);
    const malts = inputs.slice(3, 3 + starter.fermentables.length);
    const hops = inputs.slice(3 + starter.fermentables.length);
    for (const input of malts) expect(input).toMatch(/type="range".*min="0" max="8" step="0.05"/);
    for (const input of hops) expect(input).toMatch(/type="range".*min="0" max="150" step="1"/);
    for (const input of inputs) {
      const id = input.match(/id="([^"]+)"/)?.[1];
      expect(labelText(id!)).toBeTruthy();
      expect(html).toContain(`<output for="${id}" aria-live="off">`);
    }
    expect(malts[0]).toContain(`aria-valuetext="${starter.fermentables[0].massKg.toFixed(2)}${NBSP}kg"`);
    expect(hops[0]).toContain(`aria-valuetext="${starter.hops[0].massG}${NBSP}g"`);
    expect(tags("output")).toHaveLength(inputs.length);
    expect(html).toContain(`>${starter.fermentables[0].massKg.toFixed(2)}${NBSP}kg</output>`);

    const yeast = catalog.find((item) => item.type === "yeast" && item.id === starter.yeast)!;
    expect(html).toContain(`Yeast: ${yeast.name} · mash ${starter.mashTemperatureC}${NBSP}°C.`);
    expect(html).toContain(`Try it · ${PRESET.batchSizeL} L on a 30 L all-in-one`);
    expect(html).toContain(`>${starter.name}</h2>`);
  });

  it("has one polite live region, silent outputs, a hidden swatch, distinct hop labels and hidden controls", () => {
    expect(html.match(/aria-live="polite"/g)).toHaveLength(1);
    expect(tags("output").every((tag) => tag.includes('aria-live="off"'))).toBe(true);
    expect(html).toMatch(/<div class="[^"]*swatch[^"]*" aria-hidden="true" style="background:#[0-9A-F]{6}"/);
    const hopLabels = tags("input")
      .slice(3 + starter.fermentables.length)
      .map((input) => labelText(input.match(/id="([^"]+)"/)![1]));
    expect(hopLabels).toEqual(["Citra Boil 60 min", "Citra Whirlpool 20 min", "Citra Dry hop"]);
    expect(tags("input").every((tag) => / hidden=""/.test(tag))).toBe(true);
    expect(tags("button")).toHaveLength(1);
    expect(tags("button")[0]).toMatch(/type="button".* hidden=""/);
  });

  it("has a Targets group with IBU and OG sliders over their reachable ranges at the engine's values, hidden, a disabled EBC target and no reason line", () => {
    const { recipe, equipment } = toEngineInputs(starterToBody(starter), PRESET);
    const result = calculateRecipe(recipe, equipment);
    const amounts = starterAmounts(starter);
    expect(html).toMatch(/<h3 class="[^"]*">Targets<\/h3>/);
    expect(html.indexOf(">Targets</h3>")).toBeLessThan(html.indexOf(">Malt</h3>"));
    const targets = tags("input").slice(0, 2);
    const expected = [
      { key: "ibu", label: "Target IBU", text: `${format("ibu", result.ibu)}${NBSP}IBU` },
      { key: "og", label: "Target OG", text: format("og", result.og) },
    ] as const;
    for (const [index, { key, label, text }] of expected.entries()) {
      const input = targets[index];
      const id = input.match(/id="([^"]+)"/)![1];
      const range = targetRange(starter, amounts, key)!;
      expect(id).toMatch(new RegExp(`-target-${key}$`));
      expect(labelText(id)).toBe(label);
      expect(input).toContain('type="range"');
      expect(input).toContain(`min="${range.min}" max="${range.max}" step="${range.step}"`);
      expect(input).toContain(`aria-valuetext="${text}"`);
      expect(input).toMatch(/ hidden=""/);
      expect(input).not.toContain("disabled");
      expect(html).toContain(`<output for="${id}" aria-live="off">${text}</output>`);
    }
    expect(targetRange(starter, amounts, "ebc")).toBeNull();
    const ebc = tags("input")[2];
    const ebcId = ebc.match(/id="([^"]+)"/)![1];
    expect(ebcId).toMatch(/-target-ebc$/);
    expect(ebc).toContain("disabled");
    expect(labelText(ebcId)).toBe("Target EBC set by the malts");
    expect(html.match(/aria-live="polite"/g)).toHaveLength(1);
    for (const reason of [
      "No hops in this recipe can add bitterness.",
      "Add some malt before setting a gravity.",
      "This grain bill can&#x27;t reach that colour.",
      "That needs more of one ingredient than its slider allows.",
    ]) {
      expect(html).not.toContain(reason);
    }
  });

  it("names no reference tool and no style guideline", () => {
    expect(html).not.toMatch(/Grainfather/i);
    expect(html).not.toMatch(/BJCP/i);
  });

  it("gives two workbenches on one page distinct ids", () => {
    const two = renderToStaticMarkup(
      <>
        <Workbench starter={starter} />
        <Workbench starter={starter} />
      </>,
    );
    const ids = [...two.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
