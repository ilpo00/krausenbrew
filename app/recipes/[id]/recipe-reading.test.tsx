import { hooksOver, mount, unmount } from "./hooks-harness";
import { ebcToSrm } from "@krausenbrew/brew-calc";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import type { SyncStatus } from "../../../lib/outbox/types";
import { newRecipeBody, noSalts, validateRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import { computeNumbers } from "../../../lib/recipe/calc";
import type { StyleOption } from "../../../lib/recipe/style-fit";
import type { WaterProfileOption } from "../../../lib/recipe/water";
import { beerColour, beerTone } from "../../../lib/recipe/workbench";
import { CLONE_WARNING } from "../create/messages";
import { TEXT } from "./messages";
import { BrewArea, RecipeReading } from "./recipe-reading";
import { RecipeView, type Actions } from "./recipe-view";
import { WaterCalculator } from "./water-section";
import { useBrewRun, type BrewResult } from "./use-brew";

vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), ...hooksOver(await original<typeof import("react")>()) }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

afterEach(unmount);

const EQUIPMENT = [{ id: "e1", name: "Brew Monk 30 L", body: PRESET }];
const STYLES: StyleOption[] = [
  { id: "s1", name: "American Pale Ale", body: { ogMin: 1.04, ogMax: 1.048, fgMin: 1.03, fgMax: 1.04, ibuMin: 1, ibuMax: 90, srmMin: 3, srmMax: 40, abvMin: 4, abvMax: 5 } },
];
const PROFILES: WaterProfileOption[] = [
  { id: "src", name: "Tap water", body: { calciumPpm: 50, magnesiumPpm: 10, sodiumPpm: 15, chloridePpm: 30, sulfatePpm: 40, bicarbonatePpm: 122 } },
  { id: "tgt", name: "Hoppy target", body: { calciumPpm: 100, magnesiumPpm: 5, sodiumPpm: 10, chloridePpm: 60, sulfatePpm: 200, bicarbonatePpm: 30 } },
];

const FULL: RecipeBody = {
  ...newRecipeBody("Full pale"),
  styleId: "s1",
  equipmentProfileId: "e1",
  batchSizeL: 21,
  boilTimeMin: 75,
  fermentables: [
    { id: "f1", name: "Pale malt", massKg: 5.25, potentialPpg: 37, colourLovibond: 3, use: "mash", fermentable: true },
    { id: "f2", name: "Honey", massKg: 0.35, potentialPpg: 35, colourLovibond: 1.5, use: "late", fermentable: true, verified: false },
  ],
  hops: [
    { id: "h1", name: "Magnum", form: "pellet", massG: 18, alphaAcidPercent: 12.4, use: "boil", timeMin: 60, temperatureC: null },
    { id: "h2", name: "Citra", form: "pellet", massG: 40, alphaAcidPercent: 13.1, use: "hopStand", timeMin: 20, temperatureC: 80 },
    { id: "h3", name: "Mosaic", form: "leaf", massG: 62.5, alphaAcidPercent: 11.7, use: "dryHop", timeMin: 4, temperatureC: null },
    { id: "h4", name: "Saaz", form: "leaf", massG: 11, alphaAcidPercent: 3.6, use: "firstWort", timeMin: 60, temperatureC: null },
    { id: "h5", name: "Fuggle", form: "leaf", massG: 12, alphaAcidPercent: 4.6, use: "mash", timeMin: 60, temperatureC: null },
  ],
  yeasts: [{ id: "y1", name: "House ale", attenuation: 0.77 }],
  water: {
    sourceProfileId: "src",
    targetProfileId: "tgt",
    mashSalts: { ...noSalts(), gypsum: 4.5, slakedLime: 1.2 },
    spargeSalts: { ...noSalts(), epsomSalt: 2.3 },
  },
  mashSteps: [
    { id: "m1", temperatureC: 62, timeMin: 35 },
    { id: "m2", temperatureC: 72, timeMin: null },
  ],
  misc: [{ id: "x1", name: "Irish moss", amount: 7.5, unit: "g", stage: "boil", timeMin: 12, notes: "Crush it first" }],
  fermentationSteps: [
    { id: "p1", name: "Primary", temperatureC: 19, days: 9 },
    { id: "p2", name: "Warm finish", temperatureC: 23, days: 4 },
  ],
  taste: { bitterness: 4, roast: 2 },
};

const PALE: RecipeBody = { ...FULL, fermentables: [{ ...FULL.fermentables[0], colourLovibond: 2 }] };
const DARK: RecipeBody = { ...FULL, fermentables: [FULL.fermentables[0], { ...FULL.fermentables[0], id: "f9", name: "Roasted barley", massKg: 0.6, colourLovibond: 500 }] };

type Options = { equipment?: typeof EQUIPMENT; readOnly?: boolean };

function read(body: RecipeBody, { equipment = EQUIPMENT, readOnly = false }: Options = {}) {
  return renderToStaticMarkup(
    <RecipeReading
      body={body}
      numbers={computeNumbers(body, equipment[0]?.body ?? null)}
      styleOptions={STYLES}
      equipment={equipment}
      waterProfiles={PROFILES}
      readOnly={readOnly}
      headingRef={{ current: null }}
      notices={null}
      run={IDLE}
      onEdit={() => undefined}
    />,
  );
}

const IDLE = { busy: false, problem: null, start: async () => null, clear: () => undefined };

const plain = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
const items = (html: string) => [...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((match) => plain(match[1]));
const rows = (html: string) => [...html.matchAll(/<details[^>]*>.*?<\/details>/g)].map((match) => match[0]);
const summaries = (html: string) => [...html.matchAll(/<summary>(.*?)<\/summary>/g)].map((match) => plain(match[1]));
const ground = (html: string) => html.match(/<div[^>]*data-testid="recipe-ground"[^>]*>/)![0];

describe("foam area", () => {
  it("shows batch size and strength in v1's rounding, and only the batch size without numbers", () => {
    const abv = computeNumbers(FULL, PRESET)!.abv.toFixed(1);
    expect(read(FULL)).toContain(`>21\u00a0L at ${abv}\u00a0%</p>`);
    expect(read({ ...FULL, yeasts: [] })).toContain(">21\u00a0L</p>");
  });

  it("uses the smaller name size only above 30 characters", () => {
    const heading = (name: string) => read({ ...FULL, name }).match(/<h1[^>]*>/)![0];
    expect(heading("x".repeat(30))).toBe(heading("Pale"));
    expect(heading("x".repeat(31))).not.toBe(heading("Pale"));
  });
});

describe("beer colour", () => {
  it.each([
    ["pale", PALE],
    ["dark", DARK],
  ])("puts the engine's colour and tone on a %s beer", (tone, body) => {
    const srm = ebcToSrm(computeNumbers(body, PRESET)!.ebc);
    expect(beerTone(srm)).toBe(tone);
    const html = read(body);
    expect(ground(html)).toContain(`data-beer="${tone}"`);
    expect(ground(html)).toContain(`--v2-beer:${beerColour(srm)}`);
    expect(html.match(/data-testid="foam-edge"/g)).toHaveLength(1);
  });

  it("has no beer colour and no foam edge without numbers", () => {
    const html = read({ ...FULL, yeasts: [] });
    expect(html).not.toContain("data-beer");
    expect(html).not.toContain("--v2-beer");
    expect(html).not.toContain("foam-edge");
  });
});

describe("amounts", () => {
  it("lists amount, name and use in recipe order", () => {
    const html = read(FULL);
    expect(items(html).slice(0, 9)).toEqual([
      "5.25 kg Pale malt",
      "0.35 kg Honey Late addition",
      "18 g Magnum Boil 60 min",
      "40 g Citra Whirlpool 20 min",
      "62.5 g Mosaic Dry hop",
      "11 g Saaz First wort",
      "12 g Fuggle Mash",
      "1 pack House ale",
      "7.5 g Irish moss Boil 12 min Crush it first",
    ]);
    expect([...html.matchAll(/<h2[^>]*>([^<]*)</g)].map((match) => match[1])).toEqual(["Malt", "Hops", "Yeast", "Misc"]);
  });

  it("never shows a positive amount as 0", () => {
    const tiny: RecipeBody = {
      ...FULL,
      fermentables: [{ ...FULL.fermentables[0], massKg: 0.0004 }],
      hops: [{ ...FULL.hops[0], massG: 0.003 }],
      misc: [{ ...FULL.misc![0], amount: 0.002 }],
    };
    const [malt, hop, , misc] = items(read(tiny));
    expect(malt).toMatch(/^0\.0004 kg /);
    expect(hop).toMatch(/^0\.003 g /);
    expect(misc).toMatch(/^0\.002 g /);
  });

  it("says how to start when there are no ingredients, and leaves empty groups out", () => {
    const html = read({ ...newRecipeBody("New"), equipmentProfileId: "e1" });
    expect(html).toContain(TEXT.readingEmpty);
    expect(html).not.toContain("<h2");
    expect(read(FULL)).not.toContain(TEXT.readingEmpty);
  });
});

describe("rows", () => {
  it("shows four closed rows with their answers", () => {
    const numbers = computeNumbers(FULL, PRESET)!;
    const html = read(FULL);
    expect(rows(html)).toHaveLength(4);
    expect(html).not.toMatch(/<details[^>]*\sopen/);
    expect(summaries(html)).toEqual([
      `Water ${numbers.mashL.toFixed(1)} L + ${numbers.spargeL.toFixed(1)} L`,
      "Mash 2 steps",
      "Fermentation 13 days",
      "All the numbers",
    ]);
  });

  it("answers for one mash step, one day, no fermentation steps and no sparge", () => {
    const one = {
      ...FULL,
      mashSteps: [{ id: "m1", temperatureC: 67, timeMin: 60 }],
      fermentationSteps: [{ id: "p1", name: "Primary", temperatureC: 19, days: 1 }],
    };
    expect(summaries(read(one)).slice(1, 3)).toEqual(["Mash 67 °C", "Fermentation 1 day"]);
    expect(summaries(read({ ...one, fermentationSteps: [] }))[2]).toBe("Fermentation Not set");

    const numbers = { ...computeNumbers(FULL, PRESET)!, mashL: 30.2, spargeL: 0.04 };
    const html = renderToStaticMarkup(
      <RecipeReading body={FULL} numbers={numbers} styleOptions={[]} equipment={EQUIPMENT} waterProfiles={[]} readOnly={false} headingRef={{ current: null }} notices={null} run={IDLE} onEdit={() => undefined} />,
    );
    expect(summaries(html)[0]).toBe("Water 30.2 L");
  });

  it("gives v1's reason instead of numbers, and no water answer", () => {
    const noYeast = read({ ...FULL, yeasts: [] });
    expect(summaries(noYeast)[0]).toBe("Water");
    expect(plain(rows(noYeast)[3])).toContain(TEXT.needMore);
    const noEquipment = rows(read(FULL, { equipment: [] }))[3];
    expect(plain(noEquipment)).toContain(TEXT.noEquipment);
    expect(noEquipment).toContain('href="/equipment"');
  });
});

describe("parity with v1", () => {
  const NOOP = new Proxy({}, { get: () => () => undefined }) as Actions;
  const v1 = renderToStaticMarkup(
    <RecipeView body={FULL} styleOptions={STYLES} equipment={EQUIPMENT} waterProfiles={PROFILES} ingredients={[]} numbers={computeNumbers(FULL, PRESET)} adding={null} substituting={null} fitting={null} targeting={false} actions={NOOP} />,
  ) + renderToStaticMarkup(<WaterCalculator body={FULL} profiles={PROFILES} numbers={computeNumbers(FULL, PRESET)} edit={() => undefined} />);
  const v2 = read(FULL);
  const [water, mash, fermentation, all] = rows(v2).map(plain);
  const marked = (html: string, id: string) => {
    const match = html.match(new RegExp(`<(\\w+)[^>]*data-testid="${id}"[^>]*>(.*?)</\\1>`));
    return match && plain(match[2]);
  };
  const testIds = (pattern: RegExp) => [...v1.matchAll(/data-testid="([^"]+)"/g)].map((match) => match[1]).filter((id) => pattern.test(id));
  const input = (id: string) => v1.match(new RegExp(`<input[^>]*id="${id}"[^>]*value="([^"]*)"`))![1];

  it("uses a fixture the validator accepts", () => {
    expect(validateRecipeBody(FULL)).toBe(true);
  });

  it("keeps every result, style range, attenuation line and water ion", () => {
    const ids = testIds(/^(number|range|attenuation|water)-?/);
    expect(ids.filter((id) => id.startsWith("number-"))).toHaveLength(9);
    expect(ids.filter((id) => id.startsWith("range-"))).toHaveLength(5);
    expect(ids).toContain("attenuation-hint");
    expect(ids.filter((id) => id.startsWith("water-"))).toHaveLength(48);
    for (const id of ids) expect([id, marked(v2, id)]).toEqual([id, marked(v1, id)]);
  });

  it("keeps salts, steps, boil time, dry hop total, ingredient facts and taste", () => {
    expect(water).toContain(`Gypsum, mash ${input("water-mash-gypsum")} g`);
    expect(water).toContain(`Slaked lime, mash ${input("water-mash-slakedLime")} g`);
    expect(water).toContain(`Epsom salt, sparge ${input("water-sparge-epsomSalt")} g`);
    expect(water).not.toContain("Canning salt");
    for (const name of ["Tap water", "Hoppy target", TEXT.waterUnverified]) expect(water).toContain(name);
    expect(mash).toContain(`Step 1 ${input("m1-temperature")} °C, ${input("m1-time")} min`);
    expect(mash).toMatch(new RegExp(`Step 2 ${input("m2-temperature")} °C$`));
    expect(fermentation).toContain(`Primary ${input("p1-temperature")} °C, ${input("p1-days")} days`);
    expect(fermentation).toContain(`Warm finish ${input("p2-temperature")} °C, ${input("p2-days")} days`);
    expect(all).toContain(`Boil time ${input("recipe-boil")} min`);

    const dryHop = plain(v1).match(/Dry hop 62\.5 g\. Typical for a pale ale at 21 L: \S+ g General guidance, not an engine result/)![0];
    expect(all).toContain(dryHop);

    const text = plain(v1);
    for (const line of FULL.fermentables) {
      const [, ppg, ebc] = text.match(new RegExp(`${line.name} (?:unverified )?(\\S+ PPG) · (\\S+ EBC)`))!;
      expect(all).toContain(`${line.name} ${ppg}, ${ebc}${line.verified === false ? ", unverified" : ""}`);
    }
    for (const line of FULL.hops) {
      const alpha = text.match(new RegExp(`${line.name} α (\\S+ %)`))![1];
      expect(all).toContain(`${line.name} Alpha acid ${alpha}`);
    }
    expect(all).toContain(`House ale Attenuation ${input("y1-attenuation")} %`);
    expect(all.split(TEXT.unverifiedHelp)).toHaveLength(2);
    const taste = (key: string) => v1.match(new RegExp(`id="taste-${key}".*?<option value="(\\d)" selected`))![1];
    expect(all).toContain(`Bitterness ${taste("bitterness")} of 5`);
    expect(all).toContain(`Roast ${taste("roast")} of 5`);
    expect(all).not.toContain("Sweetness");
  });

  it("says the out-of-range verdict in visible words and keeps the ion tables on the foam panel", () => {
    expect(marked(v2, "range-og")).toMatch(/Above style range$/);
    expect(marked(v2, "range-fg")).toMatch(/Below style range$/);
    expect(marked(v2, "range-ibu")).not.toMatch(/style range/);
    expect(v2).not.toMatch(/role="img"[^>]*aria-label="[^"]*style range/);
    const before = v2.slice(0, v2.indexOf("<table"));
    expect(v2.match(/<table/g)).toHaveLength(2);
    const inPanel = before.slice(before.lastIndexOf('data-testid="water-panel"'));
    expect(before).toContain('data-testid="water-panel"');
    expect(inPanel).not.toContain("</div>");
  });

  it("binds every unit with a non-breaking space and uses no middle dot", () => {
    expect(v2.replace(/<[^>]+>/g, "|")).not.toMatch(/\d (?:%|°C|kg|g|L|min|EBC|IBU|PPG|days?|packs?)(?![\w])/);
    expect(v2).not.toContain("·");
  });
});

describe("clone and notes", () => {
  it("shows the clone warning and notes as text", () => {
    const html = read({ ...FULL, clone: true, cloneOf: "Famous Ale", notes: "First line\nSecond <b>line</b>" });
    expect(plain(html)).toContain(`${CLONE_WARNING} Clone of Famous Ale`);
    expect(html).toContain("First line\nSecond &lt;b&gt;line&lt;/b&gt;");
    expect(html).toMatch(/<h2[^>]*>Notes<\/h2>/);
    expect(read(FULL)).not.toContain(CLONE_WARNING);
    expect(read(FULL)).not.toMatch(/>Notes</);
  });
});

describe("Brew this", () => {
  const button = (html: string) => html.match(/<button[^>]*>Brew this<\/button>/)![0];

  it("is unavailable with v1's reason in a read-only tab and without numbers", () => {
    expect(button(read(FULL))).not.toContain("aria-disabled");
    const readOnly = read(FULL, { readOnly: true });
    expect(button(readOnly)).toContain('aria-disabled="true"');
    expect(plain(readOnly)).toContain(TEXT.brewReadOnly);
    const noNumbers = read({ ...FULL, yeasts: [] });
    expect(button(noNumbers)).toContain('aria-disabled="true"');
    expect(plain(noNumbers)).toContain(TEXT.brewNeedsNumbers);
  });

  type Area = { props: { children: [{ props: { onClick: () => Promise<void> } }, unknown, { props: { ref: { current: unknown } } } | null] } };

  const Brewing = ({ brew }: { brew: () => Promise<BrewResult> }) => BrewArea({ canBrew: true, readOnly: false, run: useBrewRun(brew) });
  const unsaved = (status: SyncStatus, reason: string | null = null): BrewResult => ({ ok: false, reason: "unsaved", save: { status, reason, localStoreFailed: false } });
  const because = (why: string) => `This recipe couldn't be saved, so no batch was started: ${why}.`;

  it.each([
    ["rejected", async () => unsaved("rejected", "unknown_reference"), because("its style or equipment is gone")],
    ["signed out", async () => unsaved("auth-required"), because("sign in to sync it")],
    ["offline", async () => unsaved("local-only"), because("the server couldn't be reached")],
    ["failed", async (): Promise<BrewResult> => ({ ok: false, reason: "failed" }), TEXT.brewFailed],
    ["thrown", async (): Promise<BrewResult> => Promise.reject(new Error("no")), TEXT.brewFailed],
  ])("shows one focused alert when a brew is %s", async (_case, brew, message) => {
    const view = mount(Brewing, { brew });
    const area = () => view.render() as unknown as Area;
    const first = area();
    view.flushEffects();
    first.props.children[0].props.onClick();
    await new Promise((resolve) => setTimeout(resolve));
    const failed = area();
    const focus = vi.fn();
    failed.props.children[2]!.props.ref.current = { focus };
    view.flushEffects();
    expect(focus).toHaveBeenCalledTimes(1);
    const html = renderToStaticMarkup(view.render());
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(plain(html)).toBe(`Brew this ${message}`);
    expect(push).not.toHaveBeenCalled();
  });

  it("opens the new batch when a brew starts", async () => {
    const view = mount(Brewing, { brew: async () => ({ ok: true, id: "b1" }) });
    await (view.render() as unknown as Area).props.children[0].props.onClick();
    await new Promise((resolve) => setTimeout(resolve));
    expect(push).toHaveBeenCalledWith("/batches/b1");
  });
});
