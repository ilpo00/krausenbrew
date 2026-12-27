import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { enterEditing } from "./editing";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;

async function messageIds(address: string): Promise<string[]> {
  const list = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`);
  const { messages } = (await list.json()) as { messages: { ID: string }[] };
  return messages.map((message) => message.ID);
}

async function readCode(address: string, seen: string[]): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const id = (await messageIds(address)).find((candidate) => !seen.includes(candidate));
    if (id) {
      const message = await fetch(`${mailpit}/api/v1/message/${id}`);
      const { Text } = (await message.json()) as { Text: string };
      const match = Text.match(/\b(\d{6})\b/);
      if (match) return match[1];
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No sign-in code arrived for ${address}`);
}

const newAddress = (tag: string) => `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

async function sendCodeAndVerify(scope: Page | Locator, address: string) {
  const seen = await messageIds(address);
  await scope.getByLabel("Email").fill(address);
  await scope.getByRole("button", { name: "Email me a code" }).click();
  await scope.getByLabel("6-digit code").fill(await readCode(address, seen));
  await scope.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function signIn(page: Page, address: string) {
  await page.goto("/sign-in");
  await sendCodeAndVerify(page, address);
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

const status = (page: Page) => page.getByTestId("save-status");
const dialog = (page: Page) => page.getByRole("dialog", { name: "Sign in to sync your changes" });
const AUTH_TEXT = "Saved on this computer. Sign in to sync";

async function openSyncedRecipe(page: Page, context: BrowserContext, address: string) {
  await signIn(page, address);
  const api = await serverClient(context);
  await page.goto("/equipment");
  await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
  await page.goto("/recipes");
  await page.getByRole("button", { name: "New recipe" }).click();
  await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
  await enterEditing(page);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await expect(page.locator("#recipe-name")).toHaveValue("Untitled recipe");
  const id = page.url().split("/").pop()!;
  const name = async () => (await api.from("recipe").select("name").eq("id", id).maybeSingle()).data?.name;
  await expect.poll(name).toBe("Untitled recipe");
  await expect(status(page)).toHaveText("Saved");
  return { name };
}

async function expireAndEdit(page: Page, context: BrowserContext, value: string) {
  await context.clearCookies({ name: /-auth-token/ });
  await page.locator("#recipe-name").fill(value);
  await expect(dialog(page)).toBeVisible();
}

async function recordStatus(page: Page) {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { statusSeen: string[] }).statusSeen = seen;
    const target = document.querySelector('[data-testid="save-status"]')!;
    new MutationObserver(() => seen.push(target.textContent ?? "")).observe(target, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
}

const statusSeen = (page: Page) => page.evaluate(() => (window as unknown as { statusSeen: string[] }).statusSeen);

test.describe("expired session in the recipe editor", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("signs in again in a dialog and sends the edit without leaving the page", async ({ page, context }) => {
    const address = newAddress("expiry");
    const { name } = await openSyncedRecipe(page, context, address);
    const editorUrl = page.url();
    await page.evaluate(() => ((window as unknown as { marker: number }).marker = 1));

    await context.clearCookies({ name: /-auth-token/ });
    await page.locator("#recipe-name").fill("Expired ale");
    await recordStatus(page);
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page).locator(":focus")).toHaveCount(1);
    await expect(status(page)).toHaveText(AUTH_TEXT);
    expect(await name()).toBe("Untitled recipe");

    for (let press = 0; press < 8; press++) {
      await page.keyboard.press("Tab");
      await expect(dialog(page).locator(":focus")).toHaveCount(1);
    }
    for (let press = 0; press < 8; press++) {
      await page.keyboard.press("Shift+Tab");
      await expect(dialog(page).locator(":focus")).toHaveCount(1);
    }

    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(status(page)).toHaveText(AUTH_TEXT);
    expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);

    await page.locator("#recipe-name").fill("Latest ale");
    await expect(status(page)).toHaveText(AUTH_TEXT);
    await page.waitForTimeout(1_500);
    await expect(dialog(page)).toHaveCount(0);

    const open = status(page).getByRole("button", { name: "Sign in to sync" });
    await open.click();
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole("button", { name: "Close" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(open).toBeFocused();
    await open.click();

    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/rest/v1/rpc/save_document", async (route) => {
      await held;
      await route.continue();
    });
    await sendCodeAndVerify(dialog(page), address);
    await expect(dialog(page)).toHaveCount(0);
    await expect(status(page)).toHaveText("Saving…");
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    expect(await statusSeen(page)).not.toContain("Saved");

    release();
    await expect(status(page)).toHaveText("Saved", { timeout: 10_000 });
    await expect.poll(name).toBe("Latest ale");
    expect(page.url()).toBe(editorUrl);
    expect(await page.evaluate(() => (window as unknown as { marker?: number }).marker)).toBe(1);
  });

  test("does not send the draft for another account, then sends it for the owner", async ({ page, context }) => {
    const owner = newAddress("expiry-owner");
    const { name } = await openSyncedRecipe(page, context, owner);
    await expireAndEdit(page, context, "Owner only ale");

    await sendCodeAndVerify(dialog(page), newAddress("expiry-other"));
    await expect(dialog(page).getByRole("alert")).toContainText("You're signed in to a different account.");
    await expect(dialog(page).getByLabel("Email")).toBeEnabled();
    await expect(dialog(page).getByLabel("Email")).toBeFocused();
    await expect(status(page)).toHaveText(AUTH_TEXT);
    expect(await name()).toBe("Untitled recipe");

    await sendCodeAndVerify(dialog(page), owner);
    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(name).toBe("Owner only ale");
    await expect(status(page)).toHaveText("Saved");
  });

  test("fits a 390 px and a short viewport with 44 px controls", async ({ page, context }) => {
    await openSyncedRecipe(page, context, newAddress("expiry-narrow"));
    await page.setViewportSize({ width: 390, height: 844 });
    await expireAndEdit(page, context, "Narrow ale");

    const box = (await dialog(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    for (const control of ["Close", "Continue with Google", "Email me a code"]) {
      expect((await dialog(page).getByRole("button", { name: control }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }

    await page.setViewportSize({ width: 390, height: 320 });
    const short = (await dialog(page).boundingBox())!;
    expect(short.y).toBeGreaterThanOrEqual(0);
    expect(short.y + short.height).toBeLessThanOrEqual(320);
    await dialog(page).getByRole("button", { name: "Close" }).click();
    await expect(dialog(page)).toHaveCount(0);

    const open = status(page).getByRole("button", { name: "Sign in to sync" });
    expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});
