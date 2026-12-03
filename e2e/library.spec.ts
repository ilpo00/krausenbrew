import { expect, test, type Browser, type Page } from "@playwright/test";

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

const unique = (prefix: string) => `${prefix} ${Date.now()}${Math.floor(Math.random() * 1e4)}`;

const ingredientForm = (page: Page) => page.getByRole("region", { name: "New ingredient" });
const styleForm = (page: Page) => page.getByRole("region", { name: "New style" });

const isAction = (method: string, headers: Record<string, string>) => method === "POST" && Boolean(headers["next-action"]);

async function fillStyle(page: Page, name: string, overrides: Record<string, string> = {}) {
  const values: Record<string, string> = {
    ogMin: "1.044", ogMax: "1.056", fgMin: "1.008", fgMax: "1.014", ibuMin: "20", ibuMax: "40",
    srmMin: "5.91", srmMax: "13.79", abvMin: "4.5", abvMax: "5.5", ...overrides,
  };
  await page.locator("#style-name").fill(name);
  for (const [field, value] of Object.entries(values)) await page.locator(`#style-${field}`).fill(value);
}

test("redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/library");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  async function search(page: Page, text: string) {
    await page.getByLabel("Search the library").fill(text);
  }

  test("creates a custom ingredient, finds it by search, and keeps it private to its owner", async ({ page, browser }: { page: Page; browser: Browser }) => {
    await signIn(page, "library-a");
    await page.goto("/library");
    await expect(page.getByRole("heading", { name: "Library", level: 1 })).toBeVisible();
    await expect(page.getByText("Custom ingredients you create appear here.")).toBeVisible();
    await expect(page.getByRole("row", { name: /Pilsner malt/ })).toBeVisible();

    const name = unique("Own malt");
    await ingredientForm(page).getByLabel("Name").fill(name);
    await ingredientForm(page).getByLabel("Sugar yield").fill("36");
    await ingredientForm(page).getByLabel("Colour").fill("39.4");
    await ingredientForm(page).getByRole("button", { name: "Add ingredient" }).click();
    const notice = ingredientForm(page).getByRole("status");
    await expect(notice).toHaveText(new RegExp(`^Added “${name}”`));
    await expect(notice).toBeFocused();
    await expect(page.getByText("Custom ingredients you create appear here.")).toHaveCount(0);

    await search(page, name);
    const row = page.getByRole("row", { name: new RegExp(name) });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Fermentable");
    await expect(row).toContainText("36 PPG");
    await expect(row).toContainText("39.4 EBC");
    await expect(row).toContainText("20.0 °L");
    await expect(row).toContainText("Yours");

    await page.reload();
    await search(page, name);
    await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(1);

    const context = await browser.newContext();
    const other = await context.newPage();
    await signIn(other, "library-b");
    await other.goto("/library");
    await search(other, name);
    await expect(other.getByText(`Nothing matches “${name}”. Check the spelling, or try another word.`)).toBeVisible();
    await expect(other.getByRole("row", { name: new RegExp(name) })).toHaveCount(0);
    await search(other, "Pilsner");
    await expect(other.getByRole("row", { name: /Pilsner malt/ })).toBeVisible();
    await context.close();
  });

  test("creates a style and shows it in the results", async ({ page }) => {
    await signIn(page, "library-style");
    await page.goto("/library");
    const name = unique("House pale");
    await fillStyle(page, name);
    await styleForm(page).getByRole("button", { name: "Add style" }).click();
    await expect(styleForm(page).getByRole("status")).toHaveText(new RegExp(`^Added “${name}”`));
    await expect(styleForm(page).getByRole("status")).toBeFocused();
    await search(page, name);
    const row = page.getByRole("row", { name: new RegExp(name) });
    await expect(row).toContainText("Style");
    await expect(row).toContainText("OG 1.044–1.056 · IBU 20–40");
    await expect(row).toContainText("5.9–13.8 EBC");
    await page.reload();
    await search(page, name);
    await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(1);
  });

  test("rejects out-of-range values inline, focuses the first invalid field in order and writes nothing", async ({ page }) => {
    await signIn(page, "library-invalid");
    await page.goto("/library");
    const form = ingredientForm(page);
    await form.getByLabel("Type").selectOption("yeast");
    await form.getByLabel("Attenuation").fill("120");
    await form.getByRole("button", { name: "Add ingredient" }).click();
    await expect(form.getByRole("alert")).toHaveText(/^Some entries need another look/);
    await expect(form.getByLabel("Name")).toBeFocused();
    await expect(form.getByText("Give it a name of 1 to 100 characters.")).toBeVisible();
    await expect(form.getByText("Attenuation must be above 0 and at most 100 %.")).toBeVisible();

    await form.getByLabel("Name").fill(unique("Bad yeast"));
    await form.getByRole("button", { name: "Add ingredient" }).click();
    await expect(form.getByLabel("Attenuation")).toBeFocused();
    await expect(form.getByLabel("Attenuation")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("row", { name: /Bad yeast/ })).toHaveCount(0);

    await form.getByLabel("Type").selectOption("fermentable");
    await form.getByLabel("Name").fill(unique("Dark malt"));
    await form.getByLabel("Sugar yield").fill("37");
    await form.getByLabel("Colour").fill("1183");
    await form.getByRole("button", { name: "Add ingredient" }).click();
    await expect(form.getByLabel("Colour")).toBeFocused();
    await expect(form.getByText("Colour must be between 0 and 1182 EBC.")).toBeVisible();

    await expect(page.getByText("Custom ingredients you create appear here.")).toBeVisible();
  });

  test("focuses the first invalid style field and flags a minimum above its maximum", async ({ page }) => {
    await signIn(page, "library-style-invalid");
    await page.goto("/library");
    await fillStyle(page, unique("Odd style"), { ibuMin: "50", ibuMax: "40", abvMax: "21" });
    await styleForm(page).getByRole("button", { name: "Add style" }).click();
    await expect(page.locator("#style-ibuMax")).toBeFocused();
    await expect(styleForm(page).getByText("The maximum must be at least the minimum.")).toBeVisible();
    await expect(styleForm(page).getByText("Alcohol by volume must be between 0.0 and 20.0 %.")).toBeVisible();
  });

  test("keeps focus on the right element after a failed save and a retry", async ({ page }) => {
    await signIn(page, "library-focus");
    await page.goto("/library");
    const form = ingredientForm(page);
    const name = unique("Retry hop");
    await form.getByLabel("Type").selectOption("hop");
    await form.getByLabel("Name").fill(name);
    await form.getByLabel("Alpha acid").fill("12");
    const submit = form.getByRole("button", { name: "Add ingredient" });

    await page.route("**/library", (route) =>
      isAction(route.request().method(), route.request().headers()) ? route.abort() : route.continue(),
    );
    await submit.click();
    await expect(form.getByRole("alert")).toHaveText(/^Couldn't save\./);
    await expect(form.getByRole("alert")).toBeFocused();
    await expect(form.getByLabel("Name")).toHaveValue(name);
    await expect(submit).toHaveText("Add ingredient");
    await expect(submit).toHaveAttribute("aria-disabled", "false");
    await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(0);

    await page.unroute("**/library");
    await submit.click();
    await expect(form.getByRole("status")).toHaveText(new RegExp(`^Added “${name}”`));
    await expect(form.getByRole("status")).toBeFocused();
    await expect(form.getByLabel("Name")).toHaveValue("");
    await expect(page.getByRole("row", { name: new RegExp(name) })).toHaveCount(1);
  });

  test("keeps focus on the style notice after a failed save", async ({ page }) => {
    await signIn(page, "library-style-focus");
    await page.goto("/library");
    await fillStyle(page, unique("Stub style"));
    await page.route("**/library", (route) =>
      isAction(route.request().method(), route.request().headers()) ? route.abort() : route.continue(),
    );
    await styleForm(page).getByRole("button", { name: "Add style" }).click();
    await expect(styleForm(page).getByRole("alert")).toHaveText(/^Couldn't save\./);
    await expect(styleForm(page).getByRole("alert")).toBeFocused();
    await expect(page.locator("#style-ogMin")).toHaveValue("1.044");
  });

  test("keeps the submit button focused and aria-disabled while saving", async ({ page }) => {
    await signIn(page, "library-busy");
    await page.goto("/library");
    const form = ingredientForm(page);
    await form.getByLabel("Type").selectOption("hop");
    await form.getByLabel("Name").fill(unique("Slow hop"));
    await form.getByLabel("Alpha acid").fill("9");
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/library", async (route) => {
      if (isAction(route.request().method(), route.request().headers())) await gate;
      await route.continue();
    });
    const submit = form.getByRole("button", { name: "Add ingredient" });
    await submit.focus();
    await submit.press("Enter");
    const adding = form.getByRole("button", { name: "Adding…" });
    await expect(adding).toBeFocused();
    await expect(adding).toHaveAttribute("aria-disabled", "true");
    await expect(form.locator("form")).toHaveAttribute("aria-busy", "true");
    release();
    await expect(form.getByRole("status")).toHaveText(/^Added /);
  });

  test("shows one message per style parameter on an empty submit, in a neutral notice", async ({ page }) => {
    await signIn(page, "library-empty-style");
    await page.goto("/library");
    await styleForm(page).getByRole("button", { name: "Add style" }).click();
    await expect(page.locator("#style-name")).toBeFocused();
    const alert = styleForm(page).getByRole("alert");
    await expect(alert).toHaveText(/^Some entries need another look/);
    const colour = await alert.evaluate((node) => getComputedStyle(node).color);
    const warn = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.color = "var(--warn)";
      document.body.append(probe);
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    });
    expect(colour).not.toBe(warn);
    await expect(styleForm(page).getByText("Enter a number.")).toHaveCount(5);
    await expect(styleForm(page).getByLabel("Original gravity minimum")).toHaveAttribute("aria-invalid", "true");
  });

  test("finds ingredients by type word and shows the typical-value marker on catalogue rows", async ({ page }) => {
    await signIn(page, "library-type");
    await page.goto("/library");
    await search(page, "yeast");
    await expect(page.getByRole("row", { name: /Clean American ale, dry/ })).toBeVisible();
    await expect(page.getByRole("row", { name: /Pilsner malt/ })).toHaveCount(0);
    await search(page, "hop");
    await expect(page.getByRole("row", { name: /Cascade/ })).toBeVisible();
    await expect(page.getByRole("row", { name: /Cascade/ })).toContainText("typical value");
  });

  test("fits a phone width with type and origin folded into the name cell", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await signIn(page, "library-phone");
    await page.goto("/library");
    const overflow = await page.evaluate(() => {
      const wrap = document.querySelector("table")!.parentElement!;
      return wrap.scrollWidth - wrap.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.getByRole("row", { name: /Pilsner malt/ })).toContainText("Fermentable · Catalogue");
    await expect(page.getByRole("columnheader", { name: "Origin" })).toBeHidden();
  });

  test("meets the 44 px target size on inputs and buttons", async ({ page }) => {
    await signIn(page, "library-size");
    await page.goto("/library");
    const controls = page.locator("input:not([type=checkbox]), select, button[type=submit]");
    const count = await controls.count();
    expect(count).toBeGreaterThan(10);
    for (let index = 0; index < count; index++) {
      const box = await controls.nth(index).boundingBox();
      expect(box!.height, `control ${index}`).toBeGreaterThanOrEqual(44);
    }
    const box = await ingredientForm(page).getByRole("checkbox").locator("xpath=..").boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });
});
