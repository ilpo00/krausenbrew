import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const VIEWS = ["/", "/starters", "/starters/citra-pale-ale", "/ingredients", "/ingredients/hop/citra", "/sign-in"];

test.beforeEach(async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "ui", value: "2", url: baseURL! }]);
});

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
}

test("home at 393x852 is at most 2.5 screens tall", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await open(page, "/");
  await expect(page.getByRole("button", { name: "Reset" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(2130);
});

for (const width of [360, 393]) {
  test(`at ${width} px no view scrolls sideways and every target is 44 px high`, async ({ page }) => {
    await page.setViewportSize({ width, height: 852 });
    for (const path of VIEWS) {
      await open(page, path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(width);
      const targets = page.locator("main :is(a, button, summary):visible");
      if (path !== "/ingredients") await expect(targets.first()).toBeVisible();
      for (const target of await targets.all()) {
        expect((await target.boundingBox())!.height, `${path} ${await target.textContent()}`).toBeGreaterThanOrEqual(44);
      }
    }
  });
}

test("the home workbench folds Malt and Hops, and a malt slider there changes OG", async ({ page }) => {
  await open(page, "/");
  const bench = page.getByRole("region", { name: "Citra pale ale" });
  const fold = bench.locator("details");
  await expect(bench.getByRole("button", { name: "Reset" })).toBeVisible();
  await expect(fold).not.toHaveAttribute("open");
  await expect(fold.getByRole("heading", { level: 3, includeHidden: true })).toHaveText(["Malt", "Hops"]);
  await expect(bench.locator("h2 + p")).toContainText("Try it");
  await expect(bench.getByRole("heading", { name: "Targets" })).toBeVisible();
  await expect(bench.getByRole("slider", { name: "Target OG" })).toBeVisible();
  await expect(fold.getByRole("slider", { name: /^Target/, includeHidden: true })).toHaveCount(0);

  const og = await bench.getByTestId("number-og").textContent();
  const malt = fold.locator('input[type="range"]').first();
  await expect(malt).toBeHidden();
  await fold.locator("summary").click();
  await malt.fill("6");
  await expect(bench.getByTestId("number-og")).not.toHaveText(og!);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`each view is on v2 foam in Gabarito and passes axe in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const path of VIEWS) {
      await open(page, path);
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toBeVisible();
      const style = await heading.evaluate((element) => {
        let ground: Element | null = element;
        while (ground && getComputedStyle(ground).backgroundColor === "rgba(0, 0, 0, 0)") ground = ground.parentElement;
        return { font: getComputedStyle(element).fontFamily, background: getComputedStyle(ground!).backgroundColor };
      });
      expect(style.font, path).toContain("Gabarito");
      expect(style.background, path).toBe(colorScheme === "light" ? "rgb(255, 255, 255)" : "rgb(20, 16, 11)");
      expect((await new AxeBuilder({ page }).analyze()).violations, path).toEqual([]);
    }
  });
}
