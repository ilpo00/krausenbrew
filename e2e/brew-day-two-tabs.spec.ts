import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { newWater, type RecipeBody } from "../lib/recipe/body";
import { isNewLook } from "./editing";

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
    fermentables: [{ id: "f0", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true }],
    hops: [{ id: "h0", name: "Pellet hop", form: "pellet", massG: 30, alphaAcidPercent: 6, use: "boil", timeMin: 60, temperatureC: null }],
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
  await expect(page.getByRole("heading", { name: body.name, level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Brew this" })).not.toHaveAttribute("aria-disabled");
  return { api, recipeId: id };
}

async function brewThis(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Brew this" }).click();
  await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Batch log ale", level: 1 })).toBeFocused();
  return page.url().split("/").pop()!;
}

const takeOver = (page: Page) => page.getByRole("button", { name: "Open in another tab: edit here instead" });
const status = (page: Page) => page.getByTestId("save-status");

const VERSIONS = [
  { ui: "1", tick: (page: Page) => page.getByRole("checkbox", { name: /^Fill the mash water/ }) },
  { ui: "2", tick: (page: Page) => page.getByRole("button", { name: "Done", exact: true }) },
];

async function expectTicked(page: Page, ui: string) {
  if (ui === "1") await expect(page.getByRole("checkbox", { name: /^Fill the mash water/ })).toBeChecked();
  else await expect(page.getByRole("heading", { name: "Add the grain", level: 1 })).toBeVisible();
}

for (const { ui, tick } of VERSIONS) test.describe(`signed in, ui ${ui}`, () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");
  test.skip(() => isNewLook(), "runs with ui=1 and ui=2 itself; chromium runs both");

  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([{ name: "ui", value: ui, url: baseURL! }]);
  });

  test("a second brew-day tab is read-only, and a tick just before the take-over reaches the server and the new tab", async ({ page, context }) => {
    await signIn(page, "brew-day-two-tabs");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await expect.poll(async () => (await api.from("batch").select("id").eq("id", batchId)).data?.length).toBe(1);
    await page.goto(`/batches/${batchId}/brew-day`);
    await expect(tick(page)).toBeEnabled();
    await expect(takeOver(page)).toHaveCount(0);

    const other = await context.newPage();
    await other.goto(page.url());
    await expect(takeOver(other)).toBeVisible();
    await expect(tick(other)).toBeDisabled();
    await expect(status(other)).toHaveCount(0);

    await tick(page).click();
    await takeOver(other).click();

    await expect(tick(other)).toBeEnabled();
    await expectTicked(other, ui);
    await expect
      .poll(async () => (await api.from("batch").select("body").eq("id", batchId).single()).data?.body.ticked?.length)
      .toBe(1);
    await expect(takeOver(page)).toBeVisible();
    await expect(tick(page)).toBeDisabled();
    await expect(page.locator("#batch-lock-notice")).toBeFocused();
    await expect(page.getByText(/conflict/i)).toHaveCount(0);
  });

  test("an open brew-day tab blocks the batch page for the same batch, and the other way round", async ({ page, context }) => {
    await signIn(page, "cross-surface");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await expect.poll(async () => (await api.from("batch").select("id").eq("id", batchId)).data?.length).toBe(1);
    await expect(takeOver(page)).toHaveCount(0);
    await page.close();

    const brewDay = await context.newPage();
    await brewDay.goto(`/batches/${batchId}/brew-day`);
    await expect(tick(brewDay)).toBeEnabled();
    const batchPage = await context.newPage();
    await batchPage.goto(`/batches/${batchId}`);
    await expect(takeOver(batchPage)).toBeVisible();
    await expect(batchPage.locator("#batch-notes")).toBeDisabled();

    await takeOver(batchPage).click();
    await expect(batchPage.locator("#batch-notes")).toBeEnabled();
    await expect(takeOver(brewDay)).toBeVisible();
    await expect(tick(brewDay)).toBeDisabled();
  });
});
