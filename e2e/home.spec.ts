import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { isNewLook } from "./editing";

const HERO = "Turn a recipe you found into a brew day on your system.";

test("home page renders with the brew-calc package compiled in", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Krausenbrew");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1, name: HERO })).toBeVisible();
  await expect(page.locator("main")).toHaveAttribute("data-engine-version", "0.0.0");
});

test("the Site nav How it works link targets the #how section on the page", async ({ page }) => {
  await page.goto("/");
  const bar = page.getByRole("navigation", { name: "Site" });
  if (isNewLook()) await bar.getByRole("button", { name: "Menu" }).click();
  const link = bar.getByRole("link", { name: "How it works" });
  await expect(link).toHaveAttribute("href", "/#how");
  await expect(page.locator("#how")).toHaveCount(1);
  await expect(page.locator("#how").getByRole("heading", { level: 2, name: "From a video to a brew day" })).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/#how$/);
  await expect(page.locator("#how")).toBeInViewport();
});

test("the signed-out HTML never names the reference tool, BJCP or style fit", async ({ request }) => {
  const response = await request.get("/");
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).not.toMatch(/grainfather/i);
  expect(html).not.toMatch(/BJCP/);
  expect(html).not.toMatch(/style fit/i);
});

test("every request the signed-out page makes goes to its own origin", async ({ page, baseURL }) => {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Reset" })).toBeVisible();
  await page.waitForLoadState("load");
  const origin = new URL(baseURL!).origin;
  const web = urls.filter((url) => url.startsWith("http"));
  expect(web.length).toBeGreaterThan(0);
  expect(web.filter((url) => new URL(url).origin !== origin)).toEqual([]);
});

test.describe("axe finds no violations in light and dark mode", () => {
  for (const colorScheme of ["light", "dark"] as const) {
    test(colorScheme, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto("/");
      await expect(page.getByRole("button", { name: "Reset" })).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations).toEqual([]);
    });
  }
});

test.describe("at 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the hero hint is visible and names no position", async ({ page }) => {
    test.skip(isNewLook(), "v2 has no hero hint; public-v2 checks the workbench's Try it line");
    await page.goto("/");
    const hint = page.getByText("Drag a slider to test the real calculator.");
    await expect(hint).toBeVisible();
    expect(await hint.textContent()).not.toMatch(/\b(right|left|above|below)\b/i);
  });
});

test("the old workbench test route is gone", async ({ request }) => {
  expect((await request.get("/test-pages/workbench")).status()).toBe(404);
});
