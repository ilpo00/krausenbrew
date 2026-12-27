import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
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
const takeOver = (page: Page) => page.getByRole("button", { name: "Open in another tab: edit here instead" });

async function conflicts(api: Awaited<ReturnType<typeof serverClient>>, id: string) {
  const { data } = await api.from("client_event").select("kind").eq("subject_id", id).eq("kind", "save_conflict");
  return data?.length;
}

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("a second tab is read-only, hands over both ways and never conflicts", async ({ page, context }) => {
    await signIn(page, "twotabs");
    const api = await serverClient(context);
    const id = await newRecipe(page);
    await expect.poll(async () => (await api.from("recipe").select("id").eq("id", id)).data?.length).toBe(1);
    await expect(takeOver(page)).toHaveCount(0);

    await page.locator("#recipe-name").fill("First tab ale");
    await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });

    const other = await context.newPage();
    await other.goto(page.url());
    await enterEditing(other);
    await expect(takeOver(other)).toBeVisible();
    await expect(other.locator("#recipe-name")).toBeDisabled();
    await expect(other.getByRole("button", { name: "Brew this" })).toHaveAttribute("aria-disabled", "true");
    await expect(takeOver(page)).toHaveCount(0);

    await takeOver(other).click();
    await enterEditing(other);
    await expect(other.locator("#recipe-name")).toBeEnabled();
    await expect(other.locator("#recipe-name")).toHaveValue("First tab ale");
    await expect(other.getByRole("heading", { level: 1 })).toBeFocused();
    await expect(takeOver(page)).toBeVisible();
    await expect(page.locator("#recipe-name")).toBeDisabled();
    await expect(page.locator("#recipe-lock-notice")).toBeFocused();

    await other.locator("#recipe-name").fill("Second tab ale");
    await expect(status(other)).toHaveText("Saved", { timeout: 15_000 });

    await takeOver(page).click();
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue("Second tab ale");
    await expect(takeOver(other)).toBeVisible();
    await expect(other.locator("#recipe-name")).toBeDisabled();

    await expect(page.getByText(/conflict/i)).toHaveCount(0);
    await expect(other.getByText(/conflict/i)).toHaveCount(0);
    await expect.poll(() => conflicts(api, id)).toBe(0);
    const { data } = await api.from("recipe").select("name").eq("id", id).maybeSingle();
    expect(data?.name).toBe("Second tab ale");
  });

  test("an edit typed just before the hand-over reaches the server and the new tab", async ({ page, context }) => {
    await signIn(page, "handover");
    const api = await serverClient(context);
    const id = await newRecipe(page);
    await expect.poll(async () => (await api.from("recipe").select("id").eq("id", id)).data?.length).toBe(1);
    await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });

    const other = await context.newPage();
    await other.goto(page.url());
    await enterEditing(other);
    await expect(takeOver(other)).toBeVisible();

    await page.locator("#recipe-name").fill("Typed at the last moment");
    await takeOver(other).click();

    await expect(other.locator("#recipe-name")).toHaveValue("Typed at the last moment");
    await expect
      .poll(async () => (await api.from("recipe").select("name").eq("id", id).maybeSingle()).data?.name)
      .toBe("Typed at the last moment");
    await expect.poll(() => conflicts(api, id)).toBe(0);

    await other.locator("#recipe-name").fill("Still no conflict");
    await expect(status(other)).toHaveText("Saved", { timeout: 15_000 });
    await expect.poll(() => conflicts(api, id)).toBe(0);
  });

  test("navigating away with an edit leaves a waiting tab editable with no conflict", async ({ page, context }) => {
    await signIn(page, "leaving");
    const api = await serverClient(context);
    const id = await newRecipe(page);
    await expect.poll(async () => (await api.from("recipe").select("id").eq("id", id)).data?.length).toBe(1);
    await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });

    const other = await context.newPage();
    await other.goto(page.url());
    await enterEditing(other);
    await expect(takeOver(other)).toBeVisible();

    await page.locator("#recipe-name").fill("Typed then left");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Recipes" }).click();
    await expect(page).toHaveURL(/\/recipes$/);

    await expect(other.locator("#recipe-name")).toHaveValue("Typed then left");
    await other.locator("#recipe-name").fill("Typed after");
    await expect(status(other)).toHaveText("Saved", { timeout: 15_000 });
    await expect.poll(() => conflicts(api, id)).toBe(0);
  });

  test("a waiting tab takes over when the editing tab closes", async ({ page, context }) => {
    await signIn(page, "closing");
    const api = await serverClient(context);
    const id = await newRecipe(page);
    await expect.poll(async () => (await api.from("recipe").select("id").eq("id", id)).data?.length).toBe(1);
    const other = await context.newPage();
    await other.goto(page.url());
    await enterEditing(other);
    await expect(takeOver(other)).toBeVisible();

    await page.close();
    await enterEditing(other);
    await expect(other.locator("#recipe-name")).toBeEnabled();
    await expect(takeOver(other)).toHaveCount(0);
  });
});
