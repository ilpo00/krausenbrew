import { expect, test, type Page } from "@playwright/test";
import { enterEditing, lineAction, openLine } from "./editing";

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

const status = (page: Page) => page.getByTestId("save-status");

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("adds a misc line, keeps it across a reload, then removes it", async ({ page }) => {
    await signIn(page, "misc");
    await newRecipe(page);
    const section = page.getByRole("region", { name: "Misc" });
    await expect(section.getByRole("button", { name: "Add misc" })).toBeVisible();

    await section.getByRole("button", { name: "Add misc" }).click();
    const name = section.getByLabel("Name");
    await expect(name).toBeFocused();
    await name.fill("Whirlfloc tablet");
    await section.getByLabel("Amount").fill("2");
    await section.getByLabel("Unit").selectOption("each");
    await section.getByLabel("Stage").selectOption("whirlpool");
    await expect(section.getByLabel("Time (optional)")).toHaveCount(0);
    await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });

    await page.reload();
    await enterEditing(page);
    const reloaded = page.getByRole("region", { name: "Misc" });
    await openLine(reloaded.locator("li").first());
    await expect(reloaded.getByLabel("Name")).toHaveValue("Whirlfloc tablet");
    await expect(reloaded.getByLabel("Amount")).toHaveValue("2");
    await expect(reloaded.getByLabel("Unit")).toHaveValue("each");
    await expect(reloaded.getByLabel("Stage")).toHaveValue("whirlpool");

    await (await lineAction(reloaded.locator("li").first(), "Remove Whirlfloc tablet")).click();
    await expect(reloaded.getByRole("button", { name: "Add misc" })).toBeFocused();
    await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });
    await page.reload();
    await enterEditing(page);
    await expect(page.getByRole("region", { name: "Misc" }).getByRole("listitem")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Misc" }).getByLabel("Name")).toHaveCount(0);
  });
});
