import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { PRESET } from "../lib/equipment/preset";
import { enterEditing, isNewLook } from "./editing";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;

const newAddress = (tag: string) => `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

async function readCode(address: string, sent: number): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const list = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`);
    const { messages } = (await list.json()) as { messages: { ID: string }[] };
    if (messages.length >= sent) {
      const message = await fetch(`${mailpit}/api/v1/message/${messages[0].ID}`);
      const { Text } = (await message.json()) as { Text: string };
      const match = Text.match(/\b(\d{6})\b/);
      if (match) return match[1];
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No sign-in code arrived for ${address}`);
}

const onAccount = (current: URL) => current.pathname === "/account";
const draftDatabases = (page: Page) =>
  page.evaluate(async () => (await indexedDB.databases()).map(({ name }) => name).filter((name) => name?.startsWith("krausenbrew-drafts-")));
const horizontalOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function enterCode(page: Page, address: string, sent = 1) {
  await page.getByLabel("Email").fill(address);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("6-digit code").fill(await readCode(address, sent));
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function signIn(page: Page, address: string, sent = 1) {
  await page.goto("/sign-in?next=/account");
  await enterCode(page, address, sent);
  await expect(page).toHaveURL(onAccount);
}

async function setLook(page: Page, ui: "1" | "2") {
  await page.context().addCookies([{ name: "ui", value: ui, url: test.info().project.use.baseURL! }]);
}

const openDetails = (page: Page) => page.locator("main summary").filter({ hasText: "Details" }).click();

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

async function seed(context: BrowserContext, name: string) {
  const api = await serverClient(context);
  const add = async (table: string, row: Record<string, unknown>) => {
    const id = crypto.randomUUID();
    expect((await api.from(table).insert({ id, ...row })).error).toBeNull();
    return id;
  };
  const water = { calciumPpm: 50, magnesiumPpm: 10, sodiumPpm: 15, chloridePpm: 30, sulfatePpm: 40, bicarbonatePpm: 122 };
  const style = { ogMin: 1.03, ogMax: 1.1, fgMin: 1.005, fgMax: 1.025, ibuMin: 0, ibuMax: 150, srmMin: 0, srmMax: 100, abvMin: 0, abvMax: 20 };
  await add("equipment_profile", { name, body: PRESET });
  await add("style", { name, body: style });
  await add("water_profile", { name, body: water });
  await add("custom_ingredient", { name, kind: "hop", body: { alphaAcidPercent: 5 } });
  await add("recipe", { name, body: {} });
  const batch = await add("batch", { engine_version: "e2e", body: { recipe_snapshot: {}, calc_snapshot: {}, notes: name } });
  await add("reading", { batch_id: batch, measured_at: new Date().toISOString(), gravity_sg: 1.05, note: name });
  await add("recipe_generation", { prompt: `${name} prompt`, reference_inputs: [] });
}

test.describe("account", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  for (const ui of ["1", "2"] as const) {
    test.describe(`with ui=${ui}`, () => {
      test.skip(() => isNewLook(), "runs with ui=1 and ui=2 itself; chromium runs both");
      test("returns to /account after an email-code sign-in and signs out", async ({ page }) => {
        await setLook(page, ui);
        const address = newAddress("account");
        await page.goto("/account");
        await expect(page).toHaveURL(/\/sign-in\?next=\/account$/);
        await enterCode(page, address);
        await expect(page).toHaveURL(onAccount);
        await expect(page.getByRole("heading", { name: "Account", level: 1 })).toBeVisible();
        await expect(page.getByText(address)).toBeVisible();
        if (ui === "2") await openDetails(page);
        await expect(page.getByText("Email code", { exact: true })).toBeVisible();

        await page.getByRole("button", { name: "Sign out", exact: true }).click();
        await expect(page).toHaveURL(/\/sign-in$/);
        await page.goto("/account");
        await expect(page).toHaveURL(/\/sign-in\?next=\/account$/);
      });

      test("downloads the user's own data and nobody else's", async ({ page, context, browser }) => {
        await setLook(page, ui);
        const other = await browser.newContext();
        const otherPage = await other.newPage();
        await signIn(otherPage, newAddress("account-other"));
        await seed(other, "Other brewer's");
        await other.close();

        await signIn(page, newAddress("account-own"));
        await seed(context, "My own");

        const download = page.waitForEvent("download");
        await page.getByRole("button", { name: "Download my data" }).click();
        const file = await download;
        expect(file.suggestedFilename()).toMatch(/^krausenbrew-data-\d{4}-\d{2}-\d{2}\.json$/);
        const text = await readFile(await file.path(), "utf8");
        const data = JSON.parse(text) as Record<string, unknown>;
        for (const key of ["recipes", "batches", "readings", "equipment", "water_profiles", "ingredients", "styles", "recipe_generations"]) {
          expect(data[key], key).toHaveLength(1);
        }
        expect(text).toContain("My own");
        expect(data.recipe_generations).toEqual([expect.objectContaining({ prompt: "My own prompt" })]);
        expect(text).not.toContain("Other brewer's");
      });

      test("Sign out everywhere also signs out a second browser", async ({ page, browser }) => {
        await setLook(page, ui);
        const address = newAddress("account-everywhere");
        await signIn(page, address);

        const second = await browser.newContext();
        const secondPage = await second.newPage();
        // Supabase sends one code per address per second.
        await secondPage.waitForTimeout(1500);
        await signIn(secondPage, address, 2);

        if (ui === "2") await openDetails(page);
        await page.getByRole("button", { name: "Sign out everywhere" }).click();
        await expect(page).toHaveURL(/\/sign-in$/);
        await secondPage.reload();
        await expect(secondPage).toHaveURL(/\/sign-in\?next=\/account$/);
        await second.close();
      });
    });
  }

  test("fits 390 px with 44 px targets", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, newAddress("account-with-a-rather-long-address-that-has-to-wrap"));
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);

    await page.waitForLoadState("networkidle");
    await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Menu" }).click();
    const controls = [
      ...(await page.getByRole("navigation", { name: "Main" }).getByRole("link").all()),
      ...(await page.locator("main").locator("a, button").all()),
    ];
    expect(controls).toHaveLength(15);
    for (const control of controls) expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await page.getByLabel("Display name (optional)").boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Delete account" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete your account?" });
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    const fields = await dialog.locator("input, button").all();
    expect(fields).toHaveLength(3);
    for (const field of fields) expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete account" })).toBeFocused();
  });

  test("greets the user by the saved display name and wraps a long one at 390 px", async ({ page }) => {
    test.skip(isNewLook(), "the v2 dashboard has no greeting (docs/v3/ui/issues.md row 6), so there is no equivalent");
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, newAddress("account-name"));
    await page.waitForLoadState("networkidle");
    const home = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Krausenbrew" });
    const heading = page.getByRole("heading", { level: 1 });

    for (const name of ["Ada", "W".repeat(40)]) {
      await page.getByLabel("Display name (optional)").fill(name);
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
      await home.click();
      await expect(heading).toHaveText(`Welcome back, ${name}`);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await page.goto("/account");
      await expect(page.getByLabel("Display name (optional)")).toHaveValue(name);
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
      await page.waitForLoadState("networkidle");
    }
  });

  test("Appearance sets the theme, survives a reload and can follow the device again", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await signIn(page, newAddress("account-theme"));
    // v2 keeps Appearance in Details, the switch in the menu, and paints its foam on the bar.
    const ground = page.locator(isNewLook() ? "nav" : "body");
    const open = async () => {
      if (isNewLook()) await openDetails(page);
    };
    await open();
    await expect(page.getByRole("radio", { name: "Same as this device" })).toBeChecked();

    await page.getByRole("radio", { name: "Light" }).check();
    await expect(ground).toHaveCSS("background-color", isNewLook() ? "rgb(255, 255, 255)" : "rgb(251, 247, 239)");
    await page.reload();
    await open();
    await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();

    if (isNewLook()) await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();

    await page.getByRole("radio", { name: "Same as this device" }).check();
    await expect(page.locator("html")).not.toHaveAttribute("data-theme");
    await expect(ground).toHaveCSS("background-color", isNewLook() ? "rgb(20, 16, 11)" : "rgb(25, 26, 20)");
  });

  test("New look toggles both ways, keeps the checkbox visible and focused and survives a reload", async ({ page }) => {
    test.skip(isNewLook(), "toggles between ui=1 and ui=2 itself; chromium runs it");
    await signIn(page, newAddress("account-ui"));
    await page.waitForLoadState("networkidle");
    const html = page.locator("html");
    const newLook = page.getByRole("checkbox", { name: "New look" });
    await expect(html).toHaveAttribute("data-ui", "1");
    await expect(newLook).not.toBeChecked();
    await expect(newLook).not.toBeFocused();

    await newLook.check();
    await expect(html).toHaveAttribute("data-ui", "2");
    await expect(page.locator("main details")).not.toHaveAttribute("open");
    await expect(newLook).toBeVisible();
    await expect(newLook).toBeFocused();
    await page.reload();
    await expect(html).toHaveAttribute("data-ui", "2");
    await expect(newLook).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(newLook).toBeChecked();
    await expect(newLook).not.toBeFocused();

    await newLook.uncheck();
    await expect(html).toHaveAttribute("data-ui", "1");
    await expect(page.locator("main details")).toHaveCount(0);
    await expect(newLook).toBeVisible();
    await expect(newLook).toBeFocused();
    await page.reload();
    await expect(html).toHaveAttribute("data-ui", "1");
    await expect(newLook).not.toBeChecked();
    await expect(newLook).not.toBeFocused();
  });

  test("the New look row is 44 px high at 390 px without horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, newAddress("account-ui-narrow"));
    const row = page.locator("main label").filter({ hasText: "New look" });
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test("the new look shows the essentials at 390 px and keeps 44 px targets in Details", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setLook(page, "2");
    const address = newAddress("account-v2-with-a-rather-long-address-that-has-to-wrap");
    await signIn(page, address);
    const main = page.locator("main");
    const everywhere = main.getByRole("button", { name: "Sign out everywhere" });
    const newLook = main.getByRole("checkbox", { name: "New look" });
    for (const shown of [
      main.getByText(address),
      main.getByLabel("Display name (optional)"),
      main.getByRole("button", { name: "Sign out", exact: true }),
      main.getByRole("button", { name: "Download my data" }),
      newLook,
      main.getByRole("button", { name: "Delete account" }),
    ]) {
      await expect(shown).toBeVisible();
    }
    await expect(everywhere).toBeHidden();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    await openDetails(page);
    await expect(everywhere).toBeVisible();
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    const targets = await main.locator("summary, a, button, input:not([type=radio], [type=checkbox]), label:has(input)").all();
    expect(targets).toHaveLength(13);
    for (const target of targets) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  for (const ui of ["1", "2"] as const) {
    test.describe(`with ui=${ui}`, () => {
      test.skip(() => isNewLook(), "runs with ui=1 and ui=2 itself; chromium runs both");
      test("deletes the account, removes the drafts on the device and signs out", async ({ page }) => {
        await signIn(page, newAddress("account-delete"));
        await page.goto("/recipes");
        await page.getByRole("button", { name: "New recipe" }).click();
        await enterEditing(page);
        await expect(page.locator("#recipe-name")).toBeEnabled();
        expect(await draftDatabases(page)).toHaveLength(1);

        await setLook(page, ui);
        await page.goto("/account");
        await expect(page.locator("html")).toHaveAttribute("data-ui", ui);
        await page.getByRole("button", { name: "Delete account" }).click();
        const dialog = page.getByRole("dialog", { name: "Delete your account?" });
        const confirm = dialog.getByRole("button", { name: "Delete my account" });
        await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
        await expect(confirm).toHaveAttribute("aria-disabled", "true");
        await dialog.getByLabel("Type delete to confirm").fill("delet");
        await expect(confirm).toHaveAttribute("aria-disabled", "true");
        await dialog.getByLabel("Type delete to confirm").fill("delete");
        await expect(confirm).not.toHaveAttribute("aria-disabled", "true");
        await confirm.click();

        await expect(page).toHaveURL((current) => current.pathname === "/");
        await expect(page.getByRole("heading", { name: "Turn a recipe you found into a brew day on your system.", level: 1 })).toBeVisible();
        await expect.poll(() => draftDatabases(page)).toEqual([]);
        await page.goto("/account");
        await expect(page).toHaveURL(/\/sign-in\?next=\/account$/);
      });
    });
  }
});
