import { FG_CENTRE_C, calculateRecipe } from "@krausenbrew/brew-calc";
import { fermentables, hops, starters, yeasts } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { toEngineEquipment } from "../../../lib/equipment/body";
import { PRESET } from "../../../lib/equipment/preset";
import type { DocStatus } from "../../../lib/outbox/types";
import { NBSP } from "../../../lib/recipe/fields";
import { DRY_HOP_GUIDANCE_LABEL } from "../../../lib/recipe-gen/dry-hop";
import { newRecipeBody, toEngineRecipe, validateRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import { computeNumbers } from "../../../lib/recipe/calc";
import { addLine, moveLine, newLine, removeLine, searchSources, updateLine, type Line } from "../../../lib/recipe/edit";
import type { OwnIngredient } from "../../../lib/library/repository";
import type { StyleBody } from "../../../lib/library/style";
import { styleFit, type StyleOption } from "../../../lib/recipe/style-fit";
import { CLONE_WARNING } from "../create/messages";
import { scaleBodyToBatch } from "../../../lib/recipe/scale";
import { starterToBody } from "../../../lib/recipe/starter";
import { BATCH_INPUT_ID, IDLE, commitBatchSize, isNoteShown, isQuestionOpen, keepAsIs, scaleIngredients, type BatchScaleState } from "./batch-scale";
import { BatchScaleNote, BatchScaleQuestion } from "./batch-scale-panel";
import { ReadOnlyFrame } from "./lock-notice";
import { TEXT, statusView } from "./messages";
import { RecipeView, type Actions } from "./recipe-view";
import { numberRows } from "./number-rows";
import type { Substituting } from "./substitute-panel";
import { SaveStatus } from "./save-status";

const OWN: OwnIngredient[] = [
  { id: "c-malt", version: 1, name: "House malt", kind: "fermentable", body: { potentialPpg: 36, colourLovibond: 10, fermentable: true } },
  { id: "c-hop", version: 1, name: "Garden hop", kind: "hop", body: { alphaAcidPercent: 6 } },
  { id: "c-yeast", version: 1, name: "House yeast", kind: "yeast", body: { attenuation: 0.78 } },
];

const NOOP: Actions = { edit: () => undefined, mash: { add: () => undefined, remove: () => undefined, move: () => undefined }, misc: { add: () => undefined, remove: () => undefined }, fermentation: { add: () => undefined, remove: () => undefined, move: () => undefined }, openAdd: () => undefined, closeAdd: () => undefined, pick: () => undefined, remove: () => undefined, move: () => undefined, openSubstitute: () => undefined, closeSubstitute: () => undefined, substitute: () => undefined, openPackFit: () => undefined, closePackFit: () => undefined, fitPack: () => undefined, openFitTarget: () => undefined, closeFitTarget: () => undefined, applyFitTarget: () => undefined, scaled: () => undefined };
const EQUIPMENT = [{ id: "e1", name: "Brew Monk 30 L", body: PRESET }];

function catalogue() {
  const malt = fermentables.find((item) => !item.verified)!;
  const hop = hops.find((item) => !item.verified)!;
  const yeast = yeasts.find((item) => !item.verified)!;
  return {
    malt: newLine({ type: "fermentable", ...malt }, "f1", 60),
    hop: newLine({ type: "hop", ...hop }, "h1", 60),
    yeast: newLine({ type: "yeast", ...yeast }, "y1", 60),
    items: { malt, hop, yeast },
  };
}

function body(): RecipeBody {
  const { malt, hop, yeast } = catalogue();
  let next = newRecipeBody("Pale ale");
  next = { ...next, equipmentProfileId: "e1" };
  next = addLine(next, "fermentables", { ...malt, massKg: 5 } as Line);
  next = addLine(next, "hops", { ...hop, massG: 30 } as Line);
  return addLine(next, "yeasts", yeast);
}

const STYLE_BODY: StyleBody = {
  ogMin: 1.04, ogMax: 1.048, fgMin: 1.008, fgMax: 1.012, ibuMin: 20, ibuMax: 40, srmMin: 3, srmMax: 6, abvMin: 4, abvMax: 5,
};
const STYLES: StyleOption[] = [{ id: "s1", name: "House pale", body: STYLE_BODY }];

function render(current: RecipeBody, adding: "hops" | null = null, styles: StyleOption[] = STYLES, substituting: Substituting | null = null) {
  return renderToStaticMarkup(
    <RecipeView
      body={current}
      styleOptions={styles}
      equipment={EQUIPMENT}
      waterProfiles={[]}
      ingredients={OWN}
      numbers={computeNumbers(current, PRESET)}
      adding={adding}
      substituting={substituting}
      fitting={null} targeting={false}
      actions={NOOP}
    />,
  );
}

const status = (value: DocStatus["status"], reason: string | null = null): DocStatus => ({ status: value, reason, localStoreFailed: false });

describe("save status text", () => {
  it("uses the exact words for each state", () => {
    expect(statusView(status("synced")).text).toBe("Saved");
    expect(statusView(status("local-only")).text).toBe("Saved on this computer. Will sync when online");
    expect(statusView(status("rejected", "invalid_body")).text).toBe(
      "Couldn't save to the server: the recipe has a value the server can't accept. Your changes are kept here",
    );
    expect(TEXT.saving).toBe("Saving…");
  });

  it("links to sign-in when the session needs renewing", () => {
    const html = renderToStaticMarkup(<SaveStatus view={statusView(status("auth-required"))} localStoreFailed={false} />);
    expect(html.replace(/<[^>]+>/g, "")).toBe("Saved on this computer. Sign in to sync");
    expect(html).toContain('href="/sign-in"');
  });

  it("shows the blocking warning when the browser can't keep drafts", () => {
    const html = renderToStaticMarkup(<SaveStatus view={statusView(status("synced"))} localStoreFailed />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("This browser can&#x27;t save drafts. Changes are only safe once they show Saved");
  });
});

describe("adding lines", () => {
  it("copies the catalogue facts into the line with the verified flag and a ref", () => {
    const { malt, hop, yeast, items } = catalogue();
    expect(malt).toMatchObject({
      name: items.malt.name,
      potentialPpg: items.malt.potentialPpg,
      colourLovibond: items.malt.colourLovibond,
      fermentable: items.malt.fermentable,
      verified: false,
      ref: { kind: "catalog", id: items.malt.id },
    });
    expect(hop).toMatchObject({ alphaAcidPercent: items.hop.alphaAcidPercent, verified: false, ref: { kind: "catalog", id: items.hop.id } });
    expect(yeast).toMatchObject({ attenuation: items.yeast.attenuation, verified: false, ref: { kind: "catalog", id: items.yeast.id } });
  });

  it("copies a custom ingredient's facts without a verified flag", () => {
    expect(newLine(OWN[0], "a", 60)).toMatchObject({ name: "House malt", potentialPpg: 36, colourLovibond: 10, ref: { kind: "custom", id: "c-malt" } });
    expect(newLine(OWN[1], "b", 60)).toMatchObject({ name: "Garden hop", alphaAcidPercent: 6 });
    expect(newLine(OWN[2], "c", 60)).toMatchObject({ name: "House yeast", attenuation: 0.78 });
    for (const [index, source] of OWN.entries()) expect(newLine(source, String(index), 60)).not.toHaveProperty("verified");
  });

  it("finds catalogue items and own ingredients by kind in one search", () => {
    const found = searchSources("hop", OWN.filter((item) => item.kind === "hop"), "");
    expect(found[0]).toEqual(OWN[1]);
    expect(found.length).toBe(hops.length + 1);
    expect(searchSources("yeast", [], "zzzz")).toEqual([]);
  });

  it("stores the copied values in a body the validator accepts", () => {
    const stored = JSON.parse(JSON.stringify(body())) as RecipeBody;
    expect(validateRecipeBody(stored)).toBe(true);
    expect(stored.fermentables[0].verified).toBe(false);
  });

  it("keeps v1's water, mash and misc sections above the ingredient sections", () => {
    const { malt, hop, yeast } = catalogue();
    let current = body();
    current = addLine(current, "fermentables", { ...malt, id: "f2" } as Line);
    current = addLine(current, "hops", { ...hop, id: "h2" } as Line);
    current = addLine(current, "yeasts", { ...yeast, id: "y2" });
    const order = [...render(current).matchAll(/<h2\b[^>]*>(.*?)<\/h2>/g)].map((match) => match[1]);
    expect(order).toEqual(["Basics", "Numbers", "Water", "Mash steps", "Misc", "Fermentables", "Hops", "Yeast", "Fermentation", "Taste"]);
  });

  it("marks unverified catalogue lines and not custom or verified ones", () => {
    const html = render(body());
    expect(html.match(/>unverified</g)).toHaveLength(3);
    expect(html).toContain(TEXT.unverifiedHelp);
    const custom: RecipeBody = { ...newRecipeBody("Mine"), equipmentProfileId: "e1" };
    const withCustom = addLine(custom, "fermentables", newLine(OWN[0], "x", 60));
    expect(render(withCustom)).not.toContain(">unverified<");
    const verified = addLine(custom, "yeasts", { ...catalogue().yeast, verified: true } as Line);
    expect(render(verified)).not.toContain(">unverified<");
  });

  it("lists unverified results in the search panel", () => {
    const html = render(body(), "hops");
    expect(html).toContain('id="hops-search"');
    expect(html).toContain("Garden hop");
    expect(html).toContain(">Catalogue<");
    expect(html).toContain(">Yours<");
  });
});

describe("reorder, add and remove", () => {
  it("moves a line and keeps the order in the body", () => {
    const { malt } = catalogue();
    let current = newRecipeBody("x");
    current = addLine(current, "fermentables", { ...malt, id: "a" } as Line);
    current = addLine(current, "fermentables", { ...malt, id: "b" } as Line);
    current = addLine(current, "fermentables", { ...malt, id: "c" } as Line);
    expect(moveLine(current, "fermentables", "c", -1).fermentables.map((line) => line.id)).toEqual(["a", "c", "b"]);
    expect(moveLine(current, "fermentables", "a", 1).fermentables.map((line) => line.id)).toEqual(["b", "a", "c"]);
    expect(moveLine(current, "fermentables", "a", -1)).toBe(current);
    expect(moveLine(current, "fermentables", "c", 1)).toBe(current);
  });

  it("gives every added line its own uuid and removes by id", () => {
    let current = newRecipeBody("x");
    for (let i = 0; i < 4; i++) current = addLine(current, "hops", newLine(OWN[1], crypto.randomUUID(), 60));
    const ids = current.hops.map((line) => line.id);
    expect(new Set(ids).size).toBe(4);
    const removed = removeLine(current, "hops", ids[1]);
    expect(removed.hops.map((line) => line.id)).toEqual([ids[0], ids[2], ids[3]]);
    expect(validateRecipeBody(removed)).toBe(true);
  });

  it("updates one line without touching the others", () => {
    const current = body();
    const next = updateLine(current, "fermentables", "f1", { massKg: 7 });
    expect(next.fermentables[0]).toMatchObject({ massKg: 7 });
    expect(next.hops).toBe(current.hops);
  });

  it("renders move buttons that are aria-disabled at the ends and always focusable", () => {
    const { malt } = catalogue();
    let current: RecipeBody = { ...newRecipeBody("x"), equipmentProfileId: "e1" };
    current = addLine(current, "fermentables", { ...malt, id: "a" } as Line);
    current = addLine(current, "fermentables", { ...malt, id: "b" } as Line);
    const html = render(current);
    const lines = html.slice(html.indexOf('id="fermentables-title"'));
    expect(lines.match(/aria-disabled="true"/g)).toHaveLength(2);
    expect(html).not.toMatch(/<button[^>]* disabled/);
  });
});

describe("numbers", () => {
  it("shows the engine's OG, IBU and EBC for the mapped inputs", () => {
    const current = body();
    const result = calculateRecipe(toEngineRecipe(current, PRESET), toEngineEquipment(PRESET));
    const html = render(current);
    expect(html).toContain(`data-testid="number-og">${result.og.toFixed(3)}<`);
    expect(html).toContain(`data-testid="number-ibu">${result.ibu.toFixed(1)} IBU<`);
    expect(html).toContain(`data-testid="number-ebc">${result.ebc.toFixed(1)} EBC<`);
    expect(html).not.toContain("NaN");
  });

  it("shows every number from the engine with its unit and the FG label", () => {
    const current = body();
    const result = calculateRecipe(toEngineRecipe(current, PRESET), toEngineEquipment(PRESET));
    const html = render(current);
    const nbsp = "\u00a0";
    expect(html).toContain(`data-testid="number-fg">${result.fg.toFixed(3)}<`);
    expect(html).toContain(`data-testid="number-abv">${result.abv.toFixed(1)}${nbsp}%<`);
    expect(html).toContain(`data-testid="number-pre-boil">${result.volumes.preBoilL.toFixed(1)}${nbsp}L<`);
    expect(html).toContain(`data-testid="number-post-boil">${result.volumes.postBoilL.toFixed(1)}${nbsp}L<`);
    expect(html).toContain(`data-testid="number-mash">${result.volumes.mashL.toFixed(1)}${nbsp}L<`);
    expect(html).toContain(`data-testid="number-sparge">${result.volumes.spargeL.toFixed(1)}${nbsp}L<`);
    expect(html).toContain(`<dt>${TEXT.fgLabel}</dt>`);
    expect(TEXT.fgLabel).toBe("Final gravity (estimate)");
    expect(html).toContain(TEXT.fgNote);
  });

  it("shows no ranges or markers without a style or with an unknown one", () => {
    const current = body();
    expect(render(current)).not.toContain("style range");
    expect(render({ ...current, styleId: "gone" })).not.toContain("Style ");
    expect(render({ ...current, styleId: "s1" }, null, [])).not.toContain("style range");
  });

  it("marks values above and below the style range with an accessible name", () => {
    const current = { ...body(), styleId: "s1" };
    const result = calculateRecipe(toEngineRecipe(current, PRESET), toEngineEquipment(PRESET));
    const above = render(current);
    expect(above).toContain(`aria-label="OG above style range, ${result.og.toFixed(3)}\u00a0SG vs 1.040 to 1.048\u00a0SG"`);
    expect(above).toContain('data-testid="range-og"');
    const below = render(current, null, [{ id: "s1", name: "High", body: { ...STYLE_BODY, ogMin: 1.2, ogMax: 1.2 } }]);
    expect(below).toContain(`aria-label="OG below style range, ${result.og.toFixed(3)}\u00a0SG vs 1.200 to 1.200\u00a0SG"`);
  });

  it("leaves in-range values unmarked and converts the colour range to EBC", () => {
    expect(styleFit("og", 1.044, STYLE_BODY)).toMatchObject({ verdict: null, name: null });
    expect(styleFit("ebc", 5, STYLE_BODY)).toMatchObject({ verdict: "below", range: "5.9 to 11.8\u00a0EBC" });
    expect(styleFit("ibu", 19.4, STYLE_BODY).name).toBe("IBU below style range, 19.4\u00a0IBU vs 20.0 to 40.0\u00a0IBU");
    expect(styleFit("ebc", 5, STYLE_BODY).name).toBe("Colour below style range, 5.0\u00a0EBC vs 5.9 to 11.8\u00a0EBC");
    expect(styleFit("abv", 5.2, STYLE_BODY).name).toBe("ABV above style range, 5.2\u00a0% vs 4.0 to 5.0\u00a0%");
  });

  it("shows a placeholder instead of numbers for an incomplete recipe", () => {
    const html = render({ ...newRecipeBody("x"), equipmentProfileId: "e1" });
    expect(html).toContain('data-testid="number-og">–<');
    expect(html).toContain(TEXT.needMore);
    expect(html).not.toContain("NaN");
  });
});

describe("form", () => {
  it("labels every control and links to equipment setup when there is none", () => {
    const html = render(body());
    for (const id of ["recipe-name", "recipe-style", "recipe-equipment", "recipe-batch", "recipe-boil", "f1-use", "f1-mass", "h1-form", "h1-use", "h1-mass", "h1-time", "y1-attenuation"]) {
      expect(html).toContain(`id="${id}"`);
      expect(html).toContain(`for="${id}"`);
    }
    for (const slug of ["basics", "numbers", "water", "fermentables", "hops", "yeasts"]) expect(html).toContain(`aria-labelledby="${slug}-title"`);
    const none = renderToStaticMarkup(
      <RecipeView body={newRecipeBody("x")} styleOptions={[]} equipment={[]} waterProfiles={[]} ingredients={[]} numbers={null} adding={null} substituting={null} fitting={null} targeting={false} actions={NOOP} />,
    );
    expect(none).toContain(TEXT.noEquipment);
    expect(none).toContain('href="/equipment"');
    expect(none).not.toContain('id="recipe-equipment"');
  });

  it("points to the library when there are no styles", () => {
    const html = render(body());
    expect(html).not.toContain(TEXT.noStyles);
    const none = renderToStaticMarkup(
      <RecipeView body={body()} styleOptions={[]} equipment={EQUIPMENT} waterProfiles={[]} ingredients={[]} numbers={null} adding={null} substituting={null} fitting={null} targeting={false} actions={NOOP} />,
    );
    expect(none).toContain(TEXT.noStyles);
    expect(none).toContain('href="/library"');
  });

  it("says Enter needs a typed name in the empty search", () => {
    expect(render(body(), "hops")).toContain("Type a name, then press Enter to pick the first match.");
  });

  it("has no exclamation marks in its copy", () => {
    expect(Object.values(TEXT).join("")).not.toContain("!");
  });
});

describe("save status never says Saved while unacknowledged", () => {
  it("shows Saving for pending and no-local-store and Saved only for synced", () => {
    expect(statusView(status("pending")).text).toBe(TEXT.saving);
    expect(statusView(status("no-local-store")).text).toBe(TEXT.saving);
    expect(statusView(status("synced")).text).toBe(TEXT.saved);
    for (const value of ["pending", "no-local-store", "local-only", "auth-required", "rejected"] as const) {
      expect(statusView(status(value)).text).not.toBe(TEXT.saved);
    }
  });
});

describe("mash steps in the view", () => {
  it("changes the FG row when a step temperature changes, from the engine", () => {
    const base = body();
    const at = (temperatureC: number) => ({ ...base, mashSteps: [{ id: "m", temperatureC, timeMin: null }] });
    const fgOf = (current: RecipeBody) => calculateRecipe(toEngineRecipe(current, PRESET), toEngineEquipment(PRESET)).fg.toFixed(3);
    const first = render(at(66));
    const second = render(at(70));
    expect(first).toContain(`data-testid="number-fg">${fgOf(at(66))}<`);
    expect(second).toContain(`data-testid="number-fg">${fgOf(at(70))}<`);
    expect(fgOf(at(66))).not.toBe(fgOf(at(70)));
    expect(second).toContain(">Mash steps</h2>");
    expect(second).toContain(TEXT.fgNote);
  });

  it("starts a new recipe at 60 min and says what an empty time shows", () => {
    const html = render(newRecipeBody("x"));
    expect(html).toMatch(/<input[^>]*id="mash-step-1-time"[^>]*value="60"/);
    expect(html).toContain("An empty first step shows 60 min on brew day. Other empty steps have no set time.");
  });
});

describe("clone note", () => {
  const warning = renderToStaticMarkup(<>{CLONE_WARNING}</>);

  it("shows the warning and the source before Basics for a clone", () => {
    const html = render({ ...body(), clone: true, cloneOf: "Guinness Draught" });
    expect(html).toContain(warning);
    expect(html).toContain("Clone of Guinness Draught");
    expect(html.indexOf(warning)).toBeLessThan(html.indexOf(">Basics</h2>"));
    expect(html.indexOf("Clone of Guinness Draught")).toBeLessThan(html.indexOf(">Basics</h2>"));
    const note = html.slice(0, html.indexOf("<section"));
    expect(note).not.toMatch(/role="(status|alert)"|<button|<details/);
  });

  it("shows the warning without a source when cloneOf is null", () => {
    const html = render({ ...body(), clone: true, cloneOf: null });
    expect(html).toContain(warning);
    expect(html).not.toContain("Clone of");
  });

  it("shows nothing without clone, or with clone false", () => {
    for (const current of [body(), { ...body(), clone: false, cloneOf: "Guinness Draught" }]) {
      const html = render(current);
      expect(html).not.toContain(warning);
      expect(html).not.toContain("Clone of");
    }
  });
});

describe("fit to packs control", () => {
  it("is on hop lines with an amount and not on empty hops, fermentables or yeast", () => {
    const current = updateLine(body(), "hops", "h1", { massG: 180 });
    const { hop } = catalogue();
    const html = render(addLine(current, "hops", { ...hop, id: "h0", massG: 0 } as Line));
    expect(html).toContain(`aria-label="Fit ${hop.name} to packs"`);
    expect(html).toContain('id="h1-pack-fit"');
    expect(html).not.toContain('id="h0-pack-fit"');
    expect(html).not.toContain('id="f1-pack-fit"');
    expect(html).not.toContain('id="y1-pack-fit"');
    expect(html.match(/>Fit to packs</g)).toHaveLength(1);
  });
});

describe("fit to target control", () => {
  it("is in the Numbers section when numbers exist and absent when they do not", () => {
    const html = render(body());
    expect(html).toContain('id="fit-target-button"');
    expect(html).toMatch(/<button[^>]*id="fit-target-button"[^>]*>Fit to target</);
    expect(html).not.toContain("fit-target-title");
    const without = renderToStaticMarkup(
      <RecipeView body={body()} styleOptions={[]} equipment={[]} waterProfiles={[]} ingredients={[]} numbers={null} adding={null} substituting={null} fitting={null} targeting={false} actions={NOOP} />,
    );
    expect(without).not.toContain("Fit to target");
  });

  it("shows the panel below the Numbers list while targeting", () => {
    const html = renderToStaticMarkup(
      <RecipeView body={body()} styleOptions={[]} equipment={EQUIPMENT} waterProfiles={[]} ingredients={[]} numbers={computeNumbers(body(), PRESET)} adding={null} substituting={null} fitting={null} targeting actions={NOOP} />,
    );
    expect(html.indexOf('id="fit-target-title"')).toBeGreaterThan(html.indexOf('id="numbers-title"'));
    expect(html.match(/>Fit to target</g)).toHaveLength(2);
  });
});

describe("batch size scale question", () => {
  const citra = () => starterToBody(starters.find((starter) => starter.slug === "citra-pale-ale")!);
  const OLD = citra();

  function session(initial: BatchScaleState = IDLE) {
    let current = OLD;
    const edits: RecipeBody[] = [];
    let focused = 0;
    const edit = (update: (body: RecipeBody) => RecipeBody) => {
      current = update(current);
      edits.push(current);
    };
    const focus = () => void focused++;
    return { edits, edit, focus, focused: () => focused, state: initial };
  }

  const text = (html: string) => html.replace(/<[^>]*>/g, " ");

  it("saves a changed size at once when the question opens, and changes no amounts yet", () => {
    const s = session();
    const modes: string[] = [];
    const staged = { ...OLD, batchSizeL: 20 };
    commitBatchSize(IDLE, 23, 20, staged, (update, mode) => {
      modes.push(mode);
      s.edit(update);
    });
    expect(modes).toEqual(["now"]);
    expect(s.edits).toEqual([staged]);
  });

  it("opens only when a changed size is committed", () => {
    const s = session();
    expect(commitBatchSize(IDLE, 23, 23, OLD, s.edit)).toBe(IDLE);
    expect(s.edits).toHaveLength(1);
    const staged = { ...OLD, batchSizeL: 20 };
    const state = commitBatchSize(IDLE, 23, 20, staged, s.edit);
    expect(s.edits).toHaveLength(2);
    expect(isQuestionOpen(state, staged)).toBe(true);
    expect(isQuestionOpen(IDLE, OLD)).toBe(false);
    const html = renderToStaticMarkup(<BatchScaleQuestion onScale={() => undefined} onKeep={() => undefined} />);
    expect(html).toContain("Scale ingredients to the new size?");
    expect(text(html)).toContain("Scale ingredients");
    expect(text(html)).toContain("Keep as is");
    expect(render(OLD)).not.toContain("Scale ingredients to the new size?");
  });

  it("scales in one edit equal to scaleBodyToBatch and closes", () => {
    const s = session();
    const staged = { ...OLD, batchSizeL: 20 };
    const open = commitBatchSize(IDLE, 23, 20, staged, s.edit);
    const next = scaleIngredients(open, s.edit, s.focus);
    expect(s.edits).toHaveLength(2);
    expect(s.edits[1]).toEqual(scaleBodyToBatch(OLD, 20));
    expect(next).toEqual(IDLE);
    expect(isNoteShown(next, s.edits[1])).toBe(false);
  });

  it("keeps as is: only the size changes, one status note, OG differs", () => {
    const s = session();
    const staged = { ...OLD, batchSizeL: 20 };
    const open = commitBatchSize(IDLE, 23, 20, staged, s.edit);
    const next = keepAsIs(open, s.edit, s.focus);
    expect(s.edits).toEqual([staged, staged]);
    expect(next.pending).toBeNull();
    expect(isQuestionOpen(next, s.edits[0])).toBe(false);
    const html = renderToStaticMarkup(<BatchScaleNote shown={isNoteShown(next, s.edits[0])} />);
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(html).toContain("Batch size changed. The ingredients are the same, so the beer is different.");
    expect(computeNumbers(s.edits[0], PRESET)!.og).not.toBe(computeNumbers(OLD, PRESET)!.og);
    const again = commitBatchSize(next, 20, 18, { ...s.edits[0], batchSizeL: 18 }, s.edit);
    expect(isNoteShown(again, { ...s.edits[0], batchSizeL: 18 })).toBe(false);
  });

  it("treats Escape as Keep as is and another edit as dismissal", () => {
    const keep: string[] = [];
    const element = BatchScaleQuestion({ onScale: () => keep.push("scale"), onKeep: () => keep.push("keep") });
    let prevented = false;
    element.props.onKeyDown({ key: "Enter", preventDefault: () => (prevented = true) });
    expect(keep).toEqual([]);
    element.props.onKeyDown({ key: "Escape", preventDefault: () => (prevented = true) });
    expect(keep).toEqual(["keep"]);
    expect(prevented).toBe(true);

    const s = session();
    const staged = { ...OLD, batchSizeL: 20 };
    const open = commitBatchSize(IDLE, 23, 20, staged, s.edit);
    const elsewhere = { ...staged, name: "Renamed" };
    expect(isQuestionOpen(open, elsewhere)).toBe(false);
    expect(isNoteShown(open, elsewhere)).toBe(true);
  });

  it("moves focus to the batch size input when the question closes", () => {
    const first = session();
    const open = commitBatchSize(IDLE, 23, 20, { ...OLD, batchSizeL: 20 }, first.edit);
    scaleIngredients(open, first.edit, first.focus);
    expect(first.focused()).toBe(1);
    keepAsIs(open, first.edit, first.focus);
    expect(first.focused()).toBe(2);
    expect(render(OLD)).toContain(`id="${BATCH_INPUT_ID}"`);
  });

  it("never shows the question in a read-only recipe", () => {
    const html = renderToStaticMarkup(
      <ReadOnlyFrame writable={false}>
        <BatchScaleQuestion onScale={() => undefined} onKeep={() => undefined} />
      </ReadOnlyFrame>,
    );
    expect(html).toContain("<fieldset disabled");
    expect(render(OLD)).not.toContain("Scale ingredients to the new size?");
  });
});

describe("notes block", () => {
  it("shows the Notes heading and text before Basics", () => {
    const html = render({ ...body(), notes: "Because it is dry." });
    expect(html).toContain(">Notes</h2>");
    expect(html).toContain("Because it is dry.");
    expect(html.indexOf(">Notes</h2>")).toBeLessThan(html.indexOf(">Basics</h2>"));
  });

  it("shows no block without notes or with empty notes", () => {
    for (const current of [body(), { ...body(), notes: "" }]) {
      const html = render(current);
      expect(html).not.toContain(">Notes</h2>");
      expect(html).not.toContain("notes-title");
    }
  });

  it("renders markup in a note as literal text", () => {
    const html = render({ ...body(), notes: "<b>x</b>" });
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(html).not.toContain("<b>");
  });
});

describe("hop use label", () => {
  it("labels a hopStand hop Whirlpool and never Hop stand", () => {
    const base = body();
    const stand = { ...base, hops: base.hops.map((hop) => ({ ...hop, use: "hopStand" as const, timeMin: 20, temperatureC: 80 })) };
    const html = render(stand);
    expect(html).toMatch(/<option[^>]*value="hopStand"[^>]*selected[^>]*>Whirlpool<\/option>|<option[^>]*selected[^>]*value="hopStand"[^>]*>Whirlpool<\/option>/);
    expect(html).not.toContain("Hop stand");
  });
});

describe("amount fields", () => {
  it("fill raw float amounts rounded: kg to 2 dp, hops to 1 dp, without editing the body", () => {
    let edits = 0;
    const raw = {
      ...body(),
      fermentables: body().fermentables.map((line) => ({ ...line, massKg: 0.28997861320378865 })),
      hops: body().hops.map((line) => ({ ...line, massG: 0.28997861320378865 })),
    };
    const html = renderToStaticMarkup(
      <RecipeView body={raw} styleOptions={[]} equipment={[]} waterProfiles={[]} ingredients={[]} numbers={null} adding={null} substituting={null} fitting={null} targeting={false} actions={{ ...NOOP, edit: () => void (edits += 1) }} />,
    );
    expect(html).toContain('value="0.29"');
    expect(html).toContain('value="0.3"');
    expect(html).not.toContain("0.2899");
    expect(edits).toBe(0);
  });
});

describe("attenuation line", () => {
  const withMash = (...temperatures: number[]): RecipeBody => {
    const base = body();
    return {
      ...base,
      yeasts: base.yeasts.map((line) => ({ ...line, attenuation: 0.75 })),
      mashSteps: temperatures.map((temperatureC, i) => ({ id: `s${i}`, temperatureC, timeMin: null })),
    };
  };

  it("shows the effective, yeast and mash figures with the hint for a 63 C lowest step", () => {
    const html = render(withMash(63, 67, 76));
    expect(html).toContain("Attenuation 85 % (yeast 75 %, mash at 63 °C)");
    expect(html).toContain("The 63 °C mash step ferments the wort further than the yeast&#x27;s own 75 %.");
    expect(html).toContain(`A lowest step near ${FG_CENTRE_C} °C gives`);
  });

  it("says less far when the lowest step is above the centre", () => {
    const html = render(withMash(71));
    expect(html).toContain("The 71 °C mash step ferments the wort less far than");
  });

  it("shows the line and no hint for a single 67 C step", () => {
    const html = render(withMash(67.5));
    expect(html).toContain("Attenuation 75 % (yeast 75 %, mash at 67.5 °C)");
    expect(html).not.toContain("attenuation-hint");
  });

  it("omits the mash clause and hint with no step in the window", () => {
    const html = render(withMash(58, 78));
    expect(html).toContain("Attenuation 75 % (yeast 75 %)");
    expect(html).not.toContain("attenuation-hint");
  });

  it("adds no attenuation row to numberRows", () => {
    expect(numberRows(computeNumbers(withMash(63), PRESET)).map((row) => row.id)).toEqual([
      "og", "fg", "abv", "ibu", "ebc", "pre-boil", "post-boil", "mash", "sparge",
    ]);
  });
});

describe("Hops section dry hop", () => {
  const PALE: StyleOption[] = [{ id: "s1", name: "American Pale Ale", body: STYLE_BODY }];
  const dried = (massG: number, batchSizeL = 20): RecipeBody => {
    const base = body();
    const hop = { ...base.hops[0], id: "h2", use: "dryHop" as const, massG, timeMin: 0 };
    return { ...base, batchSizeL, styleId: "s1", hops: [...base.hops, hop] };
  };
  const hopsSection = (current: RecipeBody, styles = PALE) =>
    render(current, null, styles).match(/<section aria-labelledby="hops-title"[\s\S]*?<\/section>/)![0];

  it("shows the total, the typical range and the guidance label", () => {
    const html = hopsSection(dried(120));
    expect(html).toContain(`Dry hop 120${NBSP}g.`);
    expect(html).toContain(`Typical for a pale ale at 20${NBSP}L: 40-160${NBSP}g`);
    expect(html).toContain(DRY_HOP_GUIDANCE_LABEL);
    expect(html).not.toMatch(/g\/L|role="status"|aria-live/);
  });

  it("follows the amount and the batch size", () => {
    const html = hopsSection(dried(90, 23));
    expect(html).toContain(`Dry hop 90${NBSP}g.`);
    expect(html).toContain(`Typical for a pale ale at 23${NBSP}L: 46-184${NBSP}g`);
  });

  it("shows nothing of it without a dry-hop line", () => {
    const html = hopsSection({ ...body(), styleId: "s1" });
    for (const text of ["Dry hop 0", "Typical for", DRY_HOP_GUIDANCE_LABEL]) expect(html).not.toContain(text);
  });

  it.each([
    ["no style", null, PALE],
    ["an unrecognised style name", "s1", STYLES],
  ])("shows the total only with %s", (_case, styleId, styles) => {
    const html = hopsSection({ ...dried(120), styleId }, styles);
    expect(html).toContain(`Dry hop 120${NBSP}g.`);
    expect(html).not.toContain("Typical for");
    expect(html).not.toContain(DRY_HOP_GUIDANCE_LABEL);
  });
});
