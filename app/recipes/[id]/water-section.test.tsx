import { calculateWater } from "@krausenbrew/brew-calc";
import { fermentables, hops, yeasts } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import { newRecipeBody, noSalts, type RecipeBody } from "../../../lib/recipe/body";
import { computeNumbers } from "../../../lib/recipe/calc";
import { addLine, newLine } from "../../../lib/recipe/edit";
import { computeWater, type WaterProfileOption } from "../../../lib/recipe/water";
import { toEngineSource } from "../../../lib/water/body";
import { TEXT } from "./messages";
import { WaterCalculator, WaterSection } from "./water-section";

const SOURCE: WaterProfileOption = {
  id: "src",
  name: "Tap",
  body: { calciumPpm: 50, magnesiumPpm: 10, sodiumPpm: 15, chloridePpm: 30, sulfatePpm: 40, bicarbonatePpm: 122 },
};
const TARGET: WaterProfileOption = {
  id: "tgt",
  name: "Pale ale",
  body: { calciumPpm: 100, magnesiumPpm: 5, sodiumPpm: 10, chloridePpm: 60, sulfatePpm: 200, bicarbonatePpm: 30 },
};

function filled(): RecipeBody {
  let body = newRecipeBody("Pale ale");
  body = { ...body, equipmentProfileId: "e1" };
  body = addLine(body, "fermentables", { ...newLine({ type: "fermentable", ...fermentables[0] }, "f", 60), massKg: 5 });
  body = addLine(body, "hops", { ...newLine({ type: "hop", ...hops[0] }, "h", 60), massG: 30 });
  return addLine(body, "yeasts", newLine({ type: "yeast", ...yeasts[0] }, "y", 60));
}

function withWater(patch: Partial<RecipeBody["water"]>): RecipeBody {
  const body = filled();
  return { ...body, water: { ...body.water, ...patch } };
}

function render(body: RecipeBody, profiles: WaterProfileOption[] = [SOURCE, TARGET]) {
  return renderToStaticMarkup(
    <WaterCalculator body={body} profiles={profiles} numbers={computeNumbers(body, PRESET)} edit={() => undefined} />,
  );
}

const cell = (html: string, testId: string) => html.match(new RegExp(`data-testid="${testId}">([^<]*)<`))?.[1];

afterEach(() => vi.unstubAllGlobals());

describe("water section", () => {
  it("lists the six salts for mash and sparge with exact names and no excluded features", () => {
    const html = render(filled());
    const labels = [...html.matchAll(/<label[^>]*>([^<]*)<\/label>/g)].map((m) => m[1]);
    const salts = ["Gypsum", "Calcium chloride", "Epsom salt", "Canning salt", "Baking soda", "Slaked lime"];
    const expected = salts.flatMap((salt) => [`${salt} (g), mash`, `${salt} (g), sparge`]);
    expect(labels.filter((label) => label.includes("(g)"))).toEqual(expected);
    expect(html.match(/<tbody>/g)).toHaveLength(1);
    expect(html).not.toMatch(/acid|dilution|\bph\b/i);
    expect(html).toContain('href="/water"');
  });

  it("offers None selected and the profile names, and shows a message with no source", () => {
    const html = render(filled());
    expect(html.match(/>None selected</g)).toHaveLength(2);
    expect(html).toContain(">Tap</option>");
    expect(html).toContain(TEXT.waterNoSource);
    expect(html).not.toContain("<caption>Mash");
  });

  it("links to /water from the empty state", () => {
    const html = render(filled(), []);
    expect(html).toMatch(/No water profiles yet\. [^<]*<a[^>]*href="\/water"[^>]*>\s*water page\s*<\/a>/);
    expect(render(filled())).not.toContain("No water profiles yet");
  });

  it("shows a message instead of numbers when there are no volumes", () => {
    const body = { ...newRecipeBody("x"), water: { ...newRecipeBody("x").water, sourceProfileId: "src" } };
    const html = render(body);
    expect(html).toContain(TEXT.waterNeedMore);
    expect(html).not.toContain('data-testid="water-mash-calcium"');
  });

  it("recomputes ppm from the body without any fetch", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const none = render(withWater({ sourceProfileId: "src" }));
    const gypsum = render(withWater({ sourceProfileId: "src", mashSalts: { ...noSalts(), gypsum: 4 } }));
    expect(cell(none, "water-mash-calcium")).toBe("50");
    expect(cell(gypsum, "water-mash-calcium")).not.toBe("50");
    expect(cell(gypsum, "water-sparge-calcium")).toBe("50");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows the unverified marker only when slaked lime is in the stage", () => {
    const gypsumOnly = render(withWater({ sourceProfileId: "src", mashSalts: { ...noSalts(), gypsum: 4 } }));
    expect(gypsumOnly).not.toContain("unverified");
    const bakingSoda = render(withWater({ sourceProfileId: "src", spargeSalts: { ...noSalts(), bakingSoda: 1 } }));
    expect(bakingSoda).not.toContain("unverified");
    const lime = render(withWater({ sourceProfileId: "src", spargeSalts: { ...noSalts(), slakedLime: 1 } }));
    expect(lime.match(/>unverified</g)).toHaveLength(1);
    expect(lime).toContain('aria-label="Unverified, ppm as CaCO₃"');
    expect(lime).toContain(TEXT.waterUnverified.replace("'", "&#x27;"));
  });

  it("names a reference tool and not Grainfather in the unverified note", () => {
    const lime = render(withWater({ sourceProfileId: "src", spargeSalts: { ...noSalts(), slakedLime: 1 } }));
    expect(TEXT.waterUnverified).toContain("a reference tool");
    expect(TEXT.waterUnverified).not.toMatch(/Grainfather/i);
    expect(lime).toContain(TEXT.waterUnverified.replace("'", "&#x27;"));
    expect(lime).not.toMatch(/Grainfather/i);
  });

  it("shows result, target and signed difference per row at 0 dp from the engine", () => {
    const body = withWater({ sourceProfileId: "src", targetProfileId: "tgt", mashSalts: { ...noSalts(), gypsum: 4 } });
    const html = render(body);
    const numbers = computeNumbers(body, PRESET)!;
    const base = {
      mashSalts: body.water.mashSalts,
      spargeSalts: body.water.spargeSalts,
      mashVolumeL: numbers.mashL,
      spargeVolumeL: numbers.spargeL,
    };
    const got = calculateWater({ source: toEngineSource(SOURCE.body), ...base }).mash;
    const want = calculateWater({
      source: toEngineSource(TARGET.body),
      ...base,
      mashSalts: noSalts(),
      spargeSalts: noSalts(),
    }).mash;
    expect(cell(html, "water-mash-calcium")).toBe(String(Math.round(got.calciumPpm)));
    expect(cell(html, "water-mash-calcium-target")).toBe("100");
    const diff = Math.round(got.calciumPpm) - 100;
    expect(cell(html, "water-mash-calcium-diff")).toBe(diff === 0 ? "0" : `${diff > 0 ? "+" : "−"}${Math.abs(diff)}`);
    expect(cell(html, "water-mash-sulfate-target")).toBe(String(Math.round(want.sulfatePpm)));
    expect(cell(html, "water-mash-so4-cl-target")).toBe(want.sulfateToChlorideRatio.toFixed(1));
    expect(cell(html, "water-sparge-ra-target")).toBeDefined();
  });

  it("rounds 117.45 down to 117 and renders no decimals", () => {
    const profile: WaterProfileOption = { ...SOURCE, body: { ...SOURCE.body, calciumPpm: 117.45 } };
    const html = render(withWater({ sourceProfileId: "src" }), [profile]);
    expect(cell(html, "water-mash-calcium")).toBe("117");
    expect(html).not.toContain("117.45");
  });

  it("shows no result when the stored profile id no longer exists, and keeps None selected", () => {
    const html = render(withWater({ sourceProfileId: "gone", targetProfileId: "gone" }));
    expect(html).toContain(TEXT.waterNoSource);
    expect(html).not.toContain('data-testid="water-mash-calcium"');
    expect(html).not.toMatch(/value="[^"]+" selected/);
  });

  it("groups the target picker into profiles and presets and keeps presets out of the source picker", () => {
    const html = render(filled());
    const [source, target] = html.split('id="recipe-water-target"');
    expect(source).not.toContain("optgroup");
    expect(source).not.toContain("preset:");
    expect(target).toContain('<optgroup label="Your profiles">');
    expect(target).toContain('<optgroup label="Built-in presets">');
    expect(target).toContain('value="preset:ipa"');
  });

  it("shows None selected for a vanished preset id", () => {
    const html = render(withWater({ sourceProfileId: "src", targetProfileId: "preset:gone" }));
    expect(html.split('id="recipe-water-target"')[1]).toContain('<option value="" selected="">None selected</option>');
    expect(html).not.toContain("calcium-target");
  });

  it("shows a dash for an unset ion and its dependent rows and numbers for the rest", () => {
    const html = render(withWater({ sourceProfileId: "src", targetProfileId: "preset:wheat" }));
    for (const key of ["magnesium", "sodium", "ra"]) {
      expect(cell(html, `water-mash-${key}-target`)).toBe("–");
      expect(cell(html, `water-mash-${key}-diff`)).toBe("–");
    }
    expect(cell(html, "water-mash-calcium-target")).toBe("60");
    expect(cell(html, "water-mash-calcium-diff")).toMatch(/^[+−]?\d/);
    expect(cell(html, "water-mash-so4-cl-target")).not.toBe("–");
  });

  it("notes once that a built-in preset's values are typical, with and without a source water", () => {
    for (const sourceProfileId of ["src", null]) {
      const html = render(withWater({ sourceProfileId, targetProfileId: "preset:ipa" }));
      expect(html.split("Typical values, not yet checked against a cited source.")).toHaveLength(2);
    }
  });

  it("shows no preset note for no target, an own profile or an unknown preset", () => {
    for (const targetProfileId of [null, "tgt", "preset:gone"]) {
      const html = render(withWater({ sourceProfileId: "src", targetProfileId }));
      expect(html).not.toContain("Typical values");
    }
  });
});

describe("water summary", () => {
  const summary = (body: RecipeBody) =>
    renderToStaticMarkup(<WaterSection body={body} profiles={[SOURCE, TARGET]} numbers={computeNumbers(body, PRESET)} edit={() => undefined} />);

  it("lists only the added salts, with no inputs on the page", () => {
    const html = summary(withWater({ sourceProfileId: "src", targetProfileId: "tgt", mashSalts: { ...noSalts(), gypsum: 4.2 } }));
    expect(html).toContain("Tap to Pale ale");
    expect(html).toContain("Gypsum 4.2 g");
    expect(html).not.toContain("<input");
    expect(html).toContain(">Water calculator</button>");
    expect(summary(filled())).toContain(TEXT.waterNoAdditions);
  });
});
