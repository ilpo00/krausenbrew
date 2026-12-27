import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { enterEditing } from "./editing";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;

const CLONE_WARNING = "Clone recipes are estimates.";
const RATIONALE = "Roasted barley gives the colour and dry roast; flaked barley gives body and head.";
const NUMBERS = ["og", "fg", "abv", "ibu", "ebc"];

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

const prompt = (page: Page) => page.getByLabel("What do you want to brew?");

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

const noViolations = async (page: Page) => expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

const advanced = (page: Page) => page.locator("details", { has: page.locator("summary", { hasText: "Advanced" }) });
const generateButton = (page: Page) => page.getByRole("button", { name: "Generate" });
const option = (page: Page, group: string, name: string) => page.getByRole("group", { name: group }).getByRole("radio", { name });

async function generateStout(page: Page) {
  await page.goto("/recipes/create");
  await prompt(page).fill("a dry stout");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.getByRole("heading", { name: "Dry stout", level: 2 })).toBeFocused();
}

test("redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/recipes/create");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("links from /recipes and shows the clone warning before Generate only for a clone prompt", async ({ page }) => {
    await signIn(page, "creator-link");
    await page.getByRole("link", { name: "Create with a prompt" }).click();
    await expect(page).toHaveURL(/\/recipes\/create$/);
    await noViolations(page);
    await prompt(page).fill("a Guinness clone");
    await expect(page.getByText(CLONE_WARNING)).toBeVisible();
    await prompt(page).fill("a dry stout");
    await expect(page.getByText(CLONE_WARNING)).toHaveCount(0);
  });

  test("generates a stout, saves it and opens the editor with the preview's numbers", async ({ page, context }) => {
    await signIn(page, "creator-save");
    await page.goto("/equipment");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await generateStout(page);
    await noViolations(page);
    const preview: Record<string, string> = {};
    for (const id of NUMBERS) preview[id] = (await page.getByTestId(`draft-number-${id}`).textContent())!;
    await page.getByRole("button", { name: "Save as recipe" }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue("Dry stout");
    for (const id of NUMBERS) await expect(page.getByTestId(`number-${id}`)).toHaveText(preview[id]);

    const api = await serverClient(context);
    const kinds = async () => ((await api.from("client_event").select("kind").like("kind", "generation_%")).data ?? []).map((row) => row.kind).sort();
    await expect.poll(kinds, { timeout: 15_000 }).toEqual(["generation_requested", "generation_saved"]);
  });

  test("saves a Guinness clone and shows the clone note on the recipe page", async ({ page }) => {
    await signIn(page, "creator-clone");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/recipes/create");
    await prompt(page).fill("a Guinness clone");
    await expect(page.getByText(CLONE_WARNING)).toBeVisible();
    await page.getByRole("button", { name: "Generate" }).click();
    await expect(page.getByRole("heading", { name: "Dry stout", level: 2 })).toBeFocused();
    await expect(page.getByText(CLONE_WARNING)).toBeVisible();
    await expect(page.getByText("Clone of Guinness Draught")).toBeVisible();
    await page.getByRole("button", { name: "Save as recipe" }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue("Dry stout");
    await expect(page.getByText(CLONE_WARNING)).toBeVisible();
    await expect(page.getByText("Clone of Guinness Draught")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Notes", level: 2 })).toBeVisible();
    await expect(page.getByText(RATIONALE)).toBeVisible();
    await noOverflow(page);
  });

  test("Try again keeps the prompt, focuses it and records a discard", async ({ page, context }) => {
    await signIn(page, "creator-again");
    await generateStout(page);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(prompt(page)).toHaveValue("a dry stout");
    await expect(prompt(page)).toBeFocused();
    const api = await serverClient(context);
    const kinds = async () => ((await api.from("client_event").select("kind").like("kind", "generation_%")).data ?? []).map((row) => row.kind).sort();
    await expect.poll(kinds, { timeout: 15_000 }).toEqual(["generation_discarded", "generation_requested"]);
  });

  test("disables the form when the route answers not_configured", async ({ page }) => {
    await signIn(page, "creator-off");
    await page.route("**/api/recipes/generate", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "not_configured", reason: "provider_unset" }) }),
    );
    await page.goto("/recipes/create");
    await prompt(page).fill("a dry stout");
    await page.getByRole("button", { name: "Generate" }).click();
    await expect(page.locator("main").getByRole("alert")).toHaveText("The recipe creator is not switched on yet.");
    await expect(page.locator("main").getByRole("alert")).toBeFocused();
    await expect(prompt(page)).toBeDisabled();
    await expect(page.getByRole("button", { name: "Generate" })).toHaveAttribute("aria-disabled", "true");
    await noViolations(page);
  });

  test("shows the notice before Generate and a timeout message at 390 px", async ({ page }) => {
    await signIn(page, "creator-timeout");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/recipes/generate", (route) =>
      route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ error: "model_timeout" }) }),
    );
    await page.goto("/recipes/create");
    const notice = page.getByText("Your description is sent to DeepSeek, an AI model provider, to write the draft. Don't include personal details.");
    await expect(notice).toBeVisible();
    await prompt(page).fill("a dry stout");
    await page.getByRole("button", { name: "Generate" }).click();
    await expect(page.locator("main").getByRole("alert")).toHaveText("The creator took too long to write a draft. Try again.");
    await noOverflow(page);
    await noViolations(page);
  });

  test("amateur: types a basic IPA, touches nothing else and gets a draft with a short intro", async ({ page }) => {
    await signIn(page, "creator-amateur");
    await page.goto("/recipes/create");
    await prompt(page).fill("a basic IPA");
    const sent = page.waitForRequest("**/api/recipes/generate");
    await generateButton(page).click();
    expect((await sent).postDataJSON()).toEqual({
      prompt: "a basic IPA",
      boilTimeMin: 60,
      selections: { dryHop: "in" },
      references: {},
    });
    await expect(page.getByRole("heading", { name: "Basic IPA", level: 2 })).toBeFocused();
    await expect(page.getByText("The finish is dry and pleasantly bitter.")).toBeVisible();
    await expect(page.getByText("It is best enjoyed fresh.")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Why this recipe" })).toBeVisible();
    await expect(page.getByText("Dry hop", { exact: true })).toBeVisible();
    await noViolations(page);
  });

  test("hobbyist: taps IPA and Dry hop Out, gets no dry-hop line, and Try again keeps both", async ({ page }) => {
    await signIn(page, "creator-hobbyist");
    await page.goto("/recipes/create");
    const shortcut = page.getByRole("button", { name: "IPA", exact: true });
    await shortcut.click();
    await expect(prompt(page)).toHaveValue("an IPA");
    await expect(shortcut).toHaveAttribute("aria-pressed", "true");
    await expect(shortcut).toBeFocused();
    await option(page, "Dry hop", "Out").check();
    await generateButton(page).click();
    await expect(page.getByRole("heading", { name: "House IPA", level: 2 })).toBeFocused();
    await expect(page.getByRole("heading", { name: "Ingredients" })).toBeVisible();
    await expect(page.getByText("Whirlpool", { exact: false })).toBeVisible();
    await expect(page.locator("main article").getByText(/dry hop/i)).toHaveCount(0);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(prompt(page)).toHaveValue("an IPA");
    await expect(prompt(page)).toBeFocused();
    await expect(option(page, "Dry hop", "Out")).toBeChecked();
  });

  test("semi-professional: Advanced values are sent exactly and kept, closed, after Try again", async ({ page }) => {
    await signIn(page, "creator-semipro");
    await page.goto("/recipes/create");
    await prompt(page).fill("a basic IPA");
    await advanced(page).locator("summary").click();
    await page.getByLabel("Boil time (min)").fill("75");
    await page.getByLabel("Reference text (optional)").fill("Resinous, from my notes.");
    const sent = page.waitForRequest("**/api/recipes/generate");
    await generateButton(page).click();
    expect((await sent).postDataJSON()).toEqual({
      prompt: "a basic IPA",
      boilTimeMin: 75,
      selections: { dryHop: "in" },
      references: { text: "Resinous, from my notes." },
    });
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(prompt(page)).toBeFocused();
    await expect(advanced(page)).not.toHaveAttribute("open");
    await expect(page.locator("#creator-boil")).toHaveValue("75");
    await expect(page.locator("#creator-text")).toHaveValue("Resinous, from my notes.");
  });

  test("an invalid boil time in a closed Advanced sends nothing, opens it and focuses the field", async ({ page }) => {
    await signIn(page, "creator-invalid");
    let requests = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/api/recipes/generate")) requests++;
    });
    await page.goto("/recipes/create");
    await prompt(page).fill("a dry stout");
    await advanced(page).locator("summary").click();
    await page.getByLabel("Boil time (min)").fill("20");
    await advanced(page).locator("summary").click();
    await expect(advanced(page)).not.toHaveAttribute("open");
    await generateButton(page).click();
    await expect(advanced(page)).toHaveAttribute("open");
    await expect(page.locator("#creator-boil")).toBeFocused();
    await expect(generateButton(page)).toBeVisible();
    expect(requests).toBe(0);
  });

  test("fits 393 x 852 with selections and Advanced open, with 44 px targets and no axe violations", async ({ page }) => {
    await signIn(page, "creator-phone");
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto("/recipes/create");
    await page.getByRole("button", { name: "IPA", exact: true }).click();
    await advanced(page).locator("summary").click();
    await expect(page.getByLabel("Boil time (min)")).toBeVisible();
    const targets = page.locator("main button, main summary, main fieldset label");
    await expect(targets).toHaveCount(6 + 8 + 1 + 1);
    for (const target of await targets.all()) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await noOverflow(page);
    await noViolations(page);
    await option(page, "Dry hop", "Out").check();
    await noOverflow(page);
    await noViolations(page);
  });

  test("has no horizontal overflow at 390 px in the form and the preview", async ({ page }) => {
    await signIn(page, "creator-narrow");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/recipes/create");
    await expect(prompt(page)).toBeVisible();
    await noOverflow(page);
    await generateStout(page);
    await noOverflow(page);
  });

  test.describe("new look", () => {
    test.beforeEach(async ({ context, baseURL }) => {
      await context.addCookies([{ name: "ui", value: "2", url: baseURL! }]);
    });

    const styleOf = (target: Locator) =>
      target.evaluate((el) => {
        const { backgroundColor, color, borderTopStyle, borderTopColor } = getComputedStyle(el);
        return { backgroundColor, color, borderTopStyle, borderTopColor };
      });
    const tall = async (targets: Locator) => {
      for (const target of await targets.all()) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    };

    for (const size of [
      { width: 393, height: 852 },
      { width: 360, height: 780 },
    ]) {
      test(`fits the new-look form at ${size.width} px with Advanced open`, async ({ page }) => {
        await signIn(page, `creator-v2-form-${size.width}`);
        await page.setViewportSize(size);
        await page.goto("/recipes/create");
        await page.getByRole("button", { name: "IPA", exact: true }).click();
        await advanced(page).locator("summary").click();
        const targets = page.locator("main button, main summary, main fieldset label");
        await expect(targets).toHaveCount(6 + 8 + 1 + 1);
        await tall(targets);
        const reachable = [
          prompt(page),
          page.getByLabel("Boil time (min)"),
          page.getByLabel("Reference text (optional)"),
          page.getByText("Your description is sent to DeepSeek", { exact: false }),
          generateButton(page),
          ...(await targets.all()),
        ];
        for (const target of reachable) {
          await target.scrollIntoViewIfNeeded();
          await expect(target).toBeInViewport();
        }
        await noOverflow(page);
        await noViolations(page);
      });
    }

    test("shows, discards and saves a draft in the new look at 360 px", async ({ page }) => {
      await signIn(page, "creator-v2-draft");
      await page.setViewportSize({ width: 360, height: 780 });
      await generateStout(page);
      for (const name of ["Ingredients", "Computed by the engine", "Aimed at", "Why this recipe"]) {
        await expect(page.getByRole("heading", { name })).toBeVisible();
      }
      await expect(page.getByText(RATIONALE)).toBeVisible();
      const actions = page.locator("main button");
      await expect(actions).toHaveText(["Save as recipe", "Try again"]);
      await tall(actions);
      await noOverflow(page);
      await noViolations(page);
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(prompt(page)).toBeFocused();
      await generateButton(page).click();
      await expect(page.getByRole("heading", { name: "Dry stout", level: 2 })).toBeFocused();
      await page.getByRole("button", { name: "Save as recipe" }).click();
      await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    });

    test("fills the pressed shortcut in the new look", async ({ page }) => {
      await signIn(page, "creator-v2-pressed");
      await page.goto("/recipes/create");
      const pressed = page.getByRole("button", { name: "IPA", exact: true });
      await pressed.click();
      await expect(pressed).toHaveAttribute("aria-pressed", "true");
      const other = page.getByRole("button", { name: "Stout", exact: true });
      expect((await styleOf(pressed)).backgroundColor).not.toBe((await styleOf(other)).backgroundColor);
    });

    test("shows disabled controls as disabled in the new look when not switched on", async ({ page }) => {
      await signIn(page, "creator-v2-off");
      await page.route("**/api/recipes/generate", (route) =>
        route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "not_configured", reason: "provider_unset" }) }),
      );
      await page.goto("/recipes/create");
      await prompt(page).fill("a dry stout");
      const enabled = { prompt: await styleOf(prompt(page)), generate: await styleOf(generateButton(page)) };
      await generateButton(page).click();
      const alert = page.locator("main").getByRole("alert");
      await expect(alert).toHaveText("The recipe creator is not switched on yet.");
      await expect(alert).toBeFocused();
      await expect(prompt(page)).toBeDisabled();
      expect(await styleOf(prompt(page))).not.toEqual(enabled.prompt);
      expect(await styleOf(generateButton(page))).not.toEqual(enabled.generate);
    });

    test("has no axe violations in the new look's dark theme with the clone warning", async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: "theme", value: "dark", url: baseURL! }]);
      await signIn(page, "creator-v2-dark");
      await page.goto("/recipes/create");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      await prompt(page).fill("a Guinness clone");
      await expect(page.getByText(CLONE_WARNING)).toBeVisible();
      await noViolations(page);
    });
  });
});
