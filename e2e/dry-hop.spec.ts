import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { newRecipeBody, type RecipeBody } from "../lib/recipe/body";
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

const NBSP = "\u00a0";

async function seed(page: Page, context: BrowserContext) {
  const api = await serverClient(context);
  await page.goto("/equipment");
  await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
  const equipment = await api.from("equipment_profile").select("id").single();
  const equipmentId = equipment.data!.id as string;
  const style = await api
    .from("style")
    .insert({
      id: crypto.randomUUID(),
      name: "American Pale Ale",
      schema_version: 1,
      body: { ogMin: 1.045, ogMax: 1.06, fgMin: 1.01, fgMax: 1.015, ibuMin: 30, ibuMax: 50, srmMin: 5, srmMax: 10, abvMin: 4.5, abvMax: 6.2 },
    })
    .select("id")
    .single();
  expect(style.error).toBeNull();
  const styleId = style.data!.id as string;
  const body: RecipeBody = {
    ...newRecipeBody("Dry hop ale"),
    equipmentProfileId: equipmentId,
    styleId,
    batchSizeL: 20,
    fermentables: [{ id: "f1", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true }],
    hops: [{ id: "h1", name: "Late hop", form: "pellet", massG: 120, alphaAcidPercent: 5, use: "boil", timeMin: 10, temperatureC: null }],
    yeasts: [{ id: "y1", name: "Ale yeast", attenuation: 0.75 }],
  };
  const id = crypto.randomUUID();
  const created = await api
    .from("recipe")
    .insert({ id, name: body.name, schema_version: 1, equipment_profile_id: equipmentId, style_id: styleId, body });
  expect(created.error).toBeNull();
  await page.goto(`/recipes/${id}`);
  await enterEditing(page);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await expect(page.locator("#recipe-name")).toHaveValue(body.name);
}

test.describe("dry hop total", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("appears when a line becomes a dry hop, follows the amount and fits 393 px", async ({ page, context }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await signIn(page, "dry-hop");
    await seed(page, context);
    const hops = page.locator('section[aria-labelledby="hops-title"]');
    await expect(hops.getByText("Typical for")).toHaveCount(0);
    await openLine(lineById(page, "h1"));
    await hops.locator("#h1-use").selectOption("dryHop");
    await expect(hops).toContainText(`Dry hop 120${NBSP}g. Typical for a pale ale at 20${NBSP}L: 40-160${NBSP}g`, { useInnerText: false });
    await expect(hops.getByText("General guidance, not an engine result")).toBeVisible();
    await hops.locator("#h1-mass").fill("90");
    await expect(hops).toContainText(`Dry hop 90${NBSP}g.`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});
