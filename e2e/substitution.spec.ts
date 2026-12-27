import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import type { FermentableUse, HopForm, HopUse } from "@krausenbrew/brew-calc";
import { calculateRecipe, hopMassForSameIbu } from "../packages/brew-calc/src/index";
import { PRESET } from "../lib/equipment/preset";
import { newWater, toEngineInputs, type RecipeBody } from "../lib/recipe/body";
import { afterPanelId, enterEditing, isNewLook, lineAction, lineNamed, openLine } from "./editing";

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
  return { id, body, api };
}

const NBSP = "\u00a0";
const hopSection = (page: Page) => page.locator('section[aria-labelledby="hops-title"]');
const cell = (page: Page, when: "before" | "after", key: string) => page.getByTestId(`sub-${when}-${key}`);
const status = (page: Page) => page.getByTestId("save-status");

type CatalogueData<T> = { items: T[] };
const readCatalogue = <T,>(file: string) =>
  (JSON.parse(readFileSync(new URL(`../packages/catalog/data/${file}`, import.meta.url), "utf8")) as CatalogueData<T>).items;
const catalogueHops = readCatalogue<{ name: string; alphaAcidPercent: number; verified: boolean }>("hops.json");
const fermentables = readCatalogue<{ name: string; potentialPpg: number; colourLovibond: number; fermentable: boolean; verified: boolean }>("fermentables.json");

const newHop = catalogueHops.find((item) => !item.verified && item.alphaAcidPercent > 8)!;
const newMalt = fermentables.find((item) => !item.verified && item.fermentable)!;

async function pick(page: Page, name: string) {
  await page.getByRole("searchbox").fill(name);
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).first().click();
}

function numbersFor(body: RecipeBody) {
  const inputs = toEngineInputs(body, PRESET);
  return { inputs, result: calculateRecipe(inputs.recipe, inputs.equipment) };
}

test.describe("substitution", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("previews a hop swap with the engine's numbers and keeps the IBU on request", async ({ page, context }) => {
    await signIn(page, "sub-hop");
    const { body } = await seed(page, context, 561365, { ogMin: 1.04, ogMax: 1.048 });
    const old = body.hops[0];
    const before = numbersFor(body);

    await (await lineAction(lineNamed(page, old.name), `Substitute ${old.name}`)).click();
    await pick(page, newHop.name);
    await expect(page.getByRole("heading", { name: new RegExp(`^Replace ${old.name} with ${newHop.name}`) })).toBeFocused();
    await expect(page.getByText("Lines marked unverified use typical catalogue values")).toHaveCount(1);

    const keepAmount = numbersFor({ ...body, hops: [{ ...old, alphaAcidPercent: newHop.alphaAcidPercent }, ...body.hops.slice(1)] }).result;
    await expect(cell(page, "before", "og")).toHaveText(before.result.og.toFixed(3));
    await expect(cell(page, "before", "ibu")).toHaveText(`${before.result.ibu.toFixed(1)}${NBSP}IBU`);
    await expect(cell(page, "before", "ebc")).toHaveText(`${before.result.ebc.toFixed(1)}${NBSP}EBC`);
    await expect(cell(page, "after", "og")).toHaveText(keepAmount.og.toFixed(3));
    await expect(cell(page, "after", "ibu")).toHaveText(`${keepAmount.ibu.toFixed(1)}${NBSP}IBU`);
    await expect(cell(page, "after", "ebc")).toHaveText(`${keepAmount.ebc.toFixed(1)}${NBSP}EBC`);
    await expect(page.getByTestId("sub-before-fit-og")).toContainText("Above style range");
    await expect(page.getByLabel(`OG above style range, ${before.result.og.toFixed(3)}${NBSP}SG vs 1.040 to 1.048${NBSP}SG`).first()).toBeVisible();

    const replacement = { ...old, alphaAcidPercent: newHop.alphaAcidPercent };
    const exact = hopMassForSameIbu(before.inputs.recipe, before.inputs.equipment, 0, replacement)!;
    const massG = Math.round(exact * 10) / 10;
    await page.getByLabel(/^Keep IBU/).check();
    await expect(page.locator("label", { hasText: /^Keep IBU/ })).toHaveText(`Keep IBU (${Number(massG.toFixed(1))}${NBSP}g)`);
    const keepIbu = numbersFor({ ...body, hops: [{ ...replacement, massG }, ...body.hops.slice(1)] }).result;
    await expect(cell(page, "after", "ibu")).toHaveText(`${keepIbu.ibu.toFixed(1)}${NBSP}IBU`);
    expect(Math.abs(keepIbu.ibu - before.result.ibu)).toBeLessThan(0.05);
  });

  test("offers only keep amount for a fermentable and shows OG and colour before and after", async ({ page, context }) => {
    await signIn(page, "sub-malt");
    const { body } = await seed(page, context, 561365, { ogMin: 1.04, ogMax: 1.048 });
    const old = body.fermentables[0];
    await (await lineAction(lineNamed(page, old.name), `Substitute ${old.name}`)).click();
    await pick(page, newMalt.name);
    const after = numbersFor({
      ...body,
      fermentables: [{ ...old, potentialPpg: newMalt.potentialPpg, colourLovibond: newMalt.colourLovibond, fermentable: newMalt.fermentable }, ...body.fermentables.slice(1)],
    }).result;
    await expect(cell(page, "after", "og")).toHaveText(after.og.toFixed(3));
    await expect(cell(page, "after", "ebc")).toHaveText(`${after.ebc.toFixed(1)}${NBSP}EBC`);
    await expect(page.getByLabel(/^Keep amount/)).toBeChecked();
    await expect(page.getByLabel(/^Keep IBU/)).toHaveCount(0);
  });

  test("accepts as one saved edit, cancels without one, and manages focus", async ({ page, context }) => {
    await signIn(page, "sub-accept");
    const { id, body, api } = await seed(page, context, 561365, { ogMin: 1.04, ogMax: 1.048 });
    const old = body.hops[0];
    const firstHop = () => hopSection(page).locator("li").first();
    const lineId = (await firstHop().getAttribute("data-line-id"))!;
    const names = body.hops.map((hop) => hop.name);

    await (await lineAction(lineNamed(page, old.name), `Substitute ${old.name}`)).click();
    await page.keyboard.press("Escape");
    await expect(page.locator(afterPanelId(lineId, "substitute"))).toBeFocused();
    await expect(page.getByRole("searchbox")).toHaveCount(0);

    await (await lineAction(lineNamed(page, old.name), `Substitute ${old.name}`)).click();
    await pick(page, newHop.name);
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator(afterPanelId(lineId, "substitute"))).toBeFocused();
    await expect(firstHop().locator("strong")).toHaveText(old.name);

    await (await lineAction(lineNamed(page, old.name), `Substitute ${old.name}`)).click();
    await pick(page, newHop.name);
    const afterIbu = (await cell(page, "after", "ibu").textContent())!;
    await page.getByRole("button", { name: "Accept" }).click();
    await expect(firstHop().locator("strong")).toHaveText(newHop.name);
    await expect(page.locator(":focus")).toHaveAccessibleName(`${isNewLook() ? "More actions for" : "Substitute"} ${newHop.name}`);
    await expect(status(page)).toHaveText("Saved");
    await expect.poll(async () => (await api.from("recipe").select("body").eq("id", id).single()).data?.body.hops[0].name).toBe(newHop.name);
    await expect(page.getByTestId("number-ibu")).toHaveText(afterIbu);

    await page.reload();
    await enterEditing(page);
    const line = firstHop();
    await openLine(line);
    await expect(line.locator("strong")).toHaveText(newHop.name);
    await expect(line.locator('input[id$="-mass"]')).toHaveValue(String(old.massG));
    await expect(line).toContainText(`α${NBSP}${newHop.alphaAcidPercent.toFixed(1)}${NBSP}%`);
    await expect(page.getByTestId("number-ibu")).toHaveText(afterIbu);
    expect(await hopSection(page).locator("li strong").allTextContents()).toEqual([newHop.name, ...names.slice(1)]);

    const saved = (await api.from("recipe").select("body").eq("id", id).single()).data!.body;
    await (await lineAction(lineNamed(page, newHop.name), `Substitute ${newHop.name}`)).click();
    await pick(page, catalogueHops.find((item) => item.name !== newHop.name)!.name);
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.reload();
    await enterEditing(page);
    await expect(firstHop().locator("strong")).toHaveText(newHop.name);
    expect((await api.from("recipe").select("body").eq("id", id).single()).data!.body).toEqual(saved);
  });

  test("fits a 390 px screen with 44 px targets and disables keep IBU for a dry hop", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, "sub-mobile");
    const { body } = await seed(page, context, 425636, { ogMin: 1.04, ogMax: 1.048 });
    const dryIndex = body.hops.findIndex((hop) => hop.use === "dryHop");
    const dry = body.hops[dryIndex];
    const button = await lineAction(lineNamed(page, dry.name), `Substitute ${dry.name}`);
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await button.click();
    await pick(page, newHop.name);
    await expect(page.getByLabel(/^Keep IBU/)).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByText("Dry hops add no bitterness, so there is no IBU to keep.")).toBeVisible();
    for (const name of ["Accept", "Cancel", "Choose another"]) {
      expect((await page.getByRole("button", { name, exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    for (const when of ["before", "after"]) {
      const marker = page.getByTestId(`sub-${when}-fit-og`).getByRole("img");
      await expect(marker).toHaveCount(1);
      const box = (await marker.boundingBox())!;
      const lineHeight = await marker.evaluate((node) => parseFloat(getComputedStyle(node).lineHeight) || node.getBoundingClientRect().height);
      expect(box.height).toBeLessThan(lineHeight * 2);
      const cellBox = (await page.getByTestId(`sub-${when}-fit-og`).boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(cellBox.x + cellBox.width + 1);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
