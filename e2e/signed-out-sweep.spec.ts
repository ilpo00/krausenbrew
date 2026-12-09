import AxeBuilder from "@axe-core/playwright";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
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

const expectNoViolations = async (page: Page, path: string) => {
  await page.goto(path);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
};

const expectNoOverflow = async (page: Page, path: string) => {
  await page.goto(path);
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
};

const expectSignInRedirect = async (request: APIRequestContext, path: string) => {
  const response = await request.get(path, { maxRedirects: 0 });
  expect(response.status()).toBeGreaterThanOrEqual(300);
  expect(response.status()).toBeLessThan(400);
  expect(new URL(response.headers()["location"], "http://x").pathname).toBe("/sign-in");
};

test("axe finds no violations on /", async ({ page }) => expectNoViolations(page, "/"));
test("axe finds no violations on /sign-in", async ({ page }) => expectNoViolations(page, "/sign-in"));
test("axe finds no violations on /starters", async ({ page }) => expectNoViolations(page, "/starters"));
test("axe finds no violations on /starters/citra-pale-ale", async ({ page }) => expectNoViolations(page, "/starters/citra-pale-ale"));
test("axe finds no violations on /ingredients", async ({ page }) => expectNoViolations(page, "/ingredients"));
test("axe finds no violations on /ingredients/hop/cascade", async ({ page }) => expectNoViolations(page, "/ingredients/hop/cascade"));

test.describe("at 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("no horizontal overflow at 390 px on /", async ({ page }) => expectNoOverflow(page, "/"));
  test("no horizontal overflow at 390 px on /sign-in", async ({ page }) => expectNoOverflow(page, "/sign-in"));
  test("no horizontal overflow at 390 px on /starters", async ({ page }) => expectNoOverflow(page, "/starters"));
  test("no horizontal overflow at 390 px on /starters/citra-pale-ale", async ({ page }) => expectNoOverflow(page, "/starters/citra-pale-ale"));
  test("no horizontal overflow at 390 px on /ingredients", async ({ page }) => expectNoOverflow(page, "/ingredients"));
  test("no horizontal overflow at 390 px on /ingredients/hop/cascade", async ({ page }) => expectNoOverflow(page, "/ingredients/hop/cascade"));
});

test("/recipes redirects a signed-out visitor to sign-in", async ({ request }) => expectSignInRedirect(request, "/recipes"));
test("/recipes/placeholder redirects a signed-out visitor to sign-in", async ({ request }) => expectSignInRedirect(request, "/recipes/placeholder"));
test("/recipes/create redirects a signed-out visitor to sign-in", async ({ request }) => expectSignInRedirect(request, "/recipes/create"));
test("/library redirects a signed-out visitor to sign-in", async ({ request }) => expectSignInRedirect(request, "/library"));
test("/equipment redirects a signed-out visitor to sign-in", async ({ request }) => expectSignInRedirect(request, "/equipment"));
test("/water redirects a signed-out visitor to sign-in", async ({ request }) => expectSignInRedirect(request, "/water"));
test("/serving redirects a signed-out visitor to sign-in", async ({ request }) => expectSignInRedirect(request, "/serving"));
test("/batches/finished redirects a signed-out visitor to sign-in", async ({ request }) => expectSignInRedirect(request, "/batches/finished"));
test("/batches/archived redirects a signed-out visitor to sign-in", async ({ request }) => expectSignInRedirect(request, "/batches/archived"));
test("/batches/placeholder redirects a signed-out visitor to sign-in", async ({ request }) => expectSignInRedirect(request, "/batches/placeholder"));
test("/batches/placeholder/shopping-list redirects a signed-out visitor to sign-in", async ({ request }) => expectSignInRedirect(request, "/batches/placeholder/shopping-list"));
test("/batches/placeholder/brew-day redirects a signed-out visitor to sign-in", async ({ request }) => expectSignInRedirect(request, "/batches/placeholder/brew-day"));
