import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

const PUBLIC_ROUTES = [
  "/",
  "/sign-in",
  "/starters",
  "/starters/citra-pale-ale",
  "/ingredients",
  "/ingredients/hop/cascade",
];

const REDIRECT_ROUTES = [
  "/recipes",
  "/recipes/placeholder",
  "/recipes/create",
  "/library",
  "/equipment",
  "/water",
  "/serving",
  "/batches/finished",
  "/batches/archived",
  "/batches/placeholder",
  "/batches/placeholder/shopping-list",
  "/batches/placeholder/brew-day",
];

const PUBLIC_PATTERNS = ["/", "/sign-in", "/starters", "/starters/[slug]", "/ingredients", "/ingredients/[kind]/[id]"];
const REDIRECT_PATTERNS = [
  "/recipes",
  "/recipes/[id]",
  "/recipes/create",
  "/library",
  "/equipment",
  "/water",
  "/serving",
  "/batches/finished",
  "/batches/archived",
  "/batches/[id]",
  "/batches/[id]/shopping-list",
  "/batches/[id]/brew-day",
];

const pageRoutes = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pageRoutes(path);
    if (entry.name !== "page.tsx") return [];
    const route = "/" + relative("app", dir).split(sep).join("/");
    return [route === "/." || route === "/" ? "/" : route];
  });

test("every page route is covered by the sweep", () => {
  const covered = [...PUBLIC_PATTERNS, ...REDIRECT_PATTERNS].sort();
  expect(pageRoutes("app").sort()).toEqual(covered);
});

for (const path of PUBLIC_ROUTES) {
  test(`axe finds no violations on ${path}`, async ({ page }) => {
    await page.goto(path);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });

  test.describe("at 390 px", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test(`no horizontal overflow at 390 px on ${path}`, async ({ page }) => {
      await page.goto(path);
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
    });
  });
}

for (const path of REDIRECT_ROUTES) {
  test(`${path} redirects a signed-out visitor to sign-in`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBeGreaterThanOrEqual(300);
    expect(response.status()).toBeLessThan(400);
    expect(new URL(response.headers()["location"], "http://x").pathname).toBe("/sign-in");
  });
}
