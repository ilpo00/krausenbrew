import { expect, test } from "@playwright/test";

test("sign-in and the home page show no navigation when signed out", async ({ page }) => {
  for (const path of ["/sign-in", "/"]) {
    await page.goto(path);
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  }
});
