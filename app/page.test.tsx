import { calculateRecipe } from "@krausenbrew/brew-calc";
import { starters } from "@krausenbrew/catalog";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRESET } from "../lib/equipment/preset";
import { RECIPES_MATCHED, WATER_SNAPSHOTS_MATCHED } from "../lib/home/proof";
import { toEngineInputs } from "../lib/recipe/body";
import { NBSP } from "../lib/recipe/fields";
import { starterToBody } from "../lib/recipe/starter";
import { format } from "../lib/recipe/style-fit";

const cookie = vi.hoisted(() => ({ ui: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (cookie.ui === undefined ? undefined : { value: cookie.ui }) }),
}));
const auth = vi.hoisted(() => ({ client: true, user: null as { id: string; user_metadata?: Record<string, unknown> } | null, inserts: [] as string[] }));
vi.mock("../lib/supabase/server", () => {
  const empty = { data: [], error: null };
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "is", "order", "limit", "in", "not", "neq", "or"]) chain[method] = () => chain;
  let table = "";
  chain.insert = () => (auth.inserts.push(table), chain);
  chain.single = async () => ({ data: null, error: { message: "x" } });
  chain.maybeSingle = async () => ({ data: null, error: null });
  chain.then = (resolve: (value: typeof empty) => void) => resolve(empty);
  return {
    createClient: async () =>
      auth.client ? { auth: { getUser: async () => ({ data: { user: auth.user } }) }, from: (name: string) => ((table = name), chain) } : null,
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

import Home from "./page";

const HERO = "Turn a recipe you found into a brew day on your system.";

async function render() {
  return renderToStaticMarkup(await Home()).replaceAll("&#x27;", "'").replaceAll("&quot;", '"');
}

const main = (html: string) => html.slice(html.indexOf("<main"), html.indexOf("</main>"));

describe("home page", () => {
  beforeEach(() => {
    auth.client = true;
    auth.user = null;
    auth.inserts = [];
    cookie.ui = undefined;
  });

  describe.each([
    ["with no user", true],
    ["without Supabase", false],
  ])("signed out %s", (_, client) => {
    it("renders the hero with Sign in and the workbench, links only to the starter pages, and no ingredients links", async () => {
      auth.client = client;
      const html = await render();
      expect(html.match(/<h1/g)).toHaveLength(1);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${HERO}</h1>`));
      expect(html).toContain(">Free homebrew recipe tool<");
      expect(html).toContain(
        "Type it in once. Krausenbrew scales it to your equipment, swaps what your shop doesn't stock and builds your water, with every number worked out as you type. Then brew it from a clear checklist.",
      );
      expect(html).toMatch(/<a[^>]*href="\/sign-in"[^>]*>Sign in<\/a>/);
      expect(html).toContain(">Drag a slider to test the real calculator.<");
      expect(html).not.toContain("on the right");
      expect(html).toContain(">Citra pale ale</h2>");
      expect(html).toContain('type="range"');
      expect(html).toContain('data-engine-version="0.0.0"');
      expect([...main(html).matchAll(/href="(\/starters[^"]*)"/g)].map((m) => m[1])).toEqual(
        starters.map((starter) => `/starters/${starter.slug}`),
      );
      expect(main(html)).not.toContain('href="/ingredients');
    });
  });

  it("renders the dashboard with a Welcome back h1 when signed in", async () => {
    auth.user = { id: "u1" };
    const html = await render();
    expect(auth.inserts).toEqual(["equipment_profile"]);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/^<main data-engine-version="0.0.0">/);
    expect(html).toMatch(/<h1[^>]*>Welcome back<\/h1>/);
    expect(html).toContain(">Start your first recipe</h2>");
    expect(html).toContain(">Build around</h2>");
    expect(html).not.toContain(HERO);
  });

  it.each([
    ["a stored name", { display_name: "Ada" }, "Welcome back, Ada"],
    ["a padded name", { display_name: "  Ada  " }, "Welcome back, Ada"],
    ["no metadata", undefined, "Welcome back"],
    ["a blank name", { display_name: "   " }, "Welcome back"],
    ["a number", { display_name: 42 }, "Welcome back"],
    ["an object", { display_name: { first: "Ada" } }, "Welcome back"],
    ["only the Google name", { name: "Ada", full_name: "Ada" }, "Welcome back"],
    ["a longer name", { display_name: "a".repeat(41) }, `Welcome back, ${"a".repeat(40)}`],
    ["an emoji at the limit", { display_name: `${"a".repeat(39)}\u{1F37A}bc` }, `Welcome back, ${"a".repeat(39)}\u{1F37A}`],
  ])("greets the signed-in user for %s", async (_label, metadata, heading) => {
    auth.user = { id: "u1", user_metadata: metadata };
    const html = await render();
    expect(html).toContain(`>${heading}</h1>`);
  });

  it.each([undefined, "1"])("renders the v1 dashboard with the ui cookie %s", async (ui) => {
    auth.user = { id: "u1" };
    cookie.ui = ui;
    const html = await render();
    expect(html).toMatch(/<h1[^>]*>Welcome back<\/h1>/);
    expect(html).not.toMatch(/<h1[^>]*>Home<\/h1>/);
  });

  it.each([
    ["without a display name", {}],
    ["with a display name", { display_name: "Ada" }],
  ])("has one Home h1 and no greeting in v2 %s", async (_label, metadata) => {
    auth.user = { id: "u1", user_metadata: metadata };
    cookie.ui = "2";
    const html = await render();
    expect(html).not.toContain("Welcome back");
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Home<\/h1>/);
  });

  it("shows the proof strip with the golden figures and a link to the tests", async () => {
    const html = await render();
    expect(html).toMatch(/<h2[^>]*>Why trust the numbers<\/h2>/);
    expect(html).toContain(`>${RECIPES_MATCHED} / ${RECIPES_MATCHED}<`);
    expect(html).toContain(`>${WATER_SNAPSHOTS_MATCHED} / ${WATER_SNAPSHOTS_MATCHED}<`);
    expect(html).toContain("real recipes match an established brewing calculator on OG, IBU, colour and volumes.");
    expect(html).toContain("water snapshots match on salts and ions.");
    expect(html).toContain(
      '<a href="https://github.com/ilpo00/krausenbrew/tree/main/packages/brew-calc/test/golden">The tests are public.</a>',
    );
  });

  it("shows How it works with three steps", async () => {
    const html = await render();
    const how = html.slice(html.indexOf('id="how"'), html.indexOf("</section>", html.indexOf('id="how"')));
    expect(html).toMatch(/<section id="how"/);
    expect(how).toMatch(/<h2[^>]*>From a video to a brew day<\/h2>/);
    expect([...how.matchAll(/<h3>([^<]*)<\/h3>/g)].map((m) => m[1])).toEqual(["Type it in", "Make it yours", "Brew it"]);
    expect(how).toContain("<ol");
  });

  it("shows a card per starter with engine numbers and the starting-points note", async () => {
    const html = await render();
    const cards = html.split("<article").slice(1).map((card) => card.slice(0, card.indexOf("</article>")));
    expect(html).toMatch(/<h2[^>]*>Starter recipes<\/h2>/);
    expect(html).toContain(">Need an idea?<");
    expect(cards).toHaveLength(starters.length);
    expect(starters).toHaveLength(6);
    for (const [index, starter] of starters.entries()) {
      const card = cards[index];
      const { recipe, equipment } = toEngineInputs(starterToBody(starter), PRESET);
      const result = calculateRecipe(recipe, equipment);
      expect(card).toContain(`<h3><a href="/starters/${starter.slug}">${starter.name}</a></h3>`);
      expect(card.match(/<a /g)).toHaveLength(1);
      expect(card).toContain(`>${starter.style}<`);
      expect(card).toContain(`>${starter.blurb}<`);
      expect(card).toContain(`>OG${NBSP}${format("og", result.og)}<`);
      expect(card).toContain(`>${format("ibu", result.ibu)}${NBSP}IBU<`);
      expect(card).toContain(`>${format("abv", result.abv)}${NBSP}%<`);
      expect(card).toContain(`>${format("ebc", result.ebc)}${NBSP}EBC<`);
      expect(card).toMatch(/aria-hidden="true" style="background:#[0-9A-F]{6}"/);
      expect(card).not.toMatch(/data-testid="number-|<output|aria-live/);
    }
    expect(html).toContain(
      "These are starting points, not award recipes. Ingredient values are typical, not yet checked against a cited source.",
    );
  });

  it("never names the reference tool, BJCP or style fit", async () => {
    const html = await render();
    expect(html).not.toMatch(/grainfather/i);
    expect(html).not.toMatch(/BJCP/);
    expect(html).not.toMatch(/style fit/i);
  });
});
