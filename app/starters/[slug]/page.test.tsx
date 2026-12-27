import { calculateRecipe } from "@krausenbrew/brew-calc";
import { fermentables, hops, starters, yeasts } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import { toEngineInputs } from "../../../lib/recipe/body";
import { computeNumbers } from "../../../lib/recipe/calc";
import { starterToBody } from "../../../lib/recipe/starter";
import { numberRows } from "../../recipes/[id]/number-rows";

const auth = vi.hoisted(() => ({ client: true, user: null as { id: string } | null }));
const cookie = vi.hoisted(() => ({ ui: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (cookie.ui === undefined ? undefined : { value: cookie.ui }) }),
}));
const NOTE =
  /Ingredient values are typical, not yet checked against a cited source\. <a href="https:\/\/github\.com\/ilpo00\/krausenbrew\/blob\/main\/docs\/phase-2\/ingredient-data-sources\.md#8-bundled-datasets">Where these values come from<\/a>/g;
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({ replace: () => {} }),
}));
vi.mock("../../../lib/supabase/server", () => ({
  createClient: async () => (auth.client ? { auth: { getUser: async () => ({ data: { user: auth.user } }) } } : null),
}));

import StarterPage from "./page";

const cases = starters.map((starter) => [starter.slug, starter] as const);
const escape = (text: string) => renderToStaticMarkup(<>{text}</>);
const nameOf = (items: readonly { id: string; name: string }[], id: string) => items.find((item) => item.id === id)!.name;

async function render(slug: string, search: { start?: string } = {}) {
  return renderToStaticMarkup(await StarterPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(search) }));
}

function amountAfter(html: string, name: string): string {
  const match = html.match(new RegExp(`>${escape(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</span>.*?<span class="[^"]*amount[^"]*">([^<]+)<`));
  expect(match, name).not.toBeNull();
  return match![1];
}

beforeEach(() => {
  auth.client = true;
  auth.user = null;
  cookie.ui = undefined;
});

describe("/starters/<slug>", () => {
  it.each(cases)("%s: keeps the v1 eyebrow line above the h1 without the ui cookie", async (slug, starter) => {
    const html = await render(slug);
    expect(html).toMatch(new RegExp(`^<main[^>]*><p[^>]*><a [^>]*href="/starters">Starters</a> · ${escape(starter.style)}</p><h1`));
    expect(html).not.toContain("Where these values come from");
  });

  it.each(cases)("%s: in v2 starts with the h1, then the back link and style, and has the data note once", async (slug, starter) => {
    cookie.ui = "2";
    const html = await render(slug);
    expect(html).toMatch(
      new RegExp(
        `^<main[^>]*><h1[^>]*>${escape(starter.name)}</h1><p[^>]*><a [^>]*href="/starters">Starters</a><span>${escape(starter.style)}</span></p>`,
      ),
    );
    expect(html).not.toContain(" · ");
    expect(html.match(NOTE)).toHaveLength(1);
    expect(html.match(/Ingredient values are typical/g)).toHaveLength(1);
  });

  it.each(cases)("%s: shows the name as the only h1, the style words, blurb, ingredient lines, basis line and note", async (slug, starter) => {
    const html = await render(slug);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(new RegExp(`<h1[^>]*>${escape(starter.name)}</h1>`));
    expect(html).toContain(escape(starter.style));
    expect(html).toContain(`>${escape(starter.blurb)}<`);
    for (const line of starter.fermentables) {
      const amount = amountAfter(html, nameOf(fermentables, line.id));
      expect(amount).toMatch(/^[\d.]+\u00a0kg$/);
      expect(parseFloat(amount)).toBeGreaterThan(0);
    }
    for (const line of starter.hops) {
      const amount = amountAfter(html, nameOf(hops, line.id));
      expect(amount).toMatch(/^[\d.]+\u00a0g$/);
      expect(parseFloat(amount)).toBeGreaterThan(0);
    }
    expect(html).toMatch(new RegExp(`<li[^>]*>${escape(nameOf(yeasts, starter.yeast)).replace(/[()]/g, "\\$&")}</li>`));
    expect(html).toContain(
      "Numbers for a 23\u00a0L batch on the Brew Monk 30 L preset. A recipe on your own equipment may differ.",
    );
    expect(html).toContain("Ingredient values are typical, not yet checked against a cited source.");
    expect(html).not.toMatch(/BJCP|style range|range-/i);
  });

  it.each(cases)("%s: shows the nine engine numbers formatted the way the recipe editor formats them", async (slug, starter) => {
    const html = await render(slug);
    const body = starterToBody(starter);
    const rows = numberRows(computeNumbers(body, PRESET));
    expect(rows.map((row) => row.id)).toEqual(["og", "fg", "abv", "ibu", "ebc", "pre-boil", "post-boil", "mash", "sparge"]);
    for (const row of rows) {
      expect(row.value).not.toBeNull();
      expect(html).toContain(`<dt>${escape(row.label)}</dt><dd data-testid="number-${row.id}">${row.value}</dd>`);
    }
    const { recipe, equipment } = toEngineInputs(body, PRESET);
    expect(html).toContain(`data-testid="number-og">${calculateRecipe(recipe, equipment).og.toFixed(3)}<`);
  });

  it("calls notFound for an unknown slug", async () => {
    await expect(render("no-such-starter")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("links a signed-out visitor to sign in with next set to the starter and the start marker, and shows no Start button", async () => {
    const html = await render("citra-pale-ale");
    expect(html).toMatch(/<a [^>]*href="\/sign-in\?next=%2Fstarters%2Fcitra-pale-ale%3Fstart%3D1"[^>]*>Sign in to start from this<\/a>/);
    expect(html).not.toContain(">Start from this</button>");
  });

  it("ignores the start marker for a signed-out visitor", async () => {
    expect(await render("citra-pale-ale", { start: "1" })).toBe(await render("citra-pale-ale"));
  });

  it("links to sign in when Supabase is not configured", async () => {
    auth.client = false;
    const html = await render("czech-pils");
    expect(html).toMatch(/<a [^>]*href="\/sign-in\?next=%2Fstarters%2Fczech-pils%3Fstart%3D1"[^>]*>Sign in to start from this<\/a>/);
    expect(html).not.toContain(">Start from this</button>");
  });

  it("shows a signed-in brewer the Start from this button and no sign-in link", async () => {
    auth.user = { id: "u1" };
    const html = await render("citra-pale-ale");
    expect(html).toMatch(/<button type="button"[^>]*>Start from this<\/button>/);
    expect(html).not.toContain("/sign-in");
    expect(html).not.toContain("Sign in to start from this");
  });

  it.each(cases)("%s: shows the mash temperature, boil time and one fermentation row per step", async (slug, starter) => {
    const html = await render(slug);
    expect(html).toContain(`<dt>Mash temperature</dt><dd data-testid="process-mash-temperature">${starter.mashTemperatureC}\u00a0°C</dd>`);
    expect(html).toContain('<dt>Boil time</dt><dd data-testid="process-boil-time">60\u00a0min</dd>');
    expect(starter.fermentationSteps!.length).toBeGreaterThan(0);
    starter.fermentationSteps!.forEach((step, index) => {
      const text = `${step.name}: ${step.temperatureC}\u00a0°C for ${step.days}\u00a0${step.days === 1 ? "day" : "days"}`;
      expect(html).toContain(`<dt>Fermentation</dt><dd data-testid="process-fermentation-${index + 1}">${escape(text)}</dd>`);
    });
    expect(html.match(/data-testid="process-fermentation-/g)).toHaveLength(starter.fermentationSteps!.length);
  });

  it("shows hop stand lines as Whirlpool and never Hop stand", async () => {
    const stand = starters.find((starter) => starter.hops.some((hop) => hop.use === "hopStand"))!;
    const html = await render(stand.slug);
    expect(html).toContain(`Whirlpool ${stand.hops.find((hop) => hop.use === "hopStand")!.timeMin}\u00a0min`);
    for (const starter of starters) expect(await render(starter.slug)).not.toContain("Hop stand");
  });

  it.each(cases)("%s: writes each hop use as Boil, Whirlpool or Dry hop, with a time except for dry hop", async (slug, starter) => {
    const html = await render(slug);
    for (const hop of starter.hops) {
      if (hop.use === "dryHop") expect(html).toMatch(/Dry hop(?! \d)/);
      else expect(html).toContain(`${hop.use === "boil" ? "Boil" : "Whirlpool"} ${hop.timeMin}\u00a0min`);
    }
    expect(html).not.toMatch(/>(boil|dry hop)[ <]/);
  });
});
