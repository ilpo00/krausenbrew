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

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("undoes and redoes committed edits, lists them, and keeps the stack out of reloads", async ({ page }) => {
    await signIn(page, "history");
    await newRecipe(page);
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    const redo = page.getByRole("button", { name: "Redo", exact: true });
    const name = page.locator("#recipe-name");
    await expect(undo).toBeDisabled();
    await expect(redo).toBeDisabled();
    await expect(page.getByText("Nothing to undo or redo yet.")).toBeVisible();

    await name.fill("Pale");
    await name.blur();
    await name.fill("Pale Ale");
    await name.blur();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
    await expect(undo).toBeEnabled();

    await page.getByRole("heading", { name: "History (2)" }).click();
    const list = page.getByRole("list").filter({ has: page.getByRole("button", { name: /^Name: / }) });
    await expect(list.getByRole("button")).toHaveText(["Name: Pale to Pale Ale", "Name: Untitled recipe to Pale"]);

    await undo.click();
    await expect(name).toHaveValue("Pale");
    await expect(list.getByRole("button").first()).toHaveText("Name: Pale Ale to Pale");
    await expect(undo).toBeFocused();
    await expect(redo).toBeEnabled();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");

    await redo.click();
    await expect(name).toHaveValue("Pale Ale");

    await list.getByRole("button", { name: "Name: Untitled recipe to Pale" }).click();
    await expect(name).toHaveValue("Pale");
    await expect(page.getByTestId("save-status")).toHaveText("Saved");

    await page.reload();
    await enterEditing(page);
    await expect(name).toHaveValue("Pale");
    await expect(undo).toBeDisabled();
  });

  test("undoing the only step moves focus to the History heading", async ({ page }) => {
    await signIn(page, "history-focus");
    await newRecipe(page);
    await page.locator("#recipe-name").fill("Stout");
    await page.locator("#recipe-name").blur();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.locator("#recipe-name")).toHaveValue("Untitled recipe");
    await expect(page.getByRole("heading", { name: /^History/ })).toBeFocused();
  });

  test("fits 390 px with 44 px buttons", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await signIn(page, "history-narrow");
    await newRecipe(page);
    await page.locator("#recipe-name").fill("A very long recipe name that goes on and on for a while to test wrapping");
    await page.locator("#recipe-name").blur();
    await page.getByRole("heading", { name: "History (1)" }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    for (const button of [page.getByRole("button", { name: "Undo", exact: true }), page.getByRole("button", { name: "Redo", exact: true }), page.getByRole("list").getByRole("button", { name: /^Name: / })]) {
      const box = (await button.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
  });
});
