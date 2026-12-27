import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { newWater, type RecipeBody } from "../lib/recipe/body";
import { enterEditing, openRow, setLook } from "./editing";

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
    name: "Fermentation ale",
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
  return id;
}

async function brewThis(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Brew this" }).click();
  await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Fermentation ale", level: 1 })).toBeFocused();
  return page.url().split("/").pop()!;
}

const status = (page: Page) => page.getByTestId("save-status");

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("adds a step, keeps it across a reload, and freezes it into a batch", async ({ page, context }) => {
    await signIn(page, "fermentation");
    const recipeId = await seedRecipe(page, context);
    const section = page.getByRole("region", { name: "Fermentation" });
    await expect(section.getByText("No fermentation steps yet.")).toBeVisible();

    await section.getByRole("button", { name: "Add step" }).click();
    const name = section.getByLabel("Name");
    await expect(name).toBeFocused();
    await expect(name).toHaveValue("Primary");
    await expect(section.getByLabel("Temperature")).toHaveValue("20");
    await expect(section.getByLabel("Days")).toHaveValue("7");
    await name.fill("Kveik primary");
    await section.getByLabel("Temperature").fill("35");
    await section.getByLabel("Days").fill("4");
    await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });

    await page.reload();
    await enterEditing(page);
    const reloaded = page.getByRole("region", { name: "Fermentation" });
    await expect(reloaded.getByLabel("Name")).toHaveValue("Kveik primary");
    await expect(reloaded.getByLabel("Temperature")).toHaveValue("35");
    await expect(reloaded.getByLabel("Days")).toHaveValue("4");

    const batchId = await brewThis(page);
    await openRow(page, "Fermentation");
    const list = page.getByRole("region", { name: "Fermentation" });
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(list.getByRole("listitem").first()).toContainText("Kveik primary");
    await expect(list.getByRole("listitem").first()).toContainText(/35\s*°C/);
    await expect(list.getByRole("listitem").first()).toContainText(/4\s*days/);
    await expect(list.getByRole("textbox")).toHaveCount(0);

    await page.goto(`/recipes/${recipeId}`);
    await enterEditing(page);
    const again = page.getByRole("region", { name: "Fermentation" });
    await again.getByLabel("Name").fill("Changed later");
    await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });
    await page.goto(`/batches/${batchId}`);
    await openRow(page, "Fermentation");
    await expect(page.getByRole("region", { name: "Fermentation" }).getByRole("listitem")).toContainText("Kveik primary");

    await setLook(context, "1");
    await page.goto(`/batches/${batchId}/brew-day`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /^Kveik primary: 35\s*°C for 4\s*days/ })).toBeVisible();
    await expect(page.getByText("Fermentation", { exact: true })).toHaveCount(0);
  });

  test("a batch from a recipe without steps says there are none", async ({ page, context }) => {
    await signIn(page, "fermentation-none");
    await seedRecipe(page, context);
    await brewThis(page);
    await openRow(page, "Fermentation");
    await expect(page.getByRole("region", { name: "Fermentation" }).getByText("No fermentation steps in this recipe.")).toBeVisible();
  });
});
