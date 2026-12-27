import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { newWater, type RecipeBody } from "../lib/recipe/body";
import { enterEditing, openBatchRows } from "./editing";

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
  await enterEditing(page);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await expect(page.locator("#recipe-name")).toHaveValue(body.name);
  return { api, recipeId: id };
}

async function brewThis(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Brew this" }).click();
  await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Batch log ale", level: 1 })).toBeFocused();
  await openBatchRows(page);
  return page.url().split("/").pop()!;
}


const region = (page: Page, name: string) => page.getByRole("region", { name });
const status = (page: Page) => page.locator("#batch-status-label");
const serverBatch = async (api: Awaited<ReturnType<typeof serverClient>>, id: string) =>
  (await api.from("batch").select("status, body").eq("id", id).single()).data;

test("redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/batches/finished");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("finishes a batch, lists it as finished, archives it and restores it", async ({ page, context }) => {
    await signIn(page, "batch-finish");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    const heading = page.getByRole("heading", { name: "Batch log ale", level: 1 });

    await expect(status(page)).toHaveText("Planned");
    await page.locator("#batch-status").selectOption("brewing");
    await expect(status(page)).toHaveText("Brewing");
    await expect.poll(async () => (await serverBatch(api, batchId))?.status).toBe("brewing");

    await page.getByRole("button", { name: "Mark as finished" }).click();
    await expect(heading).toBeFocused();
    await expect(status(page)).toHaveText("Finished");
    await expect(page.getByRole("button", { name: "Mark as finished" })).toHaveCount(0);
    await expect.poll(async () => (await serverBatch(api, batchId))?.status).toBe("done");
    expect((await serverBatch(api, batchId))?.body).toMatchObject({ status: "done", finishedFrom: "brewing" });

    await page.goto("/");
    await expect(region(page, "Batches").getByRole("heading", { name: "Batch log ale" })).toHaveCount(0);
    await region(page, "Batches").getByRole("link", { name: "Finished batches" }).click();
    await expect(page).toHaveURL(/\/batches\/finished$/);
    const row = page.getByRole("listitem").filter({ hasText: "Batch log ale" });
    await expect(row).toContainText("Finished");
    await row.getByRole("link", { name: "Batch log" }).click();
    await openBatchRows(page);
    await expect(page).toHaveURL(new RegExp(`/batches/${batchId}$`));
    await expect(heading).toBeVisible();

    await page.getByRole("button", { name: "Archive" }).click();
    await expect(heading).toBeFocused();
    await expect(page.getByText("This batch is archived.")).toBeVisible();
    await expect(status(page)).toHaveText("Finished");
    await expect.poll(async () => (await serverBatch(api, batchId))?.body.archived).toBe(true);
    await page.goto("/batches/finished");
    await expect(page.getByText("No finished batches yet.")).toBeVisible();
    await page.goto(`/batches/${batchId}`);
    await openBatchRows(page);
    await expect(heading).toBeVisible();
    await expect(status(page)).toHaveText("Finished");

    await page.getByRole("button", { name: "Restore" }).click();
    await expect(heading).toBeFocused();
    await expect(page.getByText("This batch is archived.")).toHaveCount(0);
    await expect.poll(async () => (await serverBatch(api, batchId))?.body.archived).toBeUndefined();
    await page.goto("/batches/finished");
    await expect(page.getByRole("listitem").filter({ hasText: "Batch log ale" })).toBeVisible();

    await page.goto(`/batches/${batchId}`);
    await openBatchRows(page);
    await page.getByRole("button", { name: "Reopen" }).click();
    await expect(heading).toBeFocused();
    await expect(status(page)).toHaveText("Brewing");
    await expect.poll(async () => (await serverBatch(api, batchId))?.status).toBe("brewing");
    await page.goto("/");
    await expect(region(page, "Batches").getByRole("heading", { name: "Batch log ale" })).toBeVisible();
  });

  test("fits a 390 px screen with status controls and the finished list", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await signIn(page, "batch-finish-narrow");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await page.getByRole("button", { name: "Mark as finished" }).click();
    await expect(status(page)).toHaveText("Finished");
    await expect.poll(async () => (await serverBatch(api, batchId))?.status).toBe("done");
    for (const path of [`/batches/${batchId}`, "/batches/finished"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      if (path !== "/batches/finished") await openBatchRows(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await page.goto(`/batches/${batchId}`);
    await openBatchRows(page);
    for (const button of await page.getByRole("button", { name: /^(Reopen|Archive)$/ }).all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });
});
