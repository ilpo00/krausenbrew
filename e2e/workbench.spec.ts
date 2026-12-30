import AxeBuilder from "@axe-core/playwright";
import { registerHooks } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { calculateRecipe } from "../packages/brew-calc/src/index";
import { PRESET } from "../lib/equipment/preset";
import { toEngineInputs } from "../lib/recipe/body";
import { format } from "../lib/recipe/style-fit";
import { isNewLook } from "./editing";

registerHooks({
  load: (url, context, next) => next(url, url.endsWith(".json") ? { ...context, importAttributes: { type: "json" } } : context),
});
const { starters } = await import("../packages/catalog/src/index");
const { starterToBody } = await import("../lib/recipe/starter");

const PATH = "/";
const starter = starters[0];

function expected() {
  const { recipe, equipment } = toEngineInputs(starterToBody(starter), PRESET);
  return calculateRecipe(recipe, equipment);
}

const bench = (page: Page) => page.getByRole("region", { name: starter.name });
const number = (page: Page, key: string) => bench(page).getByTestId(`number-${key}`);
const firstMalt = (page: Page) => bench(page).getByRole("slider", { name: starterToBody(starter).fermentables[0].name });
const target = (page: Page, name: string) => bench(page).getByRole("slider", { name: `Target ${name}` });
const live = (page: Page) => bench(page).locator('[aria-live="polite"]');
const wheat = (page: Page) => bench(page).getByRole("slider", { name: "Wheat malt", exact: true });
const parse = async (page: Page, key: string) => parseFloat((await number(page, key).textContent())!);

async function open(page: Page) {
  await page.goto(PATH);
  await expect(bench(page).getByRole("button", { name: "Reset" })).toBeVisible();
  // Opened without a click, so focus stays at the top of the page for the Tab walk.
  if (isNewLook()) await bench(page).locator("details").evaluate((fold) => fold.setAttribute("open", ""));
  return bench(page);
}

async function landsAtEdges(page: Page, name: string, key: string, tolerance: number) {
  const slider = target(page, name);
  for (const edge of ["max", "min"]) {
    const value = (await slider.getAttribute(edge))!;
    await slider.focus();
    await slider.fill(value);
    await expect.poll(async () => Math.abs((await parse(page, key)) - Number(value))).toBeLessThanOrEqual(tolerance);
    await expect(live(page).locator("p")).toHaveCount(0);
    await expect(slider).toBeFocused();
  }
}

test("shows the engine's OG, IBU and ABV for the starter", async ({ page }) => {
  await open(page);
  const result = expected();
  await expect(number(page, "og")).toHaveText(format("og", result.og));
  await expect(number(page, "ibu")).toHaveText(`${format("ibu", result.ibu)} IBU`);
  await expect(number(page, "abv")).toHaveText(`${format("abv", result.abv)} %`);
});

test("the Citra boil slider changes IBU and its output, not OG, FG or ABV", async ({ page }) => {
  const wb = await open(page);
  const before = await Promise.all(["og", "fg", "abv", "ibu"].map((key) => number(page, key).textContent()));
  const slider = wb.getByRole("slider", { name: /Citra Boil 60/ });
  await slider.fill("40");
  await expect(slider.locator("xpath=following-sibling::output")).toHaveText("40 g");
  await expect(number(page, "ibu")).not.toHaveText(before[3]!);
  await expect(number(page, "og")).toHaveText(before[0]!);
  await expect(number(page, "fg")).toHaveText(before[1]!);
  await expect(number(page, "abv")).toHaveText(before[2]!);
});

test("the first malt slider changes OG", async ({ page }) => {
  await open(page);
  const og = await number(page, "og").textContent();
  await firstMalt(page).fill("6");
  await expect(number(page, "og")).not.toHaveText(og!);
});

test("Reset restores every slider, output and number, and keeps focus", async ({ page }) => {
  const wb = await open(page);
  const sliders = wb.getByRole("slider");
  const outputs = wb.locator("output");
  const keys = ["og", "fg", "abv", "ibu", "ebc"];
  const values = await sliders.evaluateAll((all) => all.map((el) => (el as HTMLInputElement).value));
  const texts = await outputs.allTextContents();
  const numbers = await Promise.all(keys.map((key) => number(page, key).textContent()));
  expect(values.slice(3)).toEqual([
    ...starter.fermentables.map((line) => String(line.massKg)),
    ...starter.hops.map((line) => String(line.massG)),
  ]);

  await firstMalt(page).fill("6");
  await wb.getByRole("slider", { name: /Citra Boil 60/ }).fill("40");
  await expect(number(page, "og")).not.toHaveText(numbers[0]!);

  const reset = wb.getByRole("button", { name: "Reset" });
  await reset.click();
  expect(await sliders.evaluateAll((all) => all.map((el) => (el as HTMLInputElement).value))).toEqual(values);
  await expect(outputs).toHaveText(texts);
  for (const [index, key] of keys.entries()) await expect(number(page, key)).toHaveText(numbers[index]!);
  await expect(reset).toBeFocused();
});

test("Tab reaches Reset with a focus ring and the sliders; ArrowRight adds 1 g to a hop", async ({ page }) => {
  const wb = await open(page);
  const reset = wb.getByRole("button", { name: "Reset" });
  for (let i = 0; i < 20 && !(await reset.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(reset).toBeFocused();
  expect(await reset.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
  await page.keyboard.press("Tab");
  await expect(target(page, "IBU")).toBeFocused();
  for (let i = 0; i < 2; i++) await page.keyboard.press("Tab");
  if (isNewLook()) {
    await expect(wb.locator("summary")).toBeFocused();
    await page.keyboard.press("Tab");
  }
  await expect(firstMalt(page)).toBeFocused();

  const hop = wb.getByRole("slider", { name: /Citra Boil 60/ });
  await hop.focus();
  await page.keyboard.press("ArrowRight");
  await expect(hop.locator("xpath=following-sibling::output")).toHaveText(`${starter.hops[0].massG + 1} g`);
});

test("Target IBU 45 sets the strip's IBU and moves the Citra boil 60 amount", async ({ page }) => {
  const wb = await open(page);
  const output = wb.getByRole("slider", { name: /Citra Boil 60/ }).locator("xpath=following-sibling::output");
  const before = await output.textContent();
  await target(page, "IBU").fill("45");
  await expect.poll(() => parse(page, "ibu")).toBeGreaterThan(44.5);
  expect(Math.abs((await parse(page, "ibu")) - 45)).toBeLessThan(0.5);
  await expect(output).not.toHaveText(before!);
});

test("Target OG 1.060 sets the strip's OG, and a malt move carries the Target OG slider with it", async ({ page }) => {
  await open(page);
  await target(page, "OG").fill("1.060");
  await expect.poll(() => parse(page, "og")).toBeGreaterThan(1.0589);
  expect(Math.abs((await parse(page, "og")) - 1.06)).toBeLessThanOrEqual(0.001);
  await firstMalt(page).fill("6");
  await expect(number(page, "og")).not.toHaveText("1.060");
  await expect(target(page, "OG")).toHaveAttribute("aria-valuetext", (await number(page, "og").textContent())!);
});

test("Target IBU and OG land at their own band edges without a reason, and Reset puts the numbers back and disables Target EBC", async ({
  page,
}) => {
  const wb = await open(page);
  const keys = ["og", "fg", "abv", "ibu", "ebc"];
  const numbers = await Promise.all(keys.map((key) => number(page, key).textContent()));
  await expect(target(page, "EBC")).toBeDisabled();
  await landsAtEdges(page, "IBU", "ibu", 0.5);
  await landsAtEdges(page, "OG", "og", 0.001);
  await wheat(page).fill("3");
  await expect(target(page, "EBC")).toBeEnabled();
  await wb.getByRole("button", { name: "Reset" }).click();
  for (const [index, key] of keys.entries()) await expect(number(page, key)).toHaveText(numbers[index]!);
  await expect(target(page, "EBC")).toBeDisabled();
});

test("axe finds no violations after a band-edge target move", async ({ page }) => {
  await open(page);
  await landsAtEdges(page, "IBU", "ibu", 0.5);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});

test("axe finds no violations", async ({ page }) => {
  await open(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});

test.describe("at 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Target EBC is disabled at the starter's amounts, enabled with 3 kg of wheat malt and lands at its band edges", async ({
    page,
  }) => {
    await open(page);
    await expect(target(page, "EBC")).toBeDisabled();
    await wheat(page).fill("3");
    await expect(target(page, "EBC")).toBeEnabled();
    await landsAtEdges(page, "EBC", "ebc", 0.5);
  });

  test("the page does not scroll horizontally, with Target EBC showing too", async ({ page }) => {
    await open(page);
    await wheat(page).fill("3");
    await expect(target(page, "EBC")).toBeVisible();
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("shows the starter's OG and no slider, target slider or Reset", async ({ page }) => {
    await page.goto(PATH);
    await expect(number(page, "og")).toHaveText(format("og", expected().og));
    await expect(bench(page).getByRole("heading", { name: starter.name })).toBeVisible();
    const controls = bench(page).locator('input[type="range"], button:text-is("Reset")');
    await expect(controls).toHaveCount(3 + starter.fermentables.length + starter.hops.length + 1);
    for (const name of ["IBU", "OG", "EBC"]) {
      await expect(bench(page).locator(`input[type="range"][id$="-target-${name.toLowerCase()}"]`)).toBeHidden();
    }
    for (const control of await controls.all()) await expect(control).toBeHidden();
  });
});

for (const width of [1280, 390, 360]) {
  test(`the numbers strip and the card keep their height while sliders move, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    const height = () => bench(page).evaluate((card) => Math.round(card.getBoundingClientRect().height));
    const start = await height();
    for (const slider of await bench(page).locator('input[type="range"]:not([id*="-target-"])').all()) {
      const before = await slider.inputValue();
      for (const value of [await slider.getAttribute("min"), await slider.getAttribute("max"), before]) {
        await slider.fill(value!);
        expect(await height()).toBe(start);
      }
    }
  });
}
