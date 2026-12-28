import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { newWater, type RecipeBody } from "../lib/recipe/body";
import { enterEditing } from "./editing";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;

const NAME = "Imperial_Oatmeal_Stout_Barrel_Aged_Vanilla_Coffee_Cocoa_2026";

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

async function finishedBatch(page: Page, context: BrowserContext, baseURL: string) {
  const api = await serverClient(context);
  await page.goto("/equipment");
  await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
  const equipment = await api.from("equipment_profile").select("id").single();
  const body: RecipeBody = {
    name: NAME,
    styleId: null,
    equipmentProfileId: equipment.data!.id as string,
    batchSizeL: 23,
    boilTimeMin: 60,
    fermentables: [{ id: "f0", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true }],
    hops: [{ id: "h0", name: "Cascade", form: "pellet", massG: 30, alphaAcidPercent: 6, use: "boil", timeMin: 60, temperatureC: null }],
    yeasts: [{ id: "y0", name: "Dry yeast", attenuation: 0.75 }],
    water: newWater(),
  };
  const id = crypto.randomUUID();
  const created = await api
    .from("recipe")
    .insert({ id, name: body.name, schema_version: 1, equipment_profile_id: body.equipmentProfileId, body });
  expect(created.error).toBeNull();
  await page.goto(`/recipes/${id}`);
  await enterEditing(page);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await page.getByRole("button", { name: "Brew this" }).click();
  await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
  const batchId = page.url().split("/").pop()!;
  await page.getByRole("button", { name: "Mark as finished" }).click();
  await expect.poll(async () => (await api.from("batch").select("status").eq("id", batchId).single()).data?.status).toBe("done");
  await context.addCookies([{ name: "ui", value: "2", url: baseURL }]);
  await page.goto("/batches/finished");
  await expect(page.getByRole("heading", { name: "Finished batches", level: 1 })).toBeVisible();
  return batchId;
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe("signed in, finished batches in the new look", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");
  test.use({ viewport: { width: 393, height: 852 } });

  test("finished batches in the new look at 393 and 360 px", async ({ page, context, baseURL }) => {
    await signIn(page, "finished-v2");
    await finishedBatch(page, context, baseURL!);
    const item = page.getByRole("listitem").filter({ hasText: NAME });
    const name = item.getByRole("heading", { name: NAME });
    for (const width of [393, 360]) {
      await page.setViewportSize({ width, height: 852 });
      expect(await fits(page), `fits at ${width}`).toBe(true);
      expect((await name.boundingBox())!.height, `name wraps at ${width}`).toBeGreaterThan(44);
      const links = page.getByRole("main").getByRole("link");
      await expect(links).toHaveText(["Batch log", "Archived batches", "Back to the dashboard"]);
      for (const link of await links.all()) {
        const box = (await link.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
      }
    }
  });

  test("links open at 360 px in the new look", async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 360, height: 852 });
    await signIn(page, "finished-v2-links");
    const batchId = await finishedBatch(page, context, baseURL!);
    await page.getByRole("link", { name: "Batch log" }).click();
    await expect(page).toHaveURL(new RegExp(`/batches/${batchId}$`));
    await page.goto("/batches/finished");
    await page.getByRole("link", { name: "Archived batches" }).click();
    await expect(page).toHaveURL(/\/batches\/archived$/);
  });
});
