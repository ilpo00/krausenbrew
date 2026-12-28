import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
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

type Api = Awaited<ReturnType<typeof serverClient>>;

const status = (page: Page) => page.getByTestId("save-status");
const name = (page: Page) => page.locator("#recipe-name");
const boil = (page: Page) => page.locator("#recipe-boil");
const notice = (page: Page) => page.getByText("This recipe was also changed on another device.");

async function savedRow(api: Api, id: string) {
  const { data } = await api.from("recipe").select("name, body").eq("id", id).maybeSingle();
  return data && { name: data.name as string, boil: (data.body as { boilTimeMin: number }).boilTimeMin };
}

async function openFromList(page: Page): Promise<string> {
  await page.goto("/equipment");
  await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
  await page.goto("/recipes");
  await page.getByRole("button", { name: "New recipe" }).click();
  await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
  await enterEditing(page);
  await expect(name(page)).toBeEnabled();
  await name(page).fill("Back ale");
  await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });
  const id = page.url().split("/").pop()!;
  await page.goto("/recipes");
  await page.getByRole("link", { name: "Back ale" }).click();
  await enterEditing(page);
  await expect(boil(page)).toBeEnabled();
  await expect(boil(page)).toHaveValue("60");
  return id;
}

async function setBoil(page: Page, api: Api, id: string, minutes: number) {
  await boil(page).fill(String(minutes));
  await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });
  await expect.poll(async () => (await savedRow(api, id))?.boil).toBe(minutes);
}

async function goToList(page: Page) {
  await page.getByRole("link", { name: "Recipes", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Recipes", level: 1 })).toBeVisible();
}

async function renameKeeps(page: Page, api: Api, id: string, minutes: number) {
  await name(page).fill("Renamed after Back");
  await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });
  await expect.poll(() => savedRow(api, id)).toEqual({ name: "Renamed after Back", boil: minutes });
  await expect(notice(page)).toHaveCount(0);
  const overwritten = await api.from("document_revision").select("version").eq("subject_id", id).eq("reason", "conflict_overwritten");
  expect(overwritten.data).toEqual([]);
}

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("Back shows the saved boil time and a rename keeps it", async ({ page, context }) => {
    await signIn(page, "back");
    const api = await serverClient(context);
    const id = await openFromList(page);
    await setBoil(page, api, id, 90);
    await goToList(page);
    await page.goBack();
    await enterEditing(page);
    await expect(boil(page)).toBeEnabled();
    await expect(boil(page)).toHaveValue("90");
    await renameKeeps(page, api, id, 90);
  });

  test("Forward shows the saved boil time", async ({ page, context }) => {
    await signIn(page, "forward");
    const api = await serverClient(context);
    const id = await openFromList(page);
    await setBoil(page, api, id, 90);
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Recipes", level: 1 })).toBeVisible();
    await page.goForward();
    await enterEditing(page);
    await expect(boil(page)).toBeEnabled();
    await expect(boil(page)).toHaveValue("90");
  });

  test("Back shows what a second device saved and a rename keeps it", async ({ page, context, browser }) => {
    await signIn(page, "backdevice");
    const api = await serverClient(context);
    const id = await openFromList(page);
    const recipeUrl = page.url();
    await goToList(page);

    const other = await browser.newContext({ storageState: await context.storageState() });
    const second = await other.newPage();
    await second.goto(recipeUrl);
    await enterEditing(second);
    await expect(boil(second)).toBeEnabled();
    await setBoil(second, api, id, 75);
    await other.close();

    await page.goBack();
    await enterEditing(page);
    await expect(boil(page)).toBeEnabled();
    await expect(boil(page)).toHaveValue("75");
    await renameKeeps(page, api, id, 75);
  });

  test("Back in the new look shows the saved boil time and a rename keeps it", async ({ page, context, baseURL }) => {
    test.skip(isNewLook(), "starts in v1 and sets ui=2 itself; chromium runs it");
    await signIn(page, "backreading");
    const api = await serverClient(context);
    const id = await openFromList(page);
    await context.addCookies([{ name: "ui", value: "2", url: baseURL! }]);
    await page.goto("/recipes");
    await page.getByRole("link", { name: "Back ale" }).click();
    const edit = page.getByRole("button", { name: "Edit", exact: true });
    await edit.click();
    await expect(boil(page)).toBeEnabled();
    await setBoil(page, api, id, 90);
    await page.getByRole("button", { name: "Done editing" }).click();
    await page.getByRole("main").getByRole("link", { name: "Recipes", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Recipes", level: 1 })).toBeVisible();

    await page.goBack();
    await expect(page.getByRole("heading", { name: "Back ale", level: 1 })).toBeVisible();
    await expect(page.locator("details").filter({ hasText: "All the numbers" })).toContainText(/Boil time\s*90\smin/);
    await edit.click();
    await expect(boil(page)).toBeEnabled();
    await expect(boil(page)).toHaveValue("90");
    await renameKeeps(page, api, id, 90);
  });
});
