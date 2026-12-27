import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { enterEditing } from "./editing";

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

async function newRecipe(page: Page): Promise<string> {
  await page.goto("/equipment");
  await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
  await page.goto("/recipes");
  await page.getByRole("button", { name: "New recipe" }).click();
  await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
  await enterEditing(page);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await expect(page.locator("#recipe-name")).toHaveValue("Untitled recipe");
  return page.url().split("/").pop()!;
}

const status = (page: Page) => page.getByTestId("save-status");
const name = (page: Page) => page.locator("#recipe-name");
const NOTICE = "This recipe was also changed on another device. Your version is kept and the other version is saved on the server. Restore other version replaces the version on this page; the replaced version is saved on the server first, though the app can't show it yet.";
const notice = (page: Page) => page.getByRole("status").filter({ hasText: NOTICE });

async function secondDevice(browser: Browser, context: BrowserContext, url: string): Promise<{ other: BrowserContext; page: Page }> {
  const other = await browser.newContext({ storageState: await context.storageState() });
  const page = await other.newPage();
  await page.goto(url);
  await enterEditing(page);
  await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });
  return { other, page };
}

async function overwrite(a: Page, b: Page, other: BrowserContext, mineA: string, mineB: string) {
  await other.setOffline(true);
  await name(b).fill(mineB);
  await expect(status(b)).toContainText("Saved on this computer", { timeout: 15_000 });
  await name(a).fill(mineA);
  await expect(status(a)).toHaveText("Saved", { timeout: 15_000 });
  await other.setOffline(false);
  await expect(notice(b)).toBeVisible({ timeout: 20_000 });
  await expect(status(b)).toHaveText("Saved", { timeout: 15_000 });
}

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("an overwritten newer version shows the notice, compares and restores through a normal save", async ({ page, context, browser }) => {
    await signIn(page, "conflict");
    const api = await serverClient(context);
    const id = await newRecipe(page);
    await expect.poll(async () => (await api.from("recipe").select("id").eq("id", id)).data?.length).toBe(1);
    await name(page).fill("Shared ale");
    await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });

    const { other, page: b } = await secondDevice(browser, context, page.url());
    await expect(notice(b)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
    await overwrite(page, b, other, "Name from A", "Name from B");
    await expect(notice(page)).toHaveCount(0);

    const compare = b.getByRole("button", { name: "Compare" });
    await compare.click();
    const region = b.getByRole("region", { name: "Your version and the other version" });
    await expect(region).toBeVisible();
    await expect(region).toContainText("Name from B");
    await expect(region).toContainText("Name from A");
    await expect(region.getByRole("cell", { name: "Changed" })).toBeVisible();
    await b.keyboard.press("Escape");
    await expect(region).toHaveCount(0);
    await expect(compare).toBeFocused();

    const revisions = await api
      .from("document_revision")
      .select("version, body")
      .eq("subject_id", id)
      .eq("reason", "conflict_overwritten");
    expect(revisions.data).toHaveLength(1);
    expect((revisions.data![0].body as { name: string }).name).toBe("Name from A");

    await b.getByRole("button", { name: "Compare" }).click();
    await expect(b.getByRole("heading", { name: "Your version and the other version" })).toBeFocused();
    await b.getByRole("button", { name: "Close comparison" }).click();
    await expect(compare).toBeFocused();

    await b.getByRole("button", { name: "Restore other version" }).click();
    await expect(name(b)).toHaveValue("Name from A");
    await expect(status(b)).toHaveText("Saved", { timeout: 15_000 });
    await expect(notice(b)).toHaveCount(0);
    await expect(b.getByRole("heading", { level: 1 })).toBeFocused();
    await expect.poll(async () => (await api.from("recipe").select("name").eq("id", id).maybeSingle()).data?.name).toBe("Name from A");

    const kept = () =>
      api.from("document_revision").select("version, body").eq("subject_id", id).eq("reason", "restore_replaced");
    const replaced = await kept();
    expect(replaced.data).toHaveLength(1);
    expect((replaced.data![0].body as { name: string }).name).toBe("Name from B");
    await b.getByRole("button", { name: "Dismiss" }).click();
    await expect(b.getByRole("heading", { level: 1 })).toBeFocused();
    await b.reload();
    await enterEditing(b);
    await expect(name(b)).toHaveValue("Name from A");
    const afterReload = await kept();
    expect(afterReload.data).toHaveLength(1);
    expect((afterReload.data![0].body as { name: string }).name).toBe("Name from B");
    await other.close();
  });

  test("Put back returns the replaced version after a restore", async ({ page, context, browser }) => {
    await signIn(page, "conflictputback");
    const api = await serverClient(context);
    const id = await newRecipe(page);
    await expect.poll(async () => (await api.from("recipe").select("id").eq("id", id)).data?.length).toBe(1);
    await name(page).fill("Shared ale");
    await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });
    const { other, page: b } = await secondDevice(browser, context, page.url());
    await overwrite(page, b, other, "Name from A", "Name from B");
    await b.getByRole("button", { name: "Restore other version" }).click();
    await expect(name(b)).toHaveValue("Name from A");
    await expect(status(b)).toHaveText("Saved", { timeout: 15_000 });

    await b.getByRole("button", { name: "Put back my version" }).click();
    await expect(name(b)).toHaveValue("Name from B");
    await expect(status(b)).toHaveText("Saved", { timeout: 15_000 });
    await other.close();
  });

  test("the notice survives a reload until Dismiss and a later edit", async ({ page, context, browser }) => {
    await signIn(page, "conflictreload");
    const api = await serverClient(context);
    const id = await newRecipe(page);
    await expect.poll(async () => (await api.from("recipe").select("id").eq("id", id)).data?.length).toBe(1);
    await name(page).fill("Shared ale");
    await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });

    const { other, page: b } = await secondDevice(browser, context, page.url());
    await overwrite(page, b, other, "Reload from A", "Reload from B");

    await b.reload();
    await enterEditing(b);
    await expect(notice(b)).toBeVisible();
    await b.getByRole("button", { name: "Compare" }).click();
    await expect(b.getByRole("region", { name: "Your version and the other version" })).toContainText("Reload from A");

    await b.getByRole("button", { name: "Dismiss" }).click();
    await expect(notice(b)).toHaveCount(0);
    await expect(b.getByRole("heading", { level: 1 })).toBeFocused();
    await name(b).fill("Edited after dismiss");
    await expect(status(b)).toHaveText("Saved", { timeout: 15_000 });
    await b.reload();
    await enterEditing(b);
    await expect(name(b)).toHaveValue("Edited after dismiss");
    await expect(notice(b)).toHaveCount(0);
    await other.close();
  });
});
