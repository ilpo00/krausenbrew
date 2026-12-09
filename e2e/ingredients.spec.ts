import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

const LIST = "/ingredients";
const DETAIL = "/ingredients/hop/cascade";

const startControl = (page: Page, path: string): Locator =>
  path === LIST
    ? page.locator("main").getByRole("link", { name: "Cascade" })
    : page.getByRole("link", { name: "Sign in to start a recipe" });

for (const path of ["/ingredients/hop/no-such-hop", "/ingredients/spice/cascade", "/ingredients/yeast/cascade"]) {
  test(`${path} returns 404`, async ({ request }) => {
    expect((await request.get(path)).status()).toBe(404);
  });
}

test("a real ingredient page returns 200", async ({ request }) => {
  expect((await request.get(DETAIL)).status()).toBe(200);
});

test("the ingredient page links a signed-out visitor to sign in with next set", async ({ page }) => {
  await page.goto(DETAIL);
  await expect(page.getByRole("link", { name: "Sign in to start a recipe" })).toHaveAttribute(
    "href",
    "/sign-in?next=%2Fingredients%2Fhop%2Fcascade%3Fstart%3D1",
  );
  await expect(page.getByRole("button", { name: "Start a recipe with this" })).toHaveCount(0);
});

for (const path of [LIST, DETAIL]) {
  test.describe(path, () => {
    test("has one h1", async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    });

    for (const colorScheme of ["light", "dark"] as const) {
      test(`axe finds no violations in ${colorScheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme });
        await page.goto(path);
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations).toEqual([]);
      });
    }

    test.describe("at 390 px", () => {
      test.use({ viewport: { width: 390, height: 844 } });

      test("does not scroll horizontally and the first control is at least 44 px tall", async ({ page }) => {
        await page.goto(path);
        const { scrollWidth, innerWidth } = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
        const box = await startControl(page, path).boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
      });
    });
  });
}
