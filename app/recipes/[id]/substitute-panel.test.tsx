import { hooksOver, mount, unmount } from "./hooks-harness";
import { fermentables, hops, yeasts } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import { addLine, newLine, type Line, type Source } from "../../../lib/recipe/edit";
import { newRecipeBody, type HopLine, type RecipeBody } from "../../../lib/recipe/body";
import { computeNumbers } from "../../../lib/recipe/calc";
import { replaceLine, replacementLine, substitute } from "../../../lib/recipe/substitute";
import type { StyleOption } from "../../../lib/recipe/style-fit";
import { TEXT } from "./messages";
import { RecipeView, type Actions } from "./recipe-view";
import { AddPanel } from "./add-panel";
import { SubstitutePanel, SubstitutePreview } from "./substitute-panel";

vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  return { ...real, ...hooksOver(real) };
});

afterEach(unmount);

const NOOP: Actions = {
  edit: () => undefined,
  mash: { add: () => undefined, remove: () => undefined, move: () => undefined },
  misc: { add: () => undefined, remove: () => undefined },
  fermentation: { add: () => undefined, remove: () => undefined, move: () => undefined },
  openAdd: () => undefined,
  closeAdd: () => undefined,
  pick: () => undefined,
  remove: () => undefined,
  move: () => undefined,
  openSubstitute: () => undefined,
  closeSubstitute: () => undefined,
  substitute: () => undefined,
  openPackFit: () => undefined,
  closePackFit: () => undefined,
  fitPack: () => undefined,
  openFitTarget: () => undefined,
  closeFitTarget: () => undefined,
  applyFitTarget: () => undefined,
  scaled: () => undefined,
};

const NBSP = " ";
const catalogueHop = hops.find((item) => !item.verified)!;
const catalogueMalt = fermentables.find((item) => !item.verified)!;
const hopSource: Source = { type: "hop", ...catalogueHop };
const maltSource: Source = { type: "fermentable", ...catalogueMalt };
const STYLE: StyleOption = {
  id: "s1",
  name: "House pale",
  body: { ogMin: 1.04, ogMax: 1.048, fgMin: 1.008, fgMax: 1.012, ibuMin: 20, ibuMax: 40, srmMin: 3, srmMax: 6, abvMin: 4, abvMax: 5 },
};

function body(hopOver: Partial<HopLine> = {}): RecipeBody {
  const malt = newLine({ type: "fermentable", ...fermentables[0] }, "f1", 60);
  const other = newLine({ type: "fermentable", ...fermentables[1] }, "f2", 60);
  const hop = newLine({ type: "hop", ...hops[0] }, "h1", 60);
  const second = newLine({ type: "hop", ...hops[1] }, "h2", 60);
  const yeast = newLine({ type: "yeast", ...catalogueYeast() }, "y1", 60);
  let next: RecipeBody = { ...newRecipeBody("Pale ale"), equipmentProfileId: "e1", styleId: "s1" };
  next = addLine(next, "fermentables", { ...malt, massKg: 5, use: "mash" } as Line);
  next = addLine(next, "fermentables", { ...other, massKg: 0.5, use: "late" } as Line);
  next = addLine(next, "hops", { ...hop, massG: 30, timeMin: 20, use: "hopStand", temperatureC: 80, form: "leaf", ...hopOver } as Line);
  next = addLine(next, "hops", { ...second, massG: 20, timeMin: 10 } as Line);
  return addLine(next, "yeasts", yeast);
}

function catalogueYeast() {
  return yeasts[0];
}

type PreviewArgs = {
  kind: "hops" | "fermentables";
  id: string;
  picked: Source;
  amount?: "keep-amount" | "keep-ibu";
  style?: StyleOption | null;
  body?: RecipeBody;
};

function preview({ kind, id, picked, amount = "keep-amount", style = STYLE, body: given }: PreviewArgs) {
  const current = given ?? body();
  const line = current[kind].find((item) => item.id === id)!;
  return renderToStaticMarkup(
    <SubstitutePreview
      kind={kind}
      line={line}
      picked={picked}
      amount={amount}
      body={current}
      equipment={PRESET}
      style={style ?? undefined}
      onAmount={() => undefined}
      onAccept={() => undefined}
      onChoose={() => undefined}
      onCancel={() => undefined}
    />,
  );
}

describe("substitute helpers", () => {
  it("keeps position, carries the process fields and generates a new id", () => {
    const current = body();
    const old = current.hops[0];
    const line = replacementLine(old, hopSource, "new-id", 60) as HopLine;
    expect(line).toMatchObject({ id: "new-id", name: catalogueHop.name, form: "leaf", use: "hopStand", timeMin: 20, temperatureC: 80, massG: 30 });
    const next = replaceLine(current, "hops", old.id, line);
    expect(next.hops.map((item) => item.id)).toEqual(["new-id", "h2"]);
    expect(next.fermentables).toBe(current.fermentables);
  });

  it("carries the use and mass of a fermentable", () => {
    const current = body();
    const next = substitute(current, PRESET, "fermentables", "f2", maltSource, "keep-amount", "n")!;
    expect(next.fermentables.map((item) => item.id)).toEqual(["f1", "n"]);
    expect(next.fermentables[1]).toMatchObject({ use: "late", massKg: 0.5, name: catalogueMalt.name });
    expect(substitute(current, PRESET, "fermentables", "f2", maltSource, "keep-ibu", "n")).toBeNull();
  });
});

describe("substitute control", () => {
  it("is on hop and fermentable lines and not on yeast lines", () => {
    const current = body();
    const html = renderToStaticMarkup(
      <RecipeView body={current} styleOptions={[STYLE]} equipment={[{ id: "e1", name: "Brew Monk", body: PRESET }]} waterProfiles={[]} ingredients={[]} numbers={computeNumbers(current, PRESET)} adding={null} substituting={null} fitting={null} targeting={false} actions={NOOP} />,
    );
    expect(html.match(/>Substitute</g)).toHaveLength(4);
    expect(html).toContain(`aria-label="Substitute ${hops[0].name}"`);
    expect(html).toContain('id="f1-substitute"');
    expect(html).not.toContain('id="y1-substitute"');
  });

  it("opens the picker for the substituting line only", () => {
    const current = body();
    const html = renderToStaticMarkup(
      <RecipeView body={current} styleOptions={[STYLE]} equipment={[]} waterProfiles={[]} ingredients={[]} numbers={null} adding={null} substituting={{ kind: "hops", id: "h2" }} fitting={null} targeting={false} actions={NOOP} />,
    );
    expect(html).toContain(`Search replacements for ${current.hops[1].name}`);
    expect(html).toContain("unverified");
    expect(html.match(/Search replacements for/g)).toHaveLength(1);
  });
});

describe("substitute preview", () => {
  it("shows before and after values equal to computeNumbers", () => {
    const current = body();
    const after = computeNumbers(substitute(current, PRESET, "hops", "h1", hopSource, "keep-amount", "preview")!, PRESET)!;
    const before = computeNumbers(current, PRESET)!;
    const html = preview({ kind: "hops", id: "h1", picked: hopSource });
    expect(html).toContain(`data-testid="sub-before-og">${before.og.toFixed(3)}<`);
    expect(html).toContain(`data-testid="sub-after-og">${after.og.toFixed(3)}<`);
    expect(html).toContain(`data-testid="sub-before-ibu">${before.ibu.toFixed(1)}${NBSP}IBU<`);
    expect(html).toContain(`data-testid="sub-after-ibu">${after.ibu.toFixed(1)}${NBSP}IBU<`);
    expect(html).toContain(`data-testid="sub-before-ebc">${before.ebc.toFixed(1)}${NBSP}EBC<`);
    expect(html).toContain(`data-testid="sub-after-ebc">${after.ebc.toFixed(1)}${NBSP}EBC<`);
    expect(html).toContain('data-testid="sub-after-fit-ibu"');
  });

  it("names out-of-range values with units", () => {
    expect(preview({ kind: "hops", id: "h1", picked: hopSource })).toMatch(/aria-label="OG (above|below) style range, \d\.\d{3} SG vs 1\.040 to 1\.048 SG"/);
  });

  it("says no style is selected instead of a fit", () => {
    const html = preview({ kind: "hops", id: "h1", picked: hopSource, style: null });
    expect(html).toContain(TEXT.substituteNoStyle);
    expect(html).not.toContain("sub-after-fit");
  });

  it("offers keep IBU as aria-disabled with a reason for a dry hop", () => {
    const html = preview({ kind: "hops", id: "h1", picked: hopSource, body: body({ use: "dryHop", temperatureC: null }) });
    expect(html).toMatch(/<input[^>]*aria-disabled="true"[^>]*value="keep-ibu"/);
    expect(html).toContain(TEXT.keepIbuDry);
    expect(html).not.toMatch(/<input[^>]* disabled/);
  });

  it("offers keep IBU with its mass for a boil hop and defaults to keep amount", () => {
    const html = preview({ kind: "hops", id: "h2", picked: hopSource });
    expect(html).not.toMatch(/<input[^>]*aria-disabled[^>]*value="keep-ibu"/);
    expect(html).toMatch(/Keep IBU \(\d+\.\d g\)/);
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="keep-amount"/);
  });

  it("offers keep amount only for a fermentable", () => {
    const html = preview({ kind: "fermentables", id: "f1", picked: maltSource });
    expect(html).toContain("Keep amount");
    expect(html).not.toContain("keep-ibu");
    expect(html).toContain('data-testid="sub-after-og"');
    expect(html).toContain('data-testid="sub-after-ebc"');
  });

  it("carries the unverified wording only for an unverified pick", () => {
    expect(preview({ kind: "hops", id: "h1", picked: hopSource })).toContain(TEXT.unverifiedHelp);
    const verified = { ...hopSource, verified: true } as Source;
    expect(preview({ kind: "hops", id: "h1", picked: verified })).not.toContain(TEXT.unverifiedHelp);
  });

  it("blocks Accept with a reason when the numbers can't be computed", () => {
    const current = { ...body(), equipmentProfileId: null };
    const html = renderToStaticMarkup(
      <SubstitutePreview kind="hops" line={current.hops[0]} picked={hopSource} amount="keep-amount" body={current} equipment={null} style={undefined} onAmount={() => undefined} onAccept={() => undefined} onChoose={() => undefined} onCancel={() => undefined} />,
    );
    expect(html.replaceAll("&#x27;", "'")).toContain(TEXT.substituteNoNumbers);
    expect(html).toMatch(/aria-disabled="true"[^>]*aria-describedby="h1-preview-accept-reason"[^>]*>Accept</);
    expect(html).toContain(TEXT.substituteAcceptBlocked);
  });
});

describe("substitute picker add as your own", () => {
  it("opens the substitute preview for an ingredient created from the empty state", () => {
    const current = body();
    const panel = mount(SubstitutePanel, {
      kind: "hops",
      line: current.hops[0],
      body: current,
      equipment: PRESET,
      style: STYLE,
      ingredients: [],
      onAccept: () => undefined,
      onCancel: () => undefined,
    });
    const picker = panel.render();
    expect(picker.type).toBe(AddPanel);
    const created = { id: "own-1", version: 1, name: "Nelson", kind: "hop" as const, body: { alphaAcidPercent: 12 } };
    (picker.props as { onPick: (source: Source) => void }).onPick(created);
    const next = panel.render();
    expect(next.type).toBe(SubstitutePreview);
    expect((next.props as { picked: Source }).picked).toBe(created);
  });
});
