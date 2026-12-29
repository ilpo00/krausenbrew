import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { calculateRecipe } from "../packages/brew-calc/src/index";
import { toEngineEquipment } from "../lib/equipment/body";
import { PRESET } from "../lib/equipment/preset";
import { sampleRecipe } from "../lib/equipment/preview";
import { enterEditing, isNewLook } from "./editing";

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
  maxPreBoilL: "30",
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

// The new look keeps the mash and boil fields in disclosures.
async function openDisclosures(page: Page) {
  if (!isNewLook()) return;
  for (const title of ["Mash", "Boil and transfer"]) {
    const toggle = page.getByRole("button", { name: new RegExp(`^${title} \\d`) });
    if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
  }
}

test("redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/equipment");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("creates the preset profile once, then edits, saves and resets it", async ({ page, context }) => {
    await signIn(page, "equipment");
    const api = await serverClient(context);
    expect((await api.from("equipment_profile").select("id")).data).toEqual([]);
    await page.getByRole("button", { name: "New recipe" }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    await enterEditing(page);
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
    expect((await api.from("equipment_profile").select("name")).data).toEqual([{ name: "Brew Monk 30 L" }]);

    await page.goto("/equipment");
    await openDisclosures(page);
    await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
    for (const [name, value] of Object.entries(PRESET_TEXT)) {
      await expect(page.locator(`#${name}`)).toHaveValue(value);
      await expect(field(page, name).getByText("preset", { exact: true })).toBeVisible();
    }
    await expect(page.getByTestId("preview-preboil")).toHaveText(`${preBoilFor(3.6)} L`);
    await expect(page.getByText("Based on the Brew Monk 30 L preset · no values changed")).toBeVisible();
    for (const title of ["Mash", "Boil and transfer"]) {
      if (isNewLook()) {
        await expect(page.getByRole("button", { name: new RegExp(`^${title} \\d`) })).toHaveAttribute("aria-expanded", "true");
        continue;
      }
      await expect(page.getByRole("region", { name: title })).toBeVisible();
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
    }
    await expect(page.getByText("Not saved yet")).toHaveCount(0);
    expect((await api.from("equipment_profile").select("id")).data).toHaveLength(1);

    await page.reload();
    await openDisclosures(page);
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
    await openDisclosures(page);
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
    await openDisclosures(page);
    await expect(page.locator("#boilOffLPerHour")).toHaveValue("3.6");
    await expect(page.getByText("changed", { exact: true })).toHaveCount(0);
  });

  test("rejects out-of-range values inline, focuses the first one and writes nothing", async ({ page }) => {
    await signIn(page, "invalid");
    await page.goto("/equipment");
    await openDisclosures(page);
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
    await openDisclosures(page);
    await expect(page.locator("#lossesL")).toHaveValue("0.2");
    await expect(page.locator("#efficiency")).toHaveValue("79.4");
  });

  test("focuses the first invalid field in page order", async ({ page }) => {
    await signIn(page, "order");
    await page.goto("/equipment");
    await openDisclosures(page);
    await page.locator("#boilOffLPerHour").fill("-1");
    await page.locator("#efficiency").fill("101");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("#efficiency")).toBeFocused();
  });

  test("keeps focus on the right element after a failed save, a retry and a conflict", async ({ page, context }) => {
    await signIn(page, "focus");
    await page.goto("/equipment");
    await openDisclosures(page);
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
    await openDisclosures(other);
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
    await openDisclosures(page);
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
    await openDisclosures(page);
    expect(await guarded()).toBe(false);
    await page.locator("#boilOffLPerHour").fill("3.3");
    await expect(page.getByText("Not saved yet")).toBeVisible();
    expect(await guarded()).toBe(true);
    await page.getByRole("button", { name: "Reset all to preset" }).click();
    await expect(page.getByText("Not saved yet")).toHaveCount(0);
    expect(await guarded()).toBe(false);
  });
});

test.describe("new look", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");
  test.use({ viewport: { width: 393, height: 852 } });

  const toggle = (page: Page, title: "Mash" | "Boil and transfer") =>
    page.getByRole("button", { name: new RegExp(`^${title} \\d`) });
  const save = (page: Page) => page.getByRole("button", { name: "Save", exact: true });
  const hiddenFields = ["mashDeadSpaceL", "mashRatioLPerKg", "grainAbsorptionLPerKg", "lossesL", "boilOffLPerHour"];
  const fits = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

  async function newLook(page: Page, context: BrowserContext, baseURL: string, tag: string) {
    await signIn(page, tag);
    await context.addCookies([{ name: "ui", value: "2", url: baseURL }]);
    await page.goto("/equipment");
  }

  test("fits the essentials and the preview on the first screen", async ({ page, context, baseURL }) => {
    await newLook(page, context, baseURL!, "equipment-v2-first");
    for (const target of [
      page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 }),
      page.locator("#batchSizeL"),
      page.locator("#efficiency"),
      save(page),
      page.getByTestId("preview-preboil"),
      page.getByTestId("preview-mash"),
      page.getByTestId("preview-sparge"),
    ]) {
      await expect(target).toBeInViewport({ ratio: 1 });
    }
    for (const name of hiddenFields) await expect(page.locator(`#${name}`)).toBeHidden();
    await toggle(page, "Mash").click();
    await expect(toggle(page, "Mash")).toHaveAttribute("aria-expanded", "true");
    for (const name of hiddenFields.slice(0, 3)) await expect(page.locator(`#${name}`)).toBeVisible();
    await expect(page.locator("#lossesL")).toBeHidden();
    await toggle(page, "Boil and transfer").click();
    for (const name of hiddenFields) await expect(page.locator(`#${name}`)).toBeVisible();
  });

  test("saves a value edited in a disclosure and counts it when closed", async ({ page, context, baseURL }) => {
    await newLook(page, context, baseURL!, "equipment-v2-save");
    const mash = page.getByTestId("preview-mash");
    const before = await mash.textContent();
    await toggle(page, "Mash").click();
    await page.locator("#mashRatioLPerKg").fill("3");
    await save(page).click();
    await expect(page.getByRole("status")).toHaveText(/^Saved\./);
    await expect(page.getByRole("status")).toBeFocused();
    await expect(mash).not.toHaveText(before!);
    const after = await mash.textContent();

    await page.reload();
    await expect(toggle(page, "Mash")).toHaveAttribute("aria-expanded", "false");
    await expect(toggle(page, "Mash")).toHaveAccessibleName("Mash 1 changed");
    await expect(toggle(page, "Boil and transfer")).toHaveAccessibleName("Boil and transfer 3 values");
    await expect(page.locator("#mashRatioLPerKg")).toHaveValue("3");
    await expect(mash).toHaveText(after!);
  });

  test("opens the disclosures with errors and focuses the first in page order", async ({ page, context, baseURL }) => {
    await newLook(page, context, baseURL!, "equipment-v2-invalid");
    const enterInClosed = async (values: Record<string, string>) => {
      await toggle(page, "Mash").click();
      await toggle(page, "Boil and transfer").click();
      for (const [name, value] of Object.entries(values)) await page.locator(`#${name}`).fill(value);
      await toggle(page, "Mash").click();
      await toggle(page, "Boil and transfer").click();
    };

    await enterInClosed({ mashRatioLPerKg: "0", lossesL: "-1" });
    await save(page).click();
    await expect(toggle(page, "Mash")).toHaveAttribute("aria-expanded", "true");
    await expect(toggle(page, "Boil and transfer")).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText("Mash thickness must be above 0 and at most 20 L/kg.")).toBeVisible();
    await expect(page.getByText("Trub and chiller loss must be between 0 and 100 L.")).toBeVisible();
    await expect(page.locator("#mashRatioLPerKg")).toBeFocused();

    await page.locator("#batchSizeL").fill("0");
    await page.locator("#efficiency").fill("101");
    await save(page).click();
    await expect(page.locator("#batchSizeL")).toBeFocused();
  });

  test("resets one field or all and drops Saved on the next edit", async ({ page, context, baseURL }) => {
    await newLook(page, context, baseURL!, "equipment-v2-reset");
    await toggle(page, "Boil and transfer").click();
    await page.locator("#boilOffLPerHour").fill("3");
    await page.getByRole("button", { name: "Reset Boil-off to preset" }).click();
    await expect(page.locator("#boilOffLPerHour")).toHaveValue("3.6");
    await expect(page.locator("#boilOffLPerHour")).toBeFocused();

    await page.locator("#boilOffLPerHour").fill("3.1");
    await page.locator("#efficiency").fill("80");
    const resetAll = page.getByRole("button", { name: "Reset all to preset" });
    await resetAll.click();
    await expect(page.locator("#boilOffLPerHour")).toHaveValue("3.6");
    await expect(page.locator("#efficiency")).toHaveValue("79.4");
    await expect(resetAll).toBeFocused();

    await save(page).click();
    await expect(page.getByRole("status")).toHaveText(/^Saved\./);
    await page.locator("#efficiency").fill("80");
    await expect(page.getByRole("status")).toHaveCount(0);
  });

  test("shows a conflict and reloads the stored values", async ({ page, context, baseURL }) => {
    await newLook(page, context, baseURL!, "equipment-v2-conflict");
    const other = await context.newPage();
    await other.goto("/equipment");
    await other.locator("#efficiency").fill("75");
    await save(other).click();
    await expect(other.getByRole("status")).toHaveText(/^Saved\./);

    await page.locator("#efficiency").fill("70");
    await save(page).click();
    await expect(page.getByRole("status")).toHaveText(/^This profile was changed somewhere else\./);
    await expect(page.getByRole("status")).toBeFocused();
    await page.getByRole("button", { name: "Reload" }).click();
    await expect(page.locator("#efficiency")).toHaveValue("75");
  });

  for (const width of [393, 360]) {
    test(`does not overflow at ${width} px`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height: 852 });
      await newLook(page, context, baseURL!, `equipment-v2-width-${width}`);
      await expect(toggle(page, "Mash")).toBeVisible();
      expect(await fits(page)).toBe(true);
      await toggle(page, "Mash").click();
      await toggle(page, "Boil and transfer").click();
      await page.locator("#batchSizeL").fill("25");
      await page.locator("#mashRatioLPerKg").fill("0");
      await page.locator("#grainAbsorptionLPerKg").fill("abc");
      await page.locator("#lossesL").fill("-1");
      await save(page).click();
      await expect(page.getByText("Trub and chiller loss must be between 0 and 100 L.")).toBeVisible();
      expect(await fits(page)).toBe(true);
    });
  }
});
