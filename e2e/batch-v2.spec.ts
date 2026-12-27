import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { buildShoppingList, shoppingListText } from "../lib/batch/shopping-list";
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
  const hop = (id: string, massG: number, use: "boil" | "dryHop") => ({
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
    name: "New look ale",
    styleId: null,
    equipmentProfileId: equipmentId,
    batchSizeL: 23,
    boilTimeMin: 60,
    fermentables: [{ id: "f0", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true }],
    hops: [hop("h0", 20, "boil"), hop("h1", 10, "dryHop")],
    yeasts: [{ id: "y0", name: "Dry yeast", attenuation: 0.75 }],
    water: newWater(),
  };
}

async function brewBatch(page: Page, context: BrowserContext, baseURL: string) {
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
  await page.getByRole("button", { name: "Brew this" }).click();
  await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
  const batchId = page.url().split("/").pop()!;
  await expect.poll(async () => (await api.from("batch").select("id").eq("id", batchId)).data?.length).toBe(1);
  await context.addCookies([{ name: "ui", value: "2", url: baseURL }]);
  await page.goto(`/batches/${batchId}`);
  await expect(page.getByRole("heading", { name: "New look ale", level: 1 })).toBeFocused();
  return { api, batchId, body };
}

const row = (page: Page, title: string) => page.locator("details", { has: page.locator(`summary:text-is("${title}")`) });
const open = (page: Page, title: string) => row(page, title).locator("summary").click();
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function inViewport(page: Page, locator: Locator) {
  const box = (await locator.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
}

test.describe("signed in, new look", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");
  test.use({ viewport: { width: 393, height: 852 } });

  test("shows the batch at rest and reaches every action through its rows", async ({ page, context, baseURL }) => {
    await signIn(page, "batch-v2");
    const { api, batchId } = await brewBatch(page, context, baseURL!);
    const heading = page.getByRole("heading", { name: "New look ale", level: 1 });
    const status = page.locator("#batch-status-label");
    const finish = page.getByRole("button", { name: "Mark as finished" });

    await expect(status).toHaveText("Planned");
    for (const item of [heading, status, page.locator("#brew-date"), page.locator("dl"), finish]) await inViewport(page, item);
    const brewDay = page.getByRole("link", { name: "Brew day checklist" });
    const shoppingList = page.getByRole("link", { name: "Shopping list" });
    await expect(brewDay).toHaveAttribute("href", /\/brew-day$/);
    await expect(shoppingList).toHaveAttribute("href", /\/shopping-list$/);
    for (const link of [brewDay, shoppingList]) {
      await inViewport(page, link);
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    for (const width of [360, 393]) {
      await page.setViewportSize({ width, height: 852 });
      expect(await fits(page), `at rest at ${width}`).toBe(true);
      for (const title of ["Links", "Status", "Numbers", "Fermentation", "Readings", "Notes"]) {
        const summary = row(page, title).locator("summary");
        expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await summary.click();
        expect(await fits(page), `${title} at ${width}`).toBe(true);
        await summary.click();
      }
    }

    await open(page, "Links");
    await expect(page.getByRole("link", { name: "Open the recipe" })).toHaveAttribute("href", /\/recipes\//);
    await open(page, "Notes");
    await page.locator("#batch-notes").fill("Rainy day");
    await open(page, "Readings");
    await page.locator("#reading-gravity").fill("1.049");
    await page.getByRole("button", { name: "Add reading" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: "1.049" })).toBeVisible();
    await expect(page.locator("dl")).toContainText("1.049");

    await finish.click();
    await expect(status).toHaveText("Finished");
    await expect(heading).toBeFocused();
    await expect(finish).toHaveCount(0);
    await expect.poll(async () => (await api.from("batch").select("status").eq("id", batchId).single()).data?.status).toBe("done");

    await open(page, "Tap");
    await page.getByRole("button", { name: "Put on tap" }).click();
    await expect(page.getByText("Put on tap 1.")).toBeVisible();
    await page.getByRole("button", { name: "Take off tap 1" }).click();
    await expect(row(page, "Tap").locator("summary")).toBeFocused();

    await open(page, "Status");
    await page.getByRole("button", { name: "Archive" }).click();
    await expect(page.getByText("This batch is archived.")).toBeVisible();
    await page.getByRole("button", { name: "Restore" }).click();
    await expect(page.getByText("This batch is archived.")).toHaveCount(0);
    await page.getByRole("button", { name: "Reopen" }).click();
    await expect(status).toHaveText("Planned");
    await expect
      .poll(async () => (await api.from("batch").select("status, body").eq("id", batchId).single()).data)
      .toMatchObject({ status: "planned", body: { notes: "Rainy day" } });
  });

  test("opens Readings from the hash and keeps focus visible after a rejected reading is dismissed", async ({ page, context, baseURL }) => {
    await signIn(page, "batch-v2-readings");
    const { batchId } = await brewBatch(page, context, baseURL!);
    const summary = row(page, "Readings").locator("summary");
    await expect(row(page, "Readings")).not.toHaveAttribute("open");

    await page.goto("/");
    await page.goto(`/batches/${batchId}#readings-title`);
    await expect(row(page, "Readings")).toHaveAttribute("open");
    await expect(summary).toBeFocused();

    await summary.click();
    await page.route("**/rest/v1/reading*", (route) =>
      route.request().method() === "POST" ? route.fulfill({ status: 400, json: { code: "23514", message: "check" } }) : route.continue(),
    );
    await open(page, "Readings");
    await page.locator("#reading-gravity").fill("1.050");
    await page.getByRole("button", { name: "Add reading" }).click();
    await expect(page.getByTestId("save-status")).toContainText("A reading wasn't saved to the server.");
    const dismiss = page.getByRole("button", { name: /Dismiss rejected OG reading/ });
    await expect(dismiss).toBeVisible();
    await dismiss.click();
    await expect(dismiss).toHaveCount(0);
    await expect(summary).toBeFocused();
    await expect(summary).toBeInViewport();
  });

  test("disables the controls but opens the rows in a second tab", async ({ page, context, baseURL }) => {
    await signIn(page, "batch-v2-lock");
    const { batchId } = await brewBatch(page, context, baseURL!);
    const second = await context.newPage();
    await second.setViewportSize({ width: 393, height: 852 });
    await second.goto(`/batches/${batchId}`);
    await expect(second.getByRole("button", { name: "Open in another tab: edit here instead" })).toBeVisible();
    await expect(second.getByRole("button", { name: "Mark as finished" })).toBeDisabled();
    await open(second, "Status");
    await expect(second.locator("#batch-status")).toBeVisible();
    await expect(second.locator("#batch-status")).toBeDisabled();
  });

  test("lists the shopping amounts, copies them and prints closed rows", async ({ page, context, baseURL, browserName }) => {
    test.skip(browserName !== "chromium", "clipboard permissions are Chromium-only");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await signIn(page, "shopping-v2");
    const { batchId, body } = await brewBatch(page, context, baseURL!);
    const list = buildShoppingList(body);
    await page.goto(`/batches/${batchId}/shopping-list`);

    const first = list[0].rows[0];
    const copy = page.getByRole("button", { name: "Copy" });
    const print = page.getByRole("button", { name: "Print" });
    for (const item of [page.getByText(first.name, { exact: true }), page.getByText(first.amount, { exact: true }), copy, print]) {
      await inViewport(page, item);
    }
    for (const button of [copy, print]) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await fits(page)).toBe(true);
    await page.setViewportSize({ width: 360, height: 852 });
    expect(await fits(page)).toBe(true);

    const addition = page.getByText("Dry hop", { exact: true });
    await expect(addition).toBeHidden();
    await page.locator("summary", { hasText: "Cascade" }).click();
    await expect(addition).toBeVisible();
    expect(await fits(page)).toBe(true);
    await page.locator("summary", { hasText: "Cascade" }).click();
    await expect(addition).toBeHidden();

    await copy.click();
    await expect(page.getByTestId("copy-status")).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shoppingListText(list));

    await page.emulateMedia({ media: "print" });
    await expect(addition).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
    await expect(copy).toBeHidden();
  });
});
