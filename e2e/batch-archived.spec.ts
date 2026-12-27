import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { newWater, type RecipeBody } from "../lib/recipe/body";
import { enterEditing, openRow } from "./editing";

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
  return page.url().split("/").pop()!;
}


const serverBatch = async (api: Awaited<ReturnType<typeof serverClient>>, id: string) =>
  (await api.from("batch").select("status, body").eq("id", id).single()).data;

async function archive(page: Page, batchId: string, api: Awaited<ReturnType<typeof serverClient>>) {
  await openRow(page, "Status");
  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("This batch is archived.")).toBeVisible();
  await expect.poll(async () => (await serverBatch(api, batchId))?.body.archived).toBe(true);
}

test("redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/batches/archived");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("lists an archived finished batch and restores it to the finished list", async ({ page, context }) => {
    await signIn(page, "batch-archived");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await page.getByRole("button", { name: "Mark as finished" }).click();
    await expect.poll(async () => (await serverBatch(api, batchId))?.status).toBe("done");
    await archive(page, batchId, api);

    await page.goto("/batches/finished");
    await expect(page.getByText("No finished batches yet.")).toBeVisible();
    await page.getByRole("link", { name: "Archived batches" }).click();
    await expect(page).toHaveURL(/\/batches\/archived$/);
    const row = page.getByRole("listitem").filter({ hasText: "Batch log ale" });
    await expect(row.getByRole("link", { name: "Batch log" })).toHaveAttribute("href", `/batches/${batchId}`);

    await row.getByRole("button", { name: "Restore" }).click();
    await expect(page.getByRole("heading", { name: "Archived batches", level: 1 })).toBeFocused();
    await expect(page.getByText("No archived batches.")).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("Restored to your lists.");
    await expect.poll(async () => (await serverBatch(api, batchId))?.body.archived).toBeUndefined();
    expect((await serverBatch(api, batchId))?.body).toMatchObject({ status: "done" });

    await page.goto("/batches/finished");
    await expect(page.getByRole("listitem").filter({ hasText: "Batch log ale" })).toBeVisible();
  });

  test("restores a batch that was not finished to the dashboard", async ({ page, context }) => {
    await signIn(page, "batch-archived-open");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await archive(page, batchId, api);
    await page.goto("/batches/archived");
    const row = page.getByRole("listitem").filter({ hasText: "Batch log ale" });
    await expect(row).toContainText("Planned");
    await row.getByRole("button", { name: "Restore" }).click();
    await expect(page.getByText("No archived batches.")).toBeVisible();
    await expect.poll(async () => (await serverBatch(api, batchId))?.body.archived).toBeUndefined();
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Batches" }).getByRole("heading", { name: "Batch log ale" })).toBeVisible();
  });

  test("does not show another user's archived batches", async ({ page, context, browser }) => {
    await signIn(page, "batch-archived-owner");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await archive(page, batchId, api);
    const otherContext = await browser.newContext();
    const other = await otherContext.newPage();
    await signIn(other, "batch-archived-other");
    await other.goto("/batches/archived");
    await expect(other.getByText("No archived batches.")).toBeVisible();
    await otherContext.close();
  });

  test("fits a 390 px screen with a Restore button at least 44 px tall", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await signIn(page, "batch-archived-narrow");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await archive(page, batchId, api);
    await page.goto("/batches/archived");
    const restore = page.getByRole("button", { name: "Restore" });
    await expect(restore).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect((await restore.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});
