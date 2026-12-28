import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import type { FermentableUse, HopForm, HopUse } from "@krausenbrew/brew-calc";
import { calculateRecipe } from "../packages/brew-calc/src/index";
import { PRESET } from "../lib/equipment/preset";
import { newWater, toEngineInputs, type RecipeBody } from "../lib/recipe/body";
import { enterEditing, lineById, openLine } from "./editing";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;

async function readCode(address: string): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const list = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`);
    const { messages } = (await list.json()) as { messages: { ID: string }[] };
    if (messages.length > 0) {
      const message = await fetch(`${mailpit}/api/v1/message/${messages[0].ID}`);
      const { Text } = (await message.json()) as { Text: string };
      const match = Text.match(/\b(\d{6})\b/);
      if (match) return match[1];
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No sign-in code arrived for ${address}`);
}

async function signIn(page: Page, tag: string) {
  const address = `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(address);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("6-digit code").fill(await readCode(address));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/recipes$/);
}

async function serverClient(context: BrowserContext) {
  const cookies = (await context.cookies()).filter((cookie) => /-auth-token(\.\d+)?$/.test(cookie.name));
  const joined = cookies
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((cookie) => decodeURIComponent(cookie.value))
    .join("");
  const raw = joined.startsWith("base64-") ? Buffer.from(joined.slice(7), "base64url").toString() : joined;
  const { access_token: token } = JSON.parse(raw) as { access_token: string };
  return createClient(url!, anonKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

const FERMENTABLE_USE: Record<number, FermentableUse> = { 10: "mash", 20: "extract", 30: "steep", 40: "late" };
const HOP_FORM: Record<number, HopForm> = { 10: "leaf", 20: "pellet", 30: "plug" };
const HOP_USE: Record<number, HopUse> = { 10: "mash", 15: "firstWort", 20: "boil", 30: "hopStand", 40: "dryHop" };

type Fixture = {
  id: number;
  name: string;
  batch_size: number;
  boil_time: number;
  fermentables: { name: string; amount: number; ppg: number; lovibond: number; fermentable_usage_type_id: number }[];
  hops: { name?: string; amount: number; aa: number; time: number; temperature: number | null; hop_usage_type_id: number; hop_type_id: number }[];
  yeasts: { name: string; attenuation: number }[];
};

const fixtures = (
  JSON.parse(readFileSync(new URL("../docs/phase-2/fixtures/gf-user-recipes.json", import.meta.url), "utf8")) as {
    recipes: Fixture[];
  }
).recipes;

function bodyFromFixture(fixture: Fixture, equipmentId: string, styleId: string | null): RecipeBody {
  return {
    name: `Fixture ${fixture.id}`,
    styleId,
    equipmentProfileId: equipmentId,
    batchSizeL: fixture.batch_size,
    boilTimeMin: fixture.boil_time,
    fermentables: fixture.fermentables.map((f, index) => ({
      id: `f${index}`,
      name: f.name,
      massKg: f.amount,
      potentialPpg: f.ppg,
      colourLovibond: f.lovibond,
      use: FERMENTABLE_USE[f.fermentable_usage_type_id],
      fermentable: true,
    })),
    hops: fixture.hops.map((h, index) => ({
      id: `h${index}`,
      name: `Hop ${index + 1}`,
      form: HOP_FORM[h.hop_type_id],
      massG: h.amount,
      alphaAcidPercent: h.aa,
      use: HOP_USE[h.hop_usage_type_id],
      timeMin: h.time,
      temperatureC: h.temperature,
    })),
    yeasts: fixture.yeasts.map((y, index) => ({ id: `y${index}`, name: y.name, attenuation: y.attenuation })),
    water: newWater(),
  };
}

async function seed(page: Page, context: BrowserContext, fixtureId: number, style?: { ogMin: number; ogMax: number }) {
  const api = await serverClient(context);
  await page.goto("/equipment");
  await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
  const equipment = await api.from("equipment_profile").select("id").single();
  const equipmentId = equipment.data!.id as string;
  let styleId: string | null = null;
  if (style) {
    styleId = crypto.randomUUID();
    const inserted = await api.from("style").insert({
      id: styleId,
      name: "Tight pale",
      schema_version: 1,
      body: {
        ogMin: style.ogMin, ogMax: style.ogMax, fgMin: 1.005, fgMax: 1.02, ibuMin: 0, ibuMax: 150,
        srmMin: 0, srmMax: 100, abvMin: 0, abvMax: 20,
      },
    });
    expect(inserted.error).toBeNull();
  }
  const fixture = fixtures.find((item) => item.id === fixtureId)!;
  const body = bodyFromFixture(fixture, equipmentId, styleId);
  const id = crypto.randomUUID();
  const created = await api
    .from("recipe")
    .insert({ id, name: body.name, schema_version: 1, equipment_profile_id: equipmentId, style_id: styleId, body });
  expect(created.error).toBeNull();
  await page.goto(`/recipes/${id}`);
  await enterEditing(page);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await expect(page.locator("#recipe-name")).toHaveValue(body.name);
  return { id, body };
}

const text = (page: Page, id: string) => page.getByTestId(`number-${id}`);

test.describe("live calculations", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("labels FG as an estimate", async ({ page, context }) => {
    await signIn(page, "calc-label");
    await seed(page, context, 425636);
    await expect(page.getByRole("heading", { name: "Numbers" })).toBeVisible();
    await expect(page.locator("dt", { hasText: "Final gravity" })).toHaveText("Final gravity (estimate)");
    for (const id of ["og", "fg", "abv", "ibu", "ebc", "pre-boil", "post-boil", "mash", "sparge"]) {
      await expect(text(page, id)).not.toHaveText("–");
    }
  });

  test("updates IBU offline within 200 ms of a hop edit", async ({ page, context }) => {
    await signIn(page, "calc-offline");
    await seed(page, context, 425636);
    await expect(text(page, "ibu")).not.toHaveText("–");
    await openLine(lineById(page, "h0"));
    await context.setOffline(true);
    await page.route("**/*", (route) => route.abort());
    const before = (await text(page, "ibu").textContent())!;
    await page.locator("#h0-mass").fill("80");
    await expect(text(page, "ibu")).not.toHaveText(before, { timeout: 200 });
  });

  test("marks OG above the style range and nothing without a style", async ({ page, context }) => {
    await signIn(page, "calc-range");
    const { body } = await seed(page, context, 561365, { ogMin: 1.04, ogMax: 1.048 });
    const inputs = toEngineInputs(body, PRESET);
    const og = calculateRecipe(inputs.recipe, inputs.equipment).og;
    expect(og).toBeGreaterThan(1.048);
    await expect(page.getByLabel(`OG above style range, ${og.toFixed(3)}\u00a0SG vs 1.040 to 1.048\u00a0SG`)).toBeVisible();
    await expect(page.getByLabel(/^FG (above|below) style range/)).toHaveCount(0);
    await expect(page.getByTestId("range-og")).toContainText("Style 1.040 to 1.048");

    await page.locator("#recipe-style").selectOption({ label: "No style" });
    await expect(page.getByLabel(/style range/)).toHaveCount(0);
    await expect(page.getByTestId("range-og")).toHaveCount(0);
  });

  for (const fixtureId of [425636, 561365, 1126336]) {
    test(`shows the engine numbers for golden recipe ${fixtureId}`, async ({ page, context }) => {
      await signIn(page, `calc-golden-${fixtureId}`);
      const { body } = await seed(page, context, fixtureId);
      const inputs = toEngineInputs(body, PRESET);
      const r = calculateRecipe(inputs.recipe, inputs.equipment);
      await expect(text(page, "og")).toHaveText(r.og.toFixed(3));
      await expect(text(page, "fg")).toHaveText(r.fg.toFixed(3));
      await expect(text(page, "abv")).toHaveText(`${r.abv.toFixed(1)} %`);
      await expect(text(page, "ibu")).toHaveText(`${r.ibu.toFixed(1)} IBU`);
      await expect(text(page, "ebc")).toHaveText(`${r.ebc.toFixed(1)} EBC`);
      await expect(text(page, "pre-boil")).toHaveText(`${r.volumes.preBoilL.toFixed(1)} L`);
      await expect(text(page, "post-boil")).toHaveText(`${r.volumes.postBoilL.toFixed(1)} L`);
      await expect(text(page, "mash")).toHaveText(`${r.volumes.mashL.toFixed(1)} L`);
      await expect(text(page, "sparge")).toHaveText(`${r.volumes.spargeL.toFixed(1)} L`);
    });
  }
});
