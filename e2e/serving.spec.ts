import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { newWater, type RecipeBody, type Taste } from "../lib/recipe/body";
import { enterEditing, isNewLook, openRow } from "./editing";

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

const NAMES = ["Harbour Pale", "Night Shift Stout"];

function recipeBody(equipmentId: string, name: string, styleId: string, taste: Taste): RecipeBody {
  return {
    name,
    styleId,
    equipmentProfileId: equipmentId,
    batchSizeL: 23,
    boilTimeMin: 60,
    fermentables: [{ id: "f0", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true }],
    hops: [{ id: "h0", name: "Pellet hop", form: "pellet", massG: 30, alphaAcidPercent: 6, use: "boil", timeMin: 60, temperatureC: null }],
    yeasts: [{ id: "y0", name: "Dry yeast", attenuation: 0.75 }],
    water: newWater(),
    taste,
  };
}

type Api = Awaited<ReturnType<typeof serverClient>>;

async function seedStyle(api: Api, name: string): Promise<string> {
  const id = crypto.randomUUID();
  const inserted = await api.from("style").insert({
    id,
    name,
    schema_version: 1,
    body: { ogMin: 1.03, ogMax: 1.1, fgMin: 1.005, fgMax: 1.025, ibuMin: 0, ibuMax: 150, srmMin: 0, srmMax: 100, abvMin: 0, abvMax: 20 },
  });
  expect(inserted.error).toBeNull();
  return id;
}

async function finishAndTap(page: Page, api: Api, name: string, styleId: string, taste: Taste, slot: 1 | 2): Promise<string> {
  const equipment = await api.from("equipment_profile").select("id").single();
  const body = recipeBody(equipment.data!.id as string, name, styleId, taste);
  const recipeId = crypto.randomUUID();
  const created = await api
    .from("recipe")
    .insert({ id: recipeId, name, schema_version: 1, equipment_profile_id: body.equipmentProfileId, style_id: styleId, body });
  expect(created.error).toBeNull();
  await page.goto(`/recipes/${recipeId}`);
  await enterEditing(page);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await expect(page.locator("#recipe-name")).toHaveValue(name);
  await page.getByRole("button", { name: "Brew this" }).click();
  await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
  const batchId = page.url().split("/").pop()!;
  await expect(page.getByRole("button", { name: "Put on tap" })).toHaveCount(0);
  await page.getByRole("button", { name: "Mark as finished" }).click();
  await expect.poll(async () => (await api.from("batch").select("status").eq("id", batchId).single()).data?.status).toBe("done");
  await openRow(page, "Tap");
  await page.locator("#tap-choice").selectOption(String(slot));
  await page.getByRole("button", { name: "Put on tap" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Put on tap ${slot}.` })).toBeVisible();
  await expect(page.getByRole("button", { name: `Take off tap ${slot}` })).toBeVisible();
  return batchId;
}

const noScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth);

test("redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/serving");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("shows two beers on tap without scrolling, then one, then none", async ({ page, context }) => {
    await signIn(page, "serving");
    await page.goto("/equipment");
    await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
    const api = await serverClient(context);
    const style = await seedStyle(api, "Test pale ale");
    const first = await finishAndTap(page, api, NAMES[0], style, { bitterness: 4, roast: 1 }, 1);
    await finishAndTap(page, api, NAMES[1], style, { body: 5 }, 2);

    for (const [width, height] of [
      [1024, 768],
      [1180, 820],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto("/serving");
      await expect(page.getByRole("heading", { name: NAMES[0], level: 2 })).toBeVisible();
      await expect(page.getByRole("heading", { name: NAMES[1], level: 2 })).toBeVisible();
      expect(await noScroll(page)).toBe(true);
    }

    const beers = page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 2 }) });
    await expect(beers).toHaveCount(2);
    const harbour = beers.filter({ hasText: NAMES[0] });
    await expect(harbour).toContainText("Test pale ale");
    for (const label of ["ABV", "IBU", "EBC", "OG", "FG"]) await expect(harbour.getByText(label, { exact: true })).toBeVisible();
    // v2 paints the whole block in the beer's colour instead of showing a swatch.
    if (isNewLook()) await expect(harbour).toHaveAttribute("data-beer", /./);
    else await expect(harbour.locator('[aria-hidden="true"][style*="background"]')).toBeVisible();
    await expect(harbour.getByRole("img", { name: "4 of 5" })).toBeVisible();
    await expect(harbour.getByText("Not set")).toHaveCount(3);
    const size = (locator: ReturnType<Page["locator"]>) => locator.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(await size(harbour.getByRole("heading", { level: 2 }))).toBeGreaterThanOrEqual(48);
    expect(await size(harbour.getByText("Test pale ale"))).toBeGreaterThanOrEqual(24);
    expect(await size(harbour.getByText("ABV", { exact: true }))).toBeGreaterThanOrEqual(24);

    await page.getByRole("button", { name: "Display" }).click();
    await expect(page.locator("main").getByRole("button")).toHaveCount(1);
    await expect(page.locator("main").getByRole("link")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    expect(await noScroll(page)).toBe(true);
    await page.getByRole("button", { name: "Exit display mode" }).click();
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();

    await page.goto(`/batches/${first}`);
    await openRow(page, "Tap");
    await page.getByRole("button", { name: "Take off tap 1" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Taken off tap 1." })).toBeVisible();
    await expect(isNewLook() ? page.locator("summary#tap-title") : page.getByRole("heading", { name: "Tap", level: 2 })).toBeFocused();
    await page.goto("/serving");
    await expect(page.getByRole("heading", { name: NAMES[0], level: 2 })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: NAMES[1], level: 2 })).toBeVisible();
    await expect(page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 2 }) })).toHaveCount(1);
    expect(await noScroll(page)).toBe(true);
  });

  test("new look: two beers fit both iPad sizes and stay inside their blocks on phones", async ({ page, context, baseURL }) => {
    const names = ["Grapefruitdoubledryhoppedimperialharbourpale", NAMES[1]];
    await signIn(page, "serving-v2");
    await page.goto("/equipment");
    await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
    const api = await serverClient(context);
    const style = await seedStyle(api, "Test pale ale");
    await finishAndTap(page, api, names[0], style, { bitterness: 4, roast: 1 }, 1);
    await finishAndTap(page, api, names[1], style, { body: 5 }, 2);
    await context.addCookies([{ name: "ui", value: "2", url: baseURL! }]);

    const display = page.getByRole("button", { name: "Display", exact: true });
    const exit = page.getByRole("button", { name: "Exit display mode" });
    const nav = page.getByRole("navigation", { name: "Main" });
    const beers = page.locator("main li[data-beer]");

    for (const [width, height] of [
      [1024, 768],
      [1180, 820],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto("/serving");
      await expect(beers).toHaveCount(2);
      expect(await noScroll(page)).toBe(true);
      await display.click();
      await expect(exit).toBeFocused();
      await expect(nav).toBeHidden();
      expect(await noScroll(page)).toBe(true);
      await exit.click();
      await expect(nav).toBeVisible();
    }

    for (const width of [393, 360]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/serving");
      await expect(beers).toHaveCount(2);
      const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      const outside = () =>
        beers.evaluateAll((blocks) =>
          blocks.flatMap((block) => {
            const box = block.getBoundingClientRect();
            return [...block.querySelectorAll("dt, dd")]
              .filter((figure) => {
                const range = document.createRange();
                range.selectNodeContents(figure);
                const text = range.getBoundingClientRect();
                return text.left < box.left || text.right > box.right || text.top < box.top || text.bottom > box.bottom;
              })
              .map((figure) => figure.textContent);
          }),
        );
      expect(await fits()).toBe(true);
      expect(await outside()).toEqual([]);
      expect((await display.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await display.click();
      expect(await fits()).toBe(true);
      expect(await outside()).toEqual([]);
      expect((await exit.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await exit.click();
      await expect(display).toBeVisible();
    }
  });

  test("new look: the empty state fits 360 px", async ({ page, context, baseURL }) => {
    await signIn(page, "serving-v2-empty");
    await context.addCookies([{ name: "ui", value: "2", url: baseURL! }]);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/serving");
    await expect(page.getByText("Nothing is on tap.")).toBeVisible();
    const link = page.getByRole("link", { name: "Finished batches" });
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("shows the empty state with nothing on tap", async ({ page }) => {
    await signIn(page, "serving-empty");
    await page.goto("/serving");
    await expect(page.getByText("Nothing is on tap.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Finished batches" })).toBeVisible();
  });
});
