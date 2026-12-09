import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { calculateRecipe } from "../packages/brew-calc/src/index";
import { toEngineEquipment } from "../lib/equipment/body";
import { PRESET } from "../lib/equipment/preset";
import { sampleRecipe } from "../lib/equipment/preview";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;

const PRESET_TEXT = {
  batchSizeL: "23",
  lossesL: "0.2",
  boilOffLPerHour: "3.6",
  mashDeadSpaceL: "7",
  mashRatioLPerKg: "2.7",
  grainAbsorptionLPerKg: "1.043",
  efficiency: "79.4",
};

function preBoilFor(boilOff: number): string {
  const body = { ...PRESET, boilOffLPerHour: boilOff };
  return calculateRecipe(sampleRecipe(body), toEngineEquipment(body)).volumes.preBoilL.toFixed(2);
}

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

const field = (page: Page, name: string) => page.locator(`[data-field="${name}"]`);

test("redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/equipment");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("creates the preset profile once, then edits, saves and resets it", async ({ page }) => {
    await signIn(page, "equipment");
    await page.goto("/equipment");
    await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
    for (const [name, value] of Object.entries(PRESET_TEXT)) {
      await expect(page.locator(`#${name}`)).toHaveValue(value);
      await expect(field(page, name).getByText("preset", { exact: true })).toBeVisible();
    }
    await expect(page.getByTestId("preview-preboil")).toHaveText(`${preBoilFor(3.6)} L`);
    await expect(page.getByText("Based on the Brew Monk 30 L preset · no values changed")).toBeVisible();
    await expect(page.getByRole("region", { name: "Mash" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Boil and transfer" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Mash" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Boil and transfer" })).toBeVisible();
    await expect(page.getByText("Not saved yet")).toHaveCount(0);

    await page.reload();
    await expect(page.locator("#boilOffLPerHour")).toHaveValue("3.6");

    await page.locator("#boilOffLPerHour").fill("3.0");
    await expect(field(page, "boilOffLPerHour").getByText("changed", { exact: true })).toBeVisible();
    await expect(page.getByText("Based on the Brew Monk 30 L preset · 1 value changed")).toBeVisible();
    await expect(page.getByText("Not saved yet")).toBeVisible();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toHaveText(/^Saved\./);
    await expect(page.getByRole("status")).toBeFocused();
    await expect(page.getByText("Not saved yet")).toHaveCount(0);
    await expect(page.locator("#boilOffLPerHour")).toHaveValue("3.0");
    const lowered = preBoilFor(3.0);
    await expect(page.getByTestId("preview-preboil")).toHaveText(`${lowered} L`);
    expect(Number(preBoilFor(3.6)) - Number(lowered)).toBeCloseTo(0.6, 10);

    await page.reload();
    await expect(page.locator("#boilOffLPerHour")).toHaveValue("3");
    await expect(field(page, "boilOffLPerHour").getByText("changed", { exact: true })).toBeVisible();
    await expect(page.getByTestId("preview-preboil")).toHaveText(`${lowered} L`);

    await page.getByRole("button", { name: "Reset Boil-off to preset" }).click();
    await expect(page.locator("#boilOffLPerHour")).toHaveValue("3.6");
    await expect(page.locator("#boilOffLPerHour")).toBeFocused();
    await expect(field(page, "boilOffLPerHour").getByText("preset", { exact: true })).toBeVisible();

    await page.locator("#efficiency").fill("80");
    await page.locator("#lossesL").fill("1");
    await page.getByRole("button", { name: "Reset all to preset" }).click();
    await expect(page.locator('[aria-live="polite"]')).toHaveText("Form reset to the preset. Save to keep it.");
    for (const [name, value] of Object.entries(PRESET_TEXT)) {
      await expect(page.locator(`#${name}`)).toHaveValue(value);
    }
    await expect(page.getByText("changed", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reset all to preset" })).toBeFocused();

    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toHaveText(/^Saved\./);
    await page.reload();
    await expect(page.locator("#boilOffLPerHour")).toHaveValue("3.6");
    await expect(page.getByText("changed", { exact: true })).toHaveCount(0);
  });

  test("rejects out-of-range values inline, focuses the first one and writes nothing", async ({ page }) => {
    await signIn(page, "invalid");
    await page.goto("/equipment");
    await page.locator("#lossesL").fill("-1");
    await page.locator("#efficiency").fill("101");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Trub and chiller loss must be between 0 and 100 L.")).toBeVisible();
    await expect(page.getByText("Efficiency must be above 0 and at most 100 %.")).toBeVisible();
    await expect(page.locator("#efficiency")).toBeFocused();

    await page.locator("#lossesL").fill("abc");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Enter a number. Trub and chiller loss must be between 0 and 100 L.")).toBeVisible();

    await page.reload();
    await expect(page.locator("#lossesL")).toHaveValue("0.2");
    await expect(page.locator("#efficiency")).toHaveValue("79.4");
  });

  test("focuses the first invalid field in page order", async ({ page }) => {
    await signIn(page, "order");
    await page.goto("/equipment");
    await page.locator("#boilOffLPerHour").fill("-1");
    await page.locator("#efficiency").fill("101");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("#efficiency")).toBeFocused();
  });

  test("keeps focus on the right element after a failed save, a retry and a conflict", async ({ page, context }) => {
    await signIn(page, "focus");
    await page.goto("/equipment");
    const save = page.getByRole("button", { name: "Save" });

    await page.route("**/equipment", (route) =>
      route.request().method() === "POST" && route.request().headers()["next-action"]
        ? route.abort()
        : route.continue(),
    );
    await page.locator("#boilOffLPerHour").fill("3.2");
    await save.click();
    await expect(page.getByRole("status")).toHaveText(/^Couldn't save\./);
    await expect(page.getByRole("status")).toBeFocused();
    await expect(page.locator("#boilOffLPerHour")).toHaveValue("3.2");
    await expect(save).toBeEnabled();
    await expect(save).toHaveText("Save");
    await expect(save).toHaveAttribute("aria-disabled", "false");

    await page.unroute("**/equipment");
    await save.click();
    await expect(page.getByRole("status")).toHaveText(/^Saved\./);
    await expect(page.getByRole("status")).toBeFocused();

    const other = await context.newPage();
    await other.goto("/equipment");
    await other.locator("#lossesL").fill("0.3");
    await other.getByRole("button", { name: "Save" }).click();
    await expect(other.getByRole("status")).toHaveText(/^Saved\./);

    await page.locator("#lossesL").fill("0.4");
    await save.click();
    await expect(page.getByRole("status")).toHaveText(/^This profile was changed somewhere else\./);
    await expect(page.getByRole("status")).toBeFocused();
    await expect(page.locator("#lossesL")).toHaveValue("0.4");
    await page.getByRole("button", { name: "Reload" }).click();
    await expect(page.locator("#lossesL")).toHaveValue("0.3");
  });

  test("keeps the Save button focused while saving", async ({ page }) => {
    await signIn(page, "busy");
    await page.goto("/equipment");
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/equipment", async (route) => {
      if (route.request().method() === "POST" && route.request().headers()["next-action"]) await gate;
      await route.continue();
    });
    await page.locator("#boilOffLPerHour").fill("3.1");
    const save = page.getByRole("button", { name: "Save" });
    await save.focus();
    await save.press("Enter");
    const saving = page.getByRole("button", { name: "Saving…" });
    await expect(saving).toBeFocused();
    await expect(saving).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator("form")).toHaveAttribute("aria-busy", "true");
    release();
    await expect(page.getByRole("status")).toHaveText(/^Saved\./);
  });

  test("warns before leaving with unsaved changes and not otherwise", async ({ page }) => {
    const guarded = () =>
      page.evaluate(() => {
        const event = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      });
    await signIn(page, "dirty");
    await page.goto("/equipment");
    expect(await guarded()).toBe(false);
    await page.locator("#boilOffLPerHour").fill("3.3");
    await expect(page.getByText("Not saved yet")).toBeVisible();
    expect(await guarded()).toBe(true);
    await page.getByRole("button", { name: "Reset all to preset" }).click();
    await expect(page.getByText("Not saved yet")).toHaveCount(0);
    expect(await guarded()).toBe(false);
  });

  test("a new recipe creates the default profile and shows numbers without visiting Equipment", async ({ page, context }) => {
    await signIn(page, "first-recipe");
    const api = await serverClient(context);
    expect((await api.from("equipment_profile").select("id")).data).toEqual([]);

    await page.getByRole("button", { name: "New recipe" }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    await expect(page.getByText("Set up your equipment to see the numbers.")).toHaveCount(0);
    await expect(page.getByText("Add a fermentable and a yeast to see the numbers.")).toBeVisible();
    await page.locator("#fermentables-add").click();
    await page.locator("#fermentables-search").fill("pilsner");
    await page.keyboard.press("Enter");
    await page.keyboard.type("5");
    await page.keyboard.press("Tab");
    await page.locator("#yeasts-add").click();
    await page.locator("#yeasts-search").fill("a");
    await page.keyboard.press("Enter");
    for (const key of ["og", "ibu", "ebc"]) await expect(page.getByTestId(`number-${key}`)).not.toHaveText("–");
    const rows = await api.from("equipment_profile").select("name, preset_key");
    expect(rows.data).toEqual([{ name: "Brew Monk 30 L", preset_key: expect.any(String) }]);

    await page.goto("/equipment");
    await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
    await expect(page.getByText("Based on the Brew Monk 30 L preset · no values changed")).toBeVisible();
    expect((await api.from("equipment_profile").select("id")).data).toHaveLength(1);
  });

  test("a recipe started from a starter creates the default profile and shows numbers", async ({ page, context }) => {
    await signIn(page, "first-starter");
    const api = await serverClient(context);
    await page.goto("/starters/citra-pale-ale");
    await page.getByRole("button", { name: "Start from this" }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    for (const key of ["og", "ibu", "ebc"]) await expect(page.getByTestId(`number-${key}`)).not.toHaveText("–");
    await expect(page.getByText("Set up your equipment to see the numbers.")).toHaveCount(0);
    expect((await api.from("equipment_profile").select("id")).data).toHaveLength(1);
  });
});
