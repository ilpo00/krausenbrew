import { expect, test, type Page } from "@playwright/test";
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

const takeOver = (page: Page) => page.getByRole("button", { name: "Open in another tab: edit here instead" });

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("a single tab stays editable through reload and navigating away and back, and a second tab is read-only", async ({ page, context }) => {
    await signIn(page, "single");
    const id = await newRecipe(page);
    const reason = (target: Page) => target.locator("#brew-reason");
    const readOnlyReason = "Edit this recipe in this tab to brew it.";

    await expect(takeOver(page)).toHaveCount(0);
    await page.reload();
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(takeOver(page)).toHaveCount(0);
    await expect(reason(page)).not.toHaveText(readOnlyReason);

    await page.goto("/recipes");
    await page.goBack();
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(takeOver(page)).toHaveCount(0);
    await expect(reason(page)).not.toHaveText(readOnlyReason);

    const second = await context.newPage();
    await second.goto(`/recipes/${id}`);
    await enterEditing(second);
    await expect(takeOver(second)).toBeVisible();
    await expect(second.locator("#recipe-name")).toBeDisabled();
    await expect(reason(second)).toHaveText(readOnlyReason);
    await second.close();
  });
});
