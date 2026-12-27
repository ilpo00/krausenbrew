import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { newRecipeBody, type RecipeBody } from "../lib/recipe/body";
import { afterPanelId, enterEditing, lineAction, lineById } from "./editing";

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

const HOP = "Pack hop";

async function seed(page: Page, context: BrowserContext) {
  const api = await serverClient(context);
  await page.goto("/equipment");
  await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
  const equipment = await api.from("equipment_profile").select("id").single();
  const equipmentId = equipment.data!.id as string;
  const body: RecipeBody = {
    ...newRecipeBody("Pack fit ale"),
    equipmentProfileId: equipmentId,
    fermentables: [{ id: "f1", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true }],
    hops: [{ id: "h1", name: HOP, form: "pellet", massG: 180, alphaAcidPercent: 5, use: "boil", timeMin: 60, temperatureC: null }],
    yeasts: [{ id: "y1", name: "Ale yeast", attenuation: 0.75 }],
  };
  const id = crypto.randomUUID();
  const created = await api
    .from("recipe")
    .insert({ id, name: body.name, schema_version: 1, equipment_profile_id: equipmentId, style_id: null, body });
  expect(created.error).toBeNull();
  await page.goto(`/recipes/${id}`);
  await enterEditing(page);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await expect(page.locator("#recipe-name")).toHaveValue(body.name);
  return { id, api };
}

const NBSP = " ";
const option = (page: Page, text: string) => page.getByLabel(new RegExp(`^${text.replace(/[()/]/g, "\\$&")}`));

test.describe("fit to packs", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("offers 150 g and 200 g for 180 g with a 200 g pack and saves the pick as one edit", async ({ page, context }) => {
    await signIn(page, "pack-fit");
    const { id, api } = await seed(page, context);
    const button = page.locator(afterPanelId("h1", "pack-fit"));
    const fit = async () => (await lineAction(lineById(page, "h1"), `Fit ${HOP} to packs`)).click();
    const saved = async () => (await api.from("recipe").select("version, body").eq("id", id).single()).data!;
    const revisions = async () => (await api.from("document_revision").select("id").eq("subject_id", id)).data!.length;

    await fit();
    await expect(page.getByRole("heading", { name: `Fit ${HOP} to packs` })).toBeFocused();
    await page.getByLabel("Pack size").fill("200");
    await expect(page.getByRole("radio")).toHaveCount(2);
    await expect(option(page, `150${NBSP}g (3/4 of a pack)`)).toBeVisible();
    await expect(option(page, `200${NBSP}g (1 pack)`)).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(button).toBeFocused();
    await expect(page.getByRole("radio")).toHaveCount(0);
    expect((await saved()).body.hops[0].massG).toBe(180);

    const before = await saved();
    const revisionsBefore = await revisions();
    await fit();
    await expect(page.getByLabel("Pack size")).toHaveValue("100");
    await page.getByLabel("Pack size").fill("200");
    await option(page, `150${NBSP}g (3/4 of a pack)`).check();
    await page.getByRole("button", { name: "Accept" }).click();
    await expect(button).toBeFocused();
    await expect(page.locator("#h1-mass")).toHaveValue("150");
    await expect(page.getByTestId("save-status")).toHaveText("Saved", { timeout: 15_000 });
    await expect.poll(async () => (await saved()).body.hops[0].massG).toBe(150);
    expect((await saved()).version).toBe(before.version + 1);
    expect(await revisions()).toBe(revisionsBefore + 1);
  });

  test("fits a 390 px screen with the panel open", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, "pack-fit-mobile");
    await seed(page, context);
    await (await lineAction(lineById(page, "h1"), `Fit ${HOP} to packs`)).click();
    await expect(page.getByRole("radio")).toHaveCount(2);
    for (const name of ["Accept", "Cancel"]) {
      expect((await page.getByRole("button", { name, exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
