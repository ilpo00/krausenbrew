import AxeBuilder from "@axe-core/playwright";
import { registerHooks } from "node:module";
import { expect, test, type Page } from "@playwright/test";
import { calculateRecipe } from "../packages/brew-calc/src/index";
import { PRESET } from "../lib/equipment/preset";
import { toEngineInputs } from "../lib/recipe/body";
import { format } from "../lib/recipe/style-fit";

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

async function open(page: Page) {
  await page.goto(PATH);
  await expect(bench(page).getByRole("button", { name: "Reset" })).toBeVisible();
  return bench(page);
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
  const slider = wb.getByRole("slider", { name: /Citra boil 60/ });
  await slider.fill("40");
  await expect(slider.locator("xpath=following-sibling::output")).toHaveText("40 g");
  await expect(number(page, "ibu")).not.toHaveText(before[3]!);
  await expect(number(page, "og")).toHaveText(before[0]!);
  await expect(number(page, "fg")).toHaveText(before[1]!);
  await expect(number(page, "abv")).toHaveText(before[2]!);
});

test("the first malt slider changes OG", async ({ page }) => {
  const wb = await open(page);
  const og = await number(page, "og").textContent();
  await wb.getByRole("slider").first().fill("6");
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
  expect(values).toEqual([
    ...starter.fermentables.map((line) => String(line.massKg)),
    ...starter.hops.map((line) => String(line.massG)),
  ]);

  await sliders.first().fill("6");
  await wb.getByRole("slider", { name: /Citra boil 60/ }).fill("40");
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
  await expect(wb.getByRole("slider").first()).toBeFocused();

  const hop = wb.getByRole("slider", { name: /Citra boil 60/ });
  await hop.focus();
  await page.keyboard.press("ArrowRight");
  await expect(hop.locator("xpath=following-sibling::output")).toHaveText(`${starter.hops[0].massG + 1} g`);
});

test("axe finds no violations", async ({ page }) => {
  await open(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});

test.describe("at 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the page does not scroll horizontally", async ({ page }) => {
    await open(page);
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("shows the starter's OG and no slider or Reset", async ({ page }) => {
    await page.goto(PATH);
    await expect(number(page, "og")).toHaveText(format("og", expected().og));
    await expect(bench(page).getByRole("heading", { name: starter.name })).toBeVisible();
    const controls = bench(page).locator('input[type="range"], button:text-is("Reset")');
    await expect(controls).toHaveCount(starter.fermentables.length + starter.hops.length + 1);
    for (const control of await controls.all()) await expect(control).toBeHidden();
  });
});
