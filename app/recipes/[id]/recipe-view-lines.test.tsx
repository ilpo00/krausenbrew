import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import { NBSP } from "../../../lib/recipe/fields";
import { newRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import { computeNumbers } from "../../../lib/recipe/calc";
import type { LineState } from "./line-disclosure";
import { TEXT } from "./messages";
import { RecipeView, type Actions } from "./recipe-view";

const NOOP = {} as Actions;

const body: RecipeBody = {
  ...newRecipeBody("Pale ale"),
  equipmentProfileId: "e1",
  fermentables: [
    { id: "f1", name: "Pilsner malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "steep", fermentable: true, verified: false },
    { id: "f2", name: "Trace malt", massKg: 0.000001, potentialPpg: 30, colourLovibond: 100, use: "mash", fermentable: true },
  ],
  hops: [
    { id: "h1", name: "Citra", form: "plug", massG: 30, alphaAcidPercent: 12, use: "hopStand", timeMin: 20, temperatureC: null, verified: false },
    { id: "h2", name: "Empty hop", form: "pellet", massG: 0, alphaAcidPercent: 5, use: "boil", timeMin: 60, temperatureC: null },
  ],
  yeasts: [{ id: "y1", name: "House ale", attenuation: 0.77 }],
  misc: [{ id: "m1", name: "Moss", amount: 0.000001, unit: "g", stage: "boil", timeMin: 10, notes: "rinse first" }],
  mashSteps: [
    { id: "s1", temperatureC: 66, timeMin: 60 },
    { id: "s2", temperatureC: 72, timeMin: 10 },
  ],
  fermentationSteps: [
    { id: "p1", name: "Primary", temperatureC: 20, days: 7 },
    { id: "p2", name: "Cold", temperatureC: 4, days: 3 },
  ],
};

const lines = (openId: string | null): LineState => ({ openId, toggle: () => undefined });

function render(state?: LineState, current: RecipeBody = body) {
  return renderToStaticMarkup(
    <RecipeView
      body={current}
      styleOptions={[]}
      equipment={[{ id: "e1", name: "Brew Monk", body: PRESET }]}
      waterProfiles={[]}
      ingredients={[]}
      numbers={computeNumbers(current, PRESET)}
      adding={null}
      substituting={null}
      fitting={null}
      targeting={false}
      actions={NOOP}
      lines={state}
    />,
  );
}

const lineHtml = (html: string, id: string) => html.match(new RegExp(`<li[^>]*data-line-id="${id}"[\\s\\S]*?</li>`))![0];
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, (space) => (space.includes(NBSP) ? NBSP : " "));
const attributes = (html: string, tag: string, name: string) =>
  [...html.matchAll(new RegExp(`<${tag}\\b[^>]*?\\s${name}="([^"]*)"`, "g"))].map((match) => match[1]);
const buttons = (html: string) =>
  [...html.matchAll(/<button\b[^>]*>.*?<\/button>/g)].map(([button]) => button.replace(/ (role="menuitem"|tabindex="-1")/g, ""));

const INGREDIENTS = ["f1", "f2", "h1", "h2", "y1", "m1"];

describe("v2 ingredient lines at rest", () => {
  it("renders one enabled control in each ingredient line and no input or select", () => {
    const html = render(lines(null));
    for (const id of INGREDIENTS) {
      const line = lineHtml(html, id);
      expect(line.match(/<button\b/g), id).toHaveLength(1);
      expect(line).toContain('aria-expanded="false"');
      expect(line).not.toMatch(/<(input|select|textarea)\b|disabled/);
    }
  });

  it("shows the amount, name, facts, marker and every other value as text", () => {
    const html = render(lines(null));
    const expected: Record<string, string[]> = {
      f1: [`5${NBSP}kg`, "Pilsner malt", "PPG", "EBC", "unverified", "Steep"],
      f2: [`0.000001${NBSP}kg`, "Trace malt", "Mash"],
      h1: [`30${NBSP}g`, "Citra", `α${NBSP}12.0${NBSP}%`, "unverified", "Plug", "Whirlpool", `20${NBSP}min`],
      y1: [`77${NBSP}% attenuation`, "House ale"],
      m1: [`0.000001${NBSP}g`, "Moss", "Boil", `10${NBSP}min`, "rinse first"],
    };
    for (const [id, parts] of Object.entries(expected)) {
      for (const part of parts) expect(text(lineHtml(html, id)), id).toContain(part);
    }
  });
});

describe("v2 open line", () => {
  it.each(["f1", "h1", "y1", "m1"])("renders v1's field ids and labels for %s", (id) => {
    const v1 = lineHtml(render(), id);
    const v2 = lineHtml(render(lines(id)), id);
    for (const [tag, name] of [["input", "id"], ["select", "id"], ["label", "id"], ["label", "for"], ["input", "aria-labelledby"], ["select", "aria-labelledby"]]) {
      expect(attributes(v2, tag, name)).toEqual(attributes(v1, tag, name));
    }
    expect(attributes(v1, "input", "id").length).toBeGreaterThan(0);
    expect([...v2.matchAll(/<label\b[^>]*>([^<]*)<\/label>/g)].map((m) => m[1])).toEqual(
      [...v1.matchAll(/<label\b[^>]*>([^<]*)<\/label>/g)].map((m) => m[1]),
    );
  });

  it.each(["f1", "f2", "h1", "h2", "y1", "m1", "s1", "s2", "p1", "p2"])("puts exactly v1's actions for %s in the More menu", (id) => {
    const step = id.startsWith("s") || id.startsWith("p");
    const v1 = lineHtml(render(), id);
    const v2 = lineHtml(render(lines(step ? null : id)), id);
    const menu = v2.match(/<div[^>]*role="menu"[^>]*>([\s\S]*?)<\/div>/)![1];
    const actions = buttons(v1);
    expect(actions.length).toBeGreaterThan(0);
    expect(buttons(menu)).toEqual(actions);
    expect(menu.match(/role="menuitem"/g)).toHaveLength(actions.length);
    expect(v2).toContain(`id="${id}-more"`);
    expect(v2).toContain('aria-haspopup="menu"');
    expect(v2).toMatch(/aria-label="More actions for [^"]+"/);
  });

  it("offers Fit to packs only for a hop with an amount and keeps the end-of-list states", () => {
    expect(lineHtml(render(lines("h1")), "h1")).toContain('id="h1-pack-fit"');
    expect(lineHtml(render(lines("h2")), "h2")).not.toContain("pack-fit");
    expect(lineHtml(render(lines("h1")), "h1")).toMatch(/id="h1-up"[^>]*aria-disabled="true"/);
    expect(lineHtml(render(lines("h2")), "h2")).toMatch(/id="h2-down"[^>]*aria-disabled="true"/);
  });

  it("leaves v1 without a line toggle or a menu", () => {
    const html = render();
    expect(html).not.toContain("-toggle");
    expect(html).not.toContain('role="menu"');
    for (const id of ["f1-mass", "f2-mass", "h1-mass", "h2-mass", "y1-attenuation", "m1-amount"]) expect(html).toContain(`id="${id}"`);
  });
});

const headings = (html: string) => [...html.matchAll(/<h2\b[^>]*>(.*?)<\/h2>/g)].map((match) => match[1]);

describe("v2 section order", () => {
  const twoOfEach: RecipeBody = { ...body, yeasts: [...body.yeasts, { id: "y2", name: "Saison", attenuation: 0.85 }] };
  const html = () => render(lines(null), twoOfEach);

  it("puts the ingredient sections before water, mash and misc", () => {
    const order = headings(html());
    for (const ingredient of ["Fermentables", "Hops", "Yeast"]) {
      expect(order).toContain(ingredient);
      for (const later of ["Water", "Mash steps", "Misc"]) expect(order.indexOf(ingredient)).toBeLessThan(order.indexOf(later));
    }
  });

  it("keeps water, mash, misc, the unverified notice, fermentation and taste after the ingredients", () => {
    const rendered = html();
    expect(headings(rendered).slice(2)).toEqual(["Fermentables", "Hops", "Yeast", "Water", "Mash steps", "Misc", "Fermentation", "Taste"]);
    const notice = rendered.indexOf(TEXT.unverifiedHelp);
    expect(notice).toBeGreaterThan(rendered.indexOf('id="misc-title"'));
    expect(notice).toBeLessThan(rendered.indexOf('id="fermentation-title"'));
  });

  it("keeps Numbers between Basics and Fermentables", () => {
    expect(headings(html()).slice(0, 3)).toEqual(["Basics", "Numbers", "Fermentables"]);
  });
});
