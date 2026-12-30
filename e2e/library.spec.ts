import { createClient } from "@supabase/supabase-js";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { newRecipeBody, type RecipeBody } from "../lib/recipe/body";
import { enterEditing, isNewLook, openLine } from "./editing";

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

async function addHop(page: Page, name: string) {
  const form = ingredientForm(page);
  await form.getByLabel("Type").selectOption("hop");
  await form.getByLabel("Name").fill(name);
  await form.getByLabel("Alpha acid").fill("12");
  await form.getByRole("button", { name: "Add ingredient" }).click();
  await expect(form.getByRole("status")).toHaveText(`Added “${name}” to your ingredients.`);
}

async function addStyle(page: Page, name: string) {
  await fillStyle(page, name);
  await styleForm(page).getByRole("button", { name: "Add style" }).click();
  await expect(styleForm(page).getByRole("status")).toHaveText(`Added “${name}” to your styles.`);
}

// The new look lists results instead of tabulating them, and keeps the create forms and row actions one tap away.
async function openLibrary(page: Page) {
  await page.goto("/library");
  if (!isNewLook()) return;
  await page.waitForLoadState("networkidle");
  for (const kind of ["ingredient", "style"]) {
    const opener = page.getByRole("button", { name: `New ${kind}`, exact: true });
    if ((await opener.getAttribute("aria-expanded")) === "false") await opener.click();
  }
}

const resultRow = (page: Page, name: RegExp) =>
  isNewLook()
    ? page.getByRole("region", { name: "Results" }).getByRole("listitem").filter({ hasText: name })
    : page.getByRole("row", { name });

async function showActions(page: Page, name: string) {
  if (!isNewLook()) return;
  const toggle = page
    .getByRole("region", { name: "Results" })
    .getByRole("listitem")
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator("button[aria-expanded]");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
}

const editRegion = (page: Page, kind: "ingredient" | "style") => page.getByRole("region", { name: `Edit ${kind}` });
const rowButton = (page: Page, action: "Edit" | "Delete", name: string) =>
  page.getByRole("button", { name: `${action} ${name}`, exact: true });
const ownRow = (page: Page, name: string) => resultRow(page, new RegExp(name));
const status = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });

async function confirmDelete(page: Page, name: string) {
  await showActions(page, name);
  await rowButton(page, "Delete", name).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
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
    await openLibrary(page);
    await expect(page.getByRole("heading", { name: "Library", level: 1 })).toBeVisible();
    await expect(page.getByText("Custom ingredients you create appear here.")).toBeVisible();
    await expect(resultRow(page, /Pilsner malt/)).toBeVisible();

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
    const row = resultRow(page, new RegExp(name));
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Fermentable");
    await expect(row).toContainText("36 PPG");
    await expect(row).toContainText("39.4 EBC");
    await expect(row).toContainText("20.0 °L");
    await expect(row).toContainText("Yours");

    await page.reload();
    await search(page, name);
    await expect(resultRow(page, new RegExp(name))).toHaveCount(1);

    const context = await browser.newContext();
    const other = await context.newPage();
    await signIn(other, "library-b");
    await openLibrary(other);
    await search(other, name);
    await expect(other.getByText(`Nothing matches “${name}”. Check the spelling, or try another word.`)).toBeVisible();
    await expect(resultRow(other, new RegExp(name))).toHaveCount(0);
    await search(other, "Pilsner");
    await expect(resultRow(other, /Pilsner malt/)).toBeVisible();
    await context.close();
  });

  test("creates a style and shows it in the results", async ({ page }) => {
    await signIn(page, "library-style");
    await openLibrary(page);
    const name = unique("House pale");
    await fillStyle(page, name);
    await styleForm(page).getByRole("button", { name: "Add style" }).click();
    await expect(styleForm(page).getByRole("status")).toHaveText(new RegExp(`^Added “${name}”`));
    await expect(styleForm(page).getByRole("status")).toBeFocused();
    await search(page, name);
    const row = resultRow(page, new RegExp(name));
    await expect(row).toContainText("Style");
    await expect(row).toContainText("OG 1.044–1.056 · IBU 20–40");
    await expect(row).toContainText("5.9–13.8 EBC");
    await page.reload();
    await search(page, name);
    await expect(resultRow(page, new RegExp(name))).toHaveCount(1);
  });

  test("rejects out-of-range values inline, focuses the first invalid field in order and writes nothing", async ({ page }) => {
    await signIn(page, "library-invalid");
    await openLibrary(page);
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
    await expect(resultRow(page, /Bad yeast/)).toHaveCount(0);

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
    await openLibrary(page);
    await fillStyle(page, unique("Odd style"), { ibuMin: "50", ibuMax: "40", abvMax: "21" });
    await styleForm(page).getByRole("button", { name: "Add style" }).click();
    await expect(page.locator("#style-ibuMax")).toBeFocused();
    await expect(styleForm(page).getByText("The maximum must be at least the minimum.")).toBeVisible();
    await expect(styleForm(page).getByText("Alcohol by volume must be between 0.0 and 20.0 %.")).toBeVisible();
  });

  test("keeps focus on the right element after a failed save and a retry", async ({ page }) => {
    await signIn(page, "library-focus");
    await openLibrary(page);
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
    await expect(resultRow(page, new RegExp(name))).toHaveCount(0);

    await page.unroute("**/library");
    await submit.click();
    await expect(form.getByRole("status")).toHaveText(new RegExp(`^Added “${name}”`));
    await expect(form.getByRole("status")).toBeFocused();
    await expect(form.getByLabel("Name")).toHaveValue("");
    await expect(resultRow(page, new RegExp(name))).toHaveCount(1);
  });

  test("keeps focus on the style notice after a failed save", async ({ page }) => {
    await signIn(page, "library-style-focus");
    await openLibrary(page);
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
    await openLibrary(page);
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
    await openLibrary(page);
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
    await openLibrary(page);
    await search(page, "yeast");
    await expect(resultRow(page, /Clean American ale, dry/)).toBeVisible();
    await expect(resultRow(page, /Pilsner malt/)).toHaveCount(0);
    await search(page, "hop");
    await expect(resultRow(page, /Cascade/)).toBeVisible();
    await expect(resultRow(page, /Cascade/)).toContainText("typical value");
  });

  test("fits a phone width with type and origin folded into the name cell", async ({ page }) => {
    test.skip(isNewLook(), "v1 table; the new look describe checks the list at 360 and 393 px");
    await page.setViewportSize({ width: 390, height: 800 });
    await signIn(page, "library-phone");
    await openLibrary(page);
    const overflow = await page.evaluate(() => {
      const wrap = document.querySelector("table")!.parentElement!;
      return wrap.scrollWidth - wrap.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(resultRow(page, /Pilsner malt/)).toContainText("Fermentable · Catalogue");
    await expect(page.getByRole("columnheader", { name: "Origin" })).toBeHidden();
  });

  test("meets the 44 px target size on inputs and buttons", async ({ page }) => {
    await signIn(page, "library-size");
    await openLibrary(page);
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

  test("renames and changes an ingredient and a style in place, twice", async ({ page }) => {
    await signIn(page, "library-edit");
    await openLibrary(page);
    const hop = unique("Edit hop");
    const style = unique("Edit style");
    await addHop(page, hop);
    await addStyle(page, style);

    await showActions(page, hop);
    await rowButton(page, "Edit", hop).click();
    const hopEdit = editRegion(page, "ingredient");
    await expect(hopEdit.getByLabel("Name")).toBeFocused();
    await hopEdit.getByLabel("Name").fill(`${hop} renamed`);
    await hopEdit.getByLabel("Alpha acid").fill("7.5");
    await hopEdit.getByRole("button", { name: "Save changes" }).click();
    await expect(status(page, `Saved changes to “${hop} renamed”.`)).toBeFocused();
    await expect(hopEdit).toHaveCount(0);
    await expect(ownRow(page, `${hop} renamed`)).toContainText("α 7.5 %");

    await showActions(page, `${hop} renamed`);
    await rowButton(page, "Edit", `${hop} renamed`).click();
    await hopEdit.getByLabel("Alpha acid").fill("8.5");
    await hopEdit.getByRole("button", { name: "Save changes" }).click();
    await expect(status(page, "Saved changes to")).toBeFocused();
    await expect(ownRow(page, `${hop} renamed`)).toContainText("α 8.5 %");

    await showActions(page, style);
    await rowButton(page, "Edit", style).click();
    const styleEdit = editRegion(page, "style");
    await styleEdit.getByLabel("Name").fill(`${style} renamed`);
    await styleEdit.getByLabel("Bitterness maximum").fill("55");
    await styleEdit.getByRole("button", { name: "Save changes" }).click();
    await expect(status(page, `Saved changes to “${style} renamed”.`)).toBeFocused();
    await expect(ownRow(page, `${style} renamed`)).toContainText("IBU 20–55");

    await showActions(page, `${style} renamed`);
    await rowButton(page, "Edit", `${style} renamed`).click();
    await styleEdit.getByLabel("Bitterness maximum").fill("60");
    await styleEdit.getByRole("button", { name: "Save changes" }).click();
    await expect(status(page, "Saved changes to")).toBeFocused();

    await page.reload();
    await expect(ownRow(page, `${hop} renamed`)).toContainText("α 8.5 %");
    await expect(ownRow(page, `${style} renamed`)).toContainText("IBU 20–60");
  });

  test("opens a delete dialog with Cancel focused and closes it without a request", async ({ page }) => {
    await signIn(page, "library-dialog");
    await openLibrary(page);
    const hop = unique("Keep hop");
    const style = unique("Keep style");
    await addHop(page, hop);
    await addStyle(page, style);
    let requests = 0;
    page.on("request", (request) => {
      if (isAction(request.method(), request.headers())) requests += 1;
    });
    const dialog = page.getByRole("dialog");
    for (const [name, warning] of [
      [hop, "Recipes already using it keep their values."],
      [style, "Recipes using it will show no style."],
    ]) {
      await showActions(page, name);
      await rowButton(page, "Delete", name).click();
      await expect(dialog).toHaveAccessibleName(`Delete “${name}”?`);
      await expect(dialog).toContainText(warning);
      await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(rowButton(page, "Delete", name)).toBeFocused();

      await page.keyboard.press("Enter");
      await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(rowButton(page, "Delete", name)).toBeFocused();
    }
    expect(requests).toBe(0);
  });

  test("deletes rows, announces it once and keeps them gone", async ({ page }) => {
    await signIn(page, "library-delete");
    await openLibrary(page);
    const hop = unique("Gone hop");
    const style = unique("Gone style");
    await addHop(page, hop);
    await addStyle(page, style);
    for (const name of [hop, style]) {
      await confirmDelete(page, name);
      await expect(status(page, `Deleted “${name}”.`)).toHaveCount(1);
      await expect(status(page, `Deleted “${name}”.`)).toBeFocused();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(ownRow(page, name)).toHaveCount(0);
    }
    await page.reload();
    await expect(resultRow(page, /Pilsner malt/)).toBeVisible();
    await expect(ownRow(page, hop)).toHaveCount(0);
    await expect(ownRow(page, style)).toHaveCount(0);
  });

  test("discards an edit on Cancel and Escape and keeps the create form's input", async ({ page }) => {
    await signIn(page, "library-cancel");
    await openLibrary(page);
    const hop = unique("Stay hop");
    const style = unique("Stay style");
    await addHop(page, hop);
    await addStyle(page, style);
    await ingredientForm(page).getByLabel("Name").fill("Half typed");
    await page.locator("#style-name").fill("Half styled");

    for (const [name, kind] of [
      [hop, "ingredient"],
      [style, "style"],
    ] as const) {
      const form = editRegion(page, kind);
      await showActions(page, name);
      await rowButton(page, "Edit", name).click();
      await form.getByLabel("Name").fill("Changed");
      await form.getByRole("button", { name: "Cancel" }).click();
      await expect(form).toHaveCount(0);
      await expect(rowButton(page, "Edit", name)).toBeFocused();

      await page.keyboard.press("Enter");
      await expect(form.getByLabel("Name")).toHaveValue(name);
      await form.getByLabel("Name").fill("Changed");
      await page.keyboard.press("Escape");
      await expect(form).toHaveCount(0);
      await expect(rowButton(page, "Edit", name)).toBeFocused();
      await expect(ownRow(page, name)).toHaveCount(1);
    }
    await expect(ingredientForm(page).getByLabel("Name")).toHaveValue("Half typed");
    await expect(page.locator("#style-name")).toHaveValue("Half styled");
  });

  test("keeps values and the dialog after a failed save and delete, and succeeds on retry", async ({ page }) => {
    await signIn(page, "library-retry");
    await openLibrary(page);
    const hop = unique("Offline hop");
    await addHop(page, hop);
    const abort = () =>
      page.route("**/library", (route) =>
        isAction(route.request().method(), route.request().headers()) ? route.abort() : route.continue(),
      );

    await showActions(page, hop);
    await rowButton(page, "Edit", hop).click();
    const form = editRegion(page, "ingredient");
    await form.getByLabel("Alpha acid").fill("5");
    await abort();
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(form.getByRole("alert")).toHaveText(/^Couldn't save\./);
    await expect(form.getByLabel("Alpha acid")).toHaveValue("5");
    await expect(status(page, "Saved changes")).toHaveCount(0);
    await page.unroute("**/library");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(status(page, "Saved changes")).toBeFocused();
    await expect(ownRow(page, hop)).toContainText("α 5.0 %");

    await abort();
    await confirmDelete(page, hop);
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("alert")).toHaveText(/^Couldn't save\./);
    await expect(ownRow(page, hop)).toHaveCount(1);
    await page.unroute("**/library");
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(status(page, `Deleted “${hop}”.`)).toBeFocused();
    await expect(ownRow(page, hop)).toHaveCount(0);
  });

  test("says a row deleted in another tab was changed elsewhere", async ({ page, context }) => {
    await signIn(page, "library-stale");
    await openLibrary(page);
    const hop = unique("Stale hop");
    await addHop(page, hop);
    const other = await context.newPage();
    await openLibrary(other);
    await confirmDelete(other, hop);
    await expect(status(other, `Deleted “${hop}”.`)).toBeVisible();

    const changed = "This item was changed or removed elsewhere. Reload the page to see the latest.";
    await showActions(page, hop);
    await rowButton(page, "Edit", hop).click();
    const form = editRegion(page, "ingredient");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(form.getByRole("alert")).toHaveText(changed);
    await expect(status(page, "Saved changes")).toHaveCount(0);

    await confirmDelete(page, hop);
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("alert")).toHaveText(changed);
    await expect(status(page, "Deleted")).toHaveCount(0);
  });

  test("leaves a recipe's copied hop line and drops a deleted style and ingredient from the recipe editor", async ({ page, context }) => {
    await signIn(page, "library-recipe");
    await openLibrary(page);
    const hop = unique("Recipe hop");
    const style = unique("Recipe style");
    await addHop(page, hop);
    await addStyle(page, style);

    const api = await serverClient(context);
    const hopId = (await api.from("custom_ingredient").select("id").single()).data!.id as string;
    const styleId = (await api.from("style").select("id").single()).data!.id as string;
    await page.goto("/equipment");
    await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
    const equipmentId = (await api.from("equipment_profile").select("id").single()).data!.id as string;
    const body: RecipeBody = {
      ...newRecipeBody("Library ale"),
      equipmentProfileId: equipmentId,
      styleId,
      hops: [{ id: "h1", name: hop, ref: { kind: "custom", id: hopId }, form: "pellet", massG: 20, alphaAcidPercent: 12, use: "boil", timeMin: 60, temperatureC: null }],
    };
    const recipeId = crypto.randomUUID();
    const created = await api
      .from("recipe")
      .insert({ id: recipeId, name: body.name, schema_version: 1, equipment_profile_id: equipmentId, style_id: styleId, body });
    expect(created.error).toBeNull();
    await page.goto(`/recipes/${recipeId}`);
    await enterEditing(page);
    await expect(page.locator("#recipe-style")).toHaveValue(styleId);

    await openLibrary(page);
    await confirmDelete(page, hop);
    await expect(status(page, `Deleted “${hop}”.`)).toBeVisible();
    await confirmDelete(page, style);
    await expect(status(page, `Deleted “${style}”.`)).toBeVisible();

    await page.goto(`/recipes/${recipeId}`);
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    const line = page.locator('[data-line-id="h1"]');
    await expect(line).toContainText(hop);
    await openLine(line);
    await expect(line).toContainText("α 12.0 %");
    await expect(page.locator("#h1-mass")).toHaveValue("20");
    await expect(page.locator("#recipe-style")).toHaveValue("");
    await expect(page.locator("#recipe-style option:checked")).toHaveText("Other");
    await expect(page.locator("#recipe-style option", { hasText: style })).toHaveCount(0);
    await page.getByRole("button", { name: "Add a hop" }).click();
    await page.getByRole("searchbox").fill(hop);
    await expect(page.getByText("Nothing matches. Try another word.")).toBeVisible();
    const stored = await api.from("recipe").select("style_id, body").eq("id", recipeId).single();
    expect(stored.data).toEqual({ style_id: styleId, body });
  });

  test("keeps a long own name inside a phone width with 44 px row buttons", async ({ page }) => {
    test.skip(isNewLook(), "v1 table; the new look describe checks a long own name and 44 px row buttons at 360 and 393 px");
    await page.setViewportSize({ width: 390, height: 800 });
    await signIn(page, "library-long");
    await openLibrary(page);
    const name = unique("Averyveryveryveryveryverylongunbrokenhopnamefromthebackyard");
    await addHop(page, name);
    await addStyle(page, unique("A long house style name that wraps over several lines on a phone"));
    const overflow = await page.evaluate(() => {
      const wrap = document.querySelector("table")!.parentElement!;
      return { table: wrap.scrollWidth - wrap.clientWidth, page: document.documentElement.scrollWidth };
    });
    expect(overflow.table).toBeLessThanOrEqual(0);
    expect(overflow.page).toBeLessThanOrEqual(390);
    const buttons = page.locator("table button");
    await expect(buttons).toHaveCount(4);
    for (const button of await buttons.all()) {
      const box = await button.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
    }
  });

  test.describe("new look", () => {
    test.use({ viewport: { width: 393, height: 852 } });

    test.beforeEach(async ({ context, baseURL }) => {
      await context.addCookies([{ name: "ui", value: "2", url: baseURL }]);
    });

    const rows = (page: Page) => page.getByRole("region", { name: "Results" }).getByRole("listitem");
    const listRow = (page: Page, name: string) => rows(page).filter({ has: page.getByText(name, { exact: true }) });
    const toggle = (page: Page, name: string) => listRow(page, name).locator("button[aria-expanded]");
    const opener = (page: Page, form: "ingredient" | "style") => page.getByRole("button", { name: `New ${form}`, exact: true });

    async function open(page: Page, tag: string) {
      await signIn(page, tag);
      await page.goto("/library");
      await page.waitForLoadState("networkidle");
    }

    async function addOwnHop(page: Page, name: string) {
      if ((await opener(page, "ingredient").getAttribute("aria-expanded")) === "false") await opener(page, "ingredient").click();
      await addHop(page, name);
    }

    test("shows search and the first row, fits 360 and 393 px and keeps 44 px targets", async ({ page }) => {
      await open(page, "library-v2-fit");
      await expect(page.getByLabel("Search the library")).toBeInViewport();
      await expect(rows(page).first()).toBeInViewport();
      const long = unique("Averyveryveryveryveryverylongunbrokenhopnamefromthebackyard");
      await addOwnHop(page, long);
      await toggle(page, long).click();
      for (const width of [393, 360]) {
        await page.setViewportSize({ width, height: 852 });
        for (const form of ["ingredient", "style"] as const) {
          if ((await opener(page, form).getAttribute("aria-expanded")) === "false") await opener(page, form).click();
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}`).toBeLessThanOrEqual(width);
        const targets = [opener(page, "ingredient"), opener(page, "style"), ...(await rows(page).getByRole("button").all())];
        for (const target of targets) {
          if (!(await target.isVisible())) continue;
          expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        }
      }
    });

    test("filters by search and opens a row by tap and by Enter", async ({ page }) => {
      await open(page, "library-v2-search");
      const search = page.getByLabel("Search the library");
      await search.fill("Cascade");
      await expect(listRow(page, "Cascade")).toHaveCount(1);
      await expect(listRow(page, "Pilsner malt")).toHaveCount(0);
      await search.fill("zzzz");
      await expect(page.getByText("Nothing matches “zzzz”. Check the spelling, or try another word.")).toBeVisible();
      await expect(rows(page)).toHaveCount(0);

      await search.fill("Cascade");
      const button = toggle(page, "Cascade");
      const detail = listRow(page, "Cascade").getByText("typical value");
      await expect(detail).toBeHidden();
      await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await expect(detail).toBeVisible();
      await button.click();
      await expect(detail).toBeHidden();
      await button.press("Enter");
      await expect(detail).toBeVisible();
      await button.press("Enter");
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await expect(detail).toBeHidden();
    });

    test("opens each create form on its Name field and adds an item to the list", async ({ page }) => {
      await open(page, "library-v2-add");
      const hop = unique("New hop");
      const style = unique("New style");

      await expect(ingredientForm(page)).toBeHidden();
      await opener(page, "ingredient").click();
      await expect(ingredientForm(page).getByLabel("Name")).toBeFocused();
      await ingredientForm(page).getByLabel("Name").fill("Half typed");
      await opener(page, "ingredient").click();
      await expect(ingredientForm(page)).toBeHidden();
      await opener(page, "ingredient").click();
      await expect(ingredientForm(page).getByLabel("Name")).toHaveValue("Half typed");
      await addHop(page, hop);
      await expect(ingredientForm(page).getByRole("status")).toBeFocused();
      await expect(listRow(page, hop)).toHaveCount(1);

      await opener(page, "style").click();
      await expect(styleForm(page).getByLabel("Name")).toBeFocused();
      await addStyle(page, style);
      await expect(styleForm(page).getByRole("status")).toBeFocused();
      await expect(listRow(page, style)).toContainText("OG 1.044–1.056");
    });

    test("saves an edit from a row's detail and returns focus on Cancel", async ({ page }) => {
      await open(page, "library-v2-edit");
      const hop = unique("Edit hop");
      await addOwnHop(page, hop);
      await toggle(page, hop).click();
      await rowButton(page, "Edit", hop).click();
      const form = editRegion(page, "ingredient");
      await expect(form.getByLabel("Name")).toBeFocused();
      await form.getByRole("button", { name: "Cancel" }).click();
      await expect(rowButton(page, "Edit", hop)).toBeFocused();

      await page.keyboard.press("Enter");
      await toggle(page, hop).click();
      await form.getByRole("button", { name: "Cancel" }).click();
      await expect(rowButton(page, "Edit", hop)).toBeFocused();

      await page.keyboard.press("Enter");
      await form.getByLabel("Alpha acid").fill("7.5");
      await form.getByRole("button", { name: "Save changes" }).click();
      await expect(status(page, `Saved changes to “${hop}”.`)).toBeFocused();
      await expect(listRow(page, hop)).toContainText("α 7.5 %");
    });

    test("deletes from a row's detail after a failure and a cancel", async ({ page }) => {
      await open(page, "library-v2-delete");
      const hop = unique("Gone hop");
      await addOwnHop(page, hop);
      await toggle(page, hop).click();
      await page.route("**/library", (route) =>
        isAction(route.request().method(), route.request().headers()) ? route.abort() : route.continue(),
      );
      await confirmDelete(page, hop);
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("alert")).toHaveText(/^Couldn't save\./);
      await expect(listRow(page, hop)).toHaveCount(1);
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await expect(rowButton(page, "Delete", hop)).toBeFocused();

      await page.unroute("**/library");
      await confirmDelete(page, hop);
      await expect(status(page, `Deleted “${hop}”.`)).toBeFocused();
      await expect(listRow(page, hop)).toHaveCount(0);
    });

    test("keeps the create form and delete dialog white with ink text in the dark theme", async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: "theme", value: "dark", url: baseURL }]);
      await open(page, "library-v2-dark");
      const white = { background: "rgb(255, 255, 255)", colour: "rgb(10, 6, 1)" };
      const colours = (node: Element) => ({ background: getComputedStyle(node).backgroundColor, colour: getComputedStyle(node).color });

      await opener(page, "ingredient").click();
      expect(await ingredientForm(page).evaluate(colours)).toEqual(white);
      expect(await ingredientForm(page).getByLabel("Name").evaluate(colours)).toEqual(white);

      const hop = unique("Dark hop");
      await addHop(page, hop);
      await toggle(page, hop).click();
      await rowButton(page, "Delete", hop).click();
      expect(await page.getByRole("dialog").evaluate(colours)).toEqual(white);
    });
  });
});

test.describe("typical styles", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");
  test("choosing a typical style in the recipe editor adds it to the library and keeps it on the recipe", async ({ page }) => {
    await signIn(page, "typical-style");
    await page.getByRole("button", { name: "New recipe" }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    await enterEditing(page);
    const select = page.locator("#recipe-style");
    await select.selectOption({ label: "Irish dry stout" });
    await expect(select.locator("option:checked")).toHaveText("Irish dry stout");
    await expect(select).not.toHaveValue(/^typical:/);
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
    await page.reload();
    await enterEditing(page);
    await expect(page.locator("#recipe-style option:checked")).toHaveText("Irish dry stout");
    await expect(page.locator("#recipe-style option", { hasText: "Irish dry stout" })).toHaveCount(1);
  });
});
