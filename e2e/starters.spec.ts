import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

const LIST = "/starters";
const DETAIL = "/starters/citra-pale-ale";

const startControl = (page: Page, path: string): Locator =>
  path === LIST
    ? page.locator("main").getByRole("link", { name: "Citra pale ale" })
    : page.getByRole("link", { name: "Sign in to start from this" });

test("an unknown starter slug returns 404", async ({ request }) => {
  expect((await request.get("/starters/no-such-starter")).status()).toBe(404);
});

test("the starter page links a signed-out visitor to sign in with next set to the starter and the start marker", async ({ page }) => {
  await page.goto(DETAIL);
  await expect(page.getByRole("link", { name: "Sign in to start from this" })).toHaveAttribute(
    "href",
    "/sign-in?next=%2Fstarters%2Fcitra-pale-ale%3Fstart%3D1",
  );
  await expect(page.getByRole("button", { name: "Start from this" })).toHaveCount(0);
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

      test("does not scroll horizontally and the start control is at least 44 px tall", async ({ page }) => {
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
