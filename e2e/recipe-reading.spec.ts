import { expect, test, type Locator, type Page } from "@playwright/test";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;

const IDS = ["og", "fg", "abv", "ibu", "ebc", "pre-boil", "post-boil", "mash", "sparge"];
const ROWS = ["Water", "Mash", "Fermentation", "All the numbers"];
const RECIPE_URL = /\/recipes\/[0-9a-f]{8}-[0-9a-f-]{27}$/;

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
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/recipes$/);
}

async function copyStarter(page: Page) {
  await page.goto("/starters/citra-pale-ale");
  await page.getByRole("button", { name: "Start from this" }).click();
  await expect(page).toHaveURL(RECIPE_URL);
  await expect(page.getByRole("button", { name: "Brew this" })).not.toHaveAttribute("aria-disabled");
}

const row = (page: Page, title: string) => page.locator("details").filter({ has: page.locator("summary", { hasText: new RegExp(`^${title}`) }) });

const numbers = async (page: Page) => Promise.all(IDS.map((id) => page.getByTestId(`number-${id}`).textContent()));

async function fullyVisible(page: Page, target: Locator) {
  const box = (await target.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
}

test.describe("recipe reading view", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test.beforeEach(async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "ui", value: "2", url: baseURL! }]);
    await page.setViewportSize({ width: 393, height: 659 });
  });

  test("shows name, strength and first malt without scrolling, and every v1 number one tap away", async ({ page }) => {
    await signIn(page, "reading");
    await copyStarter(page);

    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await fullyVisible(page, page.getByRole("heading", { level: 1 }));
    await fullyVisible(page, page.getByText(/^23\sL at \d+\.\d\s%$/));
    await fullyVisible(page, page.getByRole("listitem").filter({ hasText: /^\d.*kg/ }).first());

    for (const title of ROWS) {
      const details = row(page, title);
      const summary = details.locator("summary");
      await expect(details).not.toHaveAttribute("open");
      await summary.click();
      await expect(details).toHaveAttribute("open");
      await summary.press("Enter");
      await expect(details).not.toHaveAttribute("open");
      await summary.press("Space");
      await expect(details).toHaveAttribute("open");
    }

    const reading = await numbers(page);
    expect(reading.every((value) => /\d/.test(value ?? ""))).toBe(true);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    await expect(page.locator("[data-beer]")).toHaveCount(0);
    expect(await numbers(page)).toEqual(reading);
  });

  test("keeps an edit after Done editing and a reload, fits a long name, and brews", async ({ page }) => {
    await signIn(page, "reading-edit");
    await copyStarter(page);
    const name = "W".repeat(100);

    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await page.locator("#recipe-name").fill(name);
    await page.getByRole("button", { name: "Done editing" }).click();
    await expect(page.getByRole("button", { name: "Edit", exact: true })).toBeFocused();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.locator("form, fieldset, input, select, textarea")).toHaveCount(0);
    await expect(page.getByTestId("save-status")).toHaveCount(0, { timeout: 15_000 });

    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.getByRole("button", { name: "Brew this" })).not.toHaveAttribute("aria-disabled");

    await page.setViewportSize({ width: 390, height: 844 });
    for (const title of ROWS) await row(page, title).locator("summary").click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const targets = [
      page.locator("main").getByRole("link", { name: "Recipes" }),
      page.getByRole("button", { name: "Edit", exact: true }),
      ...ROWS.map((title) => row(page, title).locator("summary")),
      page.getByRole("button", { name: "Brew this" }),
    ];
    for (const target of targets) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await page.getByRole("button", { name: "Brew this" }).click();
    await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
  });

  test("brews an edit with one press while its save is still on the way", async ({ page }) => {
    await signIn(page, "reading-brew");
    await copyStarter(page);
    await page.getByRole("button", { name: "Edit", exact: true }).click();
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await page.route("**/rest/v1/rpc/save_document", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      await route.continue();
    });

    await page.locator("#recipe-name").fill("Brewed at once");
    await page.getByRole("button", { name: "Done editing" }).click();
    await page.getByRole("button", { name: "Brew this" }).click();
    await expect(page.getByRole("button", { name: "Starting…" })).toHaveAttribute("aria-disabled", "true");

    await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/, { timeout: 15_000 });
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Brewed at once");
  });
});
