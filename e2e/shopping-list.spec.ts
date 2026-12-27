import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { buildShoppingList, shoppingListText } from "../lib/batch/shopping-list";
import { NBSP } from "../lib/recipe/fields";
import { newWater, type RecipeBody } from "../lib/recipe/body";
import { enterEditing, isNewLook } from "./editing";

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
  const water = newWater();
  water.mashSalts.gypsum = 1.234;
  water.spargeSalts.gypsum = 0.5;
  water.mashSalts.epsomSalt = 2;
  const hop = (id: string, massG: number, use: "boil" | "dryHop" | "hopStand") => ({
    id,
    name: "Cascade",
    form: "pellet" as const,
    massG,
    alphaAcidPercent: 6,
    use,
    timeMin: 10,
    temperatureC: null,
  });
  return {
    name: "Shopping ale",
    styleId: null,
    equipmentProfileId: equipmentId,
    batchSizeL: 23,
    boilTimeMin: 60,
    fermentables: [
      { id: "f0", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true },
      { id: "f1", name: "Crystal", massKg: 0.35, potentialPpg: 34, colourLovibond: 60, use: "mash", fermentable: true },
    ],
    hops: [hop("h0", 10, "boil"), hop("h1", 10, "dryHop"), hop("h2", 10.4, "hopStand")],
    yeasts: [{ id: "y0", name: "Dry yeast", attenuation: 0.75 }],
    water,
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
  await enterEditing(page);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await expect(page.locator("#recipe-name")).toHaveValue(body.name);
  return { api, recipeId: id };
}

async function brewThis(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Brew this" }).click();
  await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Shopping ale", level: 1 })).toBeFocused();
  return page.url().split("/").pop()!;
}


const clearNav = (page: Page) => page.getByRole("navigation", { name: "Main" });

test("redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/batches/f0000000-0000-0000-0000-000000000001/shopping-list");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("lists merged amounts, copies them, prints without chrome and fits 390 px", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "clipboard permissions are Chromium-only");
    test.skip(isNewLook(), "v1 list markup; batch-v2 checks the v2 list, copy and print, and shopping-list-v2.test.tsx its rows");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, "shopping");
    const { api } = await seedRecipe(page, context);
    const equipment = await api.from("equipment_profile").select("id").single();
    const list = buildShoppingList(recipeBody(equipment.data!.id as string));
    const batchId = await brewThis(page);

    await expect(page.getByRole("link", { name: "Shopping list" })).toHaveAttribute("href", `/batches/${batchId}/shopping-list`);
    await page.goto(`/batches/${batchId}/brew-day`);
    await expect(page.getByRole("link", { name: "Shopping list" })).toHaveAttribute("href", `/batches/${batchId}/shopping-list`);
    await page.getByRole("link", { name: "Shopping list" }).click();
    await expect(page).toHaveURL(new RegExp(`/batches/${batchId}/shopping-list$`));
    await expect(page.getByRole("heading", { name: "Shopping list: Shopping ale", level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to the batch" })).toHaveAttribute("href", `/batches/${batchId}`);

    await expect(page.getByRole("heading", { level: 2 })).toHaveText(list.map((group) => group.title));
    const rendered = await page
      .locator("[data-testid='shopping-list'] li")
      .evaluateAll((items) => items.map((item) => [...item.querySelectorAll(":scope > span")].map((span) => span.textContent)));
    expect(rendered).toEqual(
      list.flatMap((group) =>
        group.rows.flatMap((row) => [[row.name, row.amount], ...(row.additions ?? []).map((addition) => [addition.label, addition.amount])]),
      ),
    );
    const cascade = list.find((group) => group.title === "Hops")!.rows;
    expect(cascade).toHaveLength(1);
    expect(cascade[0].additions!.map((addition) => addition.label)).toEqual([`Boil${NBSP}10${NBSP}min`, "Dry hop", `Whirlpool${NBSP}10${NBSP}min`]);
    const hopItem = page.getByTestId("shopping-list").getByRole("listitem").filter({ hasText: "Cascade" }).first();
    await expect(hopItem).toContainText(/Boil\s10\smin/);
    await expect(hopItem).toContainText("Dry hop");
    await expect(page.getByRole("heading", { name: "Misc", level: 2 })).toBeVisible();
    await expect(page.getByTestId("shopping-list").getByRole("listitem").filter({ hasText: "Irish moss" })).toContainText(/1\s*g/);

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const copy = page.getByRole("button", { name: "Copy" });
    const print = page.getByRole("button", { name: "Print" });
    for (const button of [copy, print]) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await copy.click();
    await expect(page.getByTestId("copy-status")).toHaveText("Copied");
    await expect(page.getByTestId("copy-status")).toHaveAttribute("aria-live", "polite");
    await expect(copy).toBeFocused();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shoppingListText(list));

    await page.emulateMedia({ media: "print" });
    await expect(page.getByTestId("shopping-list")).toBeVisible();
    await expect(clearNav(page)).toBeHidden();
    await expect(copy).toBeHidden();
    await expect(print).toBeHidden();
  });
});
