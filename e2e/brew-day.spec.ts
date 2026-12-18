import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { newWater, type RecipeBody } from "../lib/recipe/body";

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

function recipeBody(equipmentId: string): RecipeBody {
  return {
    name: "Batch log ale",
    styleId: null,
    equipmentProfileId: equipmentId,
    batchSizeL: 23,
    boilTimeMin: 60,
    fermentables: [
      { id: "f0", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true },
      { id: "f1", name: "Lactose", massKg: 0.3, potentialPpg: 37, colourLovibond: 0, use: "late", fermentable: true },
    ],
    hops: [
      { id: "h0", name: "Pellet hop", form: "pellet", massG: 30, alphaAcidPercent: 6, use: "boil", timeMin: 60, temperatureC: null },
      { id: "h1", name: "Dry pellet", form: "pellet", massG: 40, alphaAcidPercent: 6, use: "dryHop", timeMin: 0, temperatureC: null },
    ],
    fermentationSteps: [{ id: "s0", name: "Primary", temperatureC: 18, days: 10 }],
    yeasts: [{ id: "y0", name: "Dry yeast", attenuation: 0.75 }],
    water: newWater(),
    misc: [{ id: "m0", name: "Irish moss", amount: 1, unit: "g", stage: "boil", timeMin: 15, notes: "" }],
  };
}

async function seedRecipe(page: Page, context: BrowserContext) {
  const api = await serverClient(context);
  await page.goto("/equipment");
  await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
  const equipment = await api.from("equipment_profile").select("id").single();
  const body = recipeBody(equipment.data!.id as string);
  const id = crypto.randomUUID();
  const created = await api
    .from("recipe")
    .insert({ id, name: body.name, schema_version: 1, equipment_profile_id: body.equipmentProfileId, body });
  expect(created.error).toBeNull();
  await page.goto(`/recipes/${id}`);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await expect(page.locator("#recipe-name")).toHaveValue(body.name);
  return { api, recipeId: id };
}

async function brewThis(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Brew this" }).click();
  await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Batch log ale", level: 1 })).toBeFocused();
  return page.url().split("/").pop()!;
}

const checkboxes = (page: Page) => page.getByRole("checkbox");
const step = (page: Page, name: RegExp) => page.getByRole("checkbox", { name });

test("redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/batches/f0000000-0000-0000-0000-000000000001/brew-day");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("walks the checklist, keeps ticks across reloads and shows no timer", async ({ page, context }) => {
    await signIn(page, "brewday");
    await seedRecipe(page, context);
    const batchId = await brewThis(page);
    const frozenOg = (await page.getByRole("row", { name: /^Original gravity/ }).getByRole("cell").first().textContent())!.trim();

    await page.getByRole("link", { name: "Brew day checklist" }).click();
    await expect(page).toHaveURL(new RegExp(`/batches/${batchId}/brew-day$`));
    await expect(page.getByRole("heading", { name: /Brew day checklist: Batch log ale/, level: 1 })).toBeFocused();
    await expect(page.getByRole("link", { name: "Back to the batch" })).toHaveAttribute("href", `/batches/${batchId}`);

    const titles = await page.locator("ol > li label").allTextContents();
    expect(titles[0]).toMatch(/^Fill the mash water: \d+(\.\d)?\s*L/);
    expect(titles[1]).toMatch(/^Add the grain/);
    expect(titles[2]).toMatch(/^Mash at 66\s*°C/);
    expect(titles.some((title) => /^Add Pellet hop 30\s*g at 60\s*min/.test(title))).toBe(true);
    expect(titles.some((title) => /^Add Irish moss 1\s*g at 15\s*min/.test(title))).toBe(true);
    const at = (pattern: RegExp) => titles.findIndex((title) => pattern.test(title));
    const order = [/^Add the grain/, /^Add Lactose 0\.3\s*kg at flameout/, /^Record the original gravity/, /^Pitch the yeast/, /^Primary: 18\s*°C for 10\s*days/, /^Dry hop: Dry pellet 40\s*g/].map(at);
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(titles[at(/^Record the original gravity/)]).toContain(frozenOg);
    expect(at(/^Pitch the yeast/)).toBe(at(/^Record the original gravity/) + 1);
    expect(titles.at(-1)).toMatch(/^Dry hop/);
    await expect(page.getByText("At the end of primary")).toBeVisible();
    expect(await checkboxes(page).count()).toBe(titles.length);

    await step(page, /^Fill the mash water/).check();
    await step(page, /^Mash at/).check();
    await step(page, /^Add Lactose/).check();
    await step(page, /^Primary:/).check();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
    await page.reload();
    await expect(step(page, /^Add Lactose/)).toBeChecked();
    await expect(step(page, /^Primary:/)).toBeChecked();
    await expect(step(page, /^Pitch the yeast/)).not.toBeChecked();
    await expect(step(page, /^Fill the mash water/)).toBeChecked();
    await expect(step(page, /^Mash at/)).toBeChecked();
    await expect(step(page, /^Sparge/)).not.toBeChecked();

    await step(page, /^Add Irish moss 1\s*g at 15\s*min/).check();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
    await page.reload();
    await expect(step(page, /^Add Irish moss 1\s*g at 15\s*min/)).toBeChecked();

    await step(page, /^Mash at/).uncheck();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
    await page.reload();
    await expect(step(page, /^Fill the mash water/)).toBeChecked();
    await expect(step(page, /^Mash at/)).not.toBeChecked();

    await expect(page.locator("[role='timer'], time")).toHaveCount(0);
    await expect(page.getByText(/countdown/i)).toHaveCount(0);
  });

  test("shows Saving… at once and until the server acknowledges the tick, then Saved", async ({ page, context }) => {
    await signIn(page, "brewday-held");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await expect.poll(async () => (await api.from("batch").select("id").eq("id", batchId)).data?.length).toBe(1);
    await page.goto(`/batches/${batchId}/brew-day`);
    await expect(step(page, /^Mash at/)).toBeVisible();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");

    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    await page.route("**/rest/v1/rpc/save_document", async (route) => {
      calls += 1;
      await held;
      await route.continue();
    });
    await step(page, /^Mash at/).check();
    await expect(page.getByTestId("save-status")).toHaveText("Saving…", { timeout: 500 });
    await expect.poll(() => calls, { timeout: 10_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(2_000);
    await expect(page.getByTestId("save-status")).toHaveText("Saving…");

    release();
    await expect(page.getByTestId("save-status")).toHaveText("Saved", { timeout: 10_000 });
    await expect
      .poll(async () => (await api.from("batch").select("body").eq("id", batchId).single()).data?.body.ticked?.length)
      .toBe(1);
    await page.unroute("**/rest/v1/rpc/save_document");
  });

  test("links to the readings on the batch page and focuses them", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, "brewday-readings");
    await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await page.goto(`/batches/${batchId}/brew-day`);
    await page.getByRole("link", { name: "Go to readings" }).last().click();
    await expect(page).toHaveURL(new RegExp(`/batches/${batchId}#readings-title$`));
    await expect(page.getByRole("heading", { name: "Readings", level: 2 })).toBeFocused();
    await expect(page.getByRole("heading", { name: "Readings", level: 2 })).toBeInViewport();
  });

  test("fits 390 px with targets of at least 44 px", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, "brewday-narrow");
    await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await page.goto(`/batches/${batchId}/brew-day`);
    await expect(checkboxes(page).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    for (const box of await checkboxes(page).all()) {
      const rect = await box.boundingBox();
      expect(rect!.width).toBeGreaterThanOrEqual(44);
      expect(rect!.height).toBeGreaterThanOrEqual(44);
    }
  });
});
