import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PORT ?? 3000);

const SKIPPED_IN_NEW_LOOK = ["batch-v2", "nav", "nav-v2", "public-v2", "security-headers", "ui-version"];

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "chromium-new-look",
      testIgnore: SKIPPED_IN_NEW_LOOK.map((spec) => `**/${spec}.spec.ts`),
      use: {
        ...devices["Desktop Chrome"],
        storageState: {
          cookies: [{ name: "ui", value: "2", domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }],
          origins: [],
        },
      },
    },
  ],
  webServer: {
    command: `npx next start -p ${port}`,
    port,
    reuseExistingServer: !process.env.CI,
    env: {
      ...(process.env as Record<string, string>),
      RECIPE_MODEL_FAKE: "1",
      RECIPE_MODEL_PROVIDER: "fake",
      RECIPE_MONTHLY_COST_CEILING_USD: "1",
    },
  },
});
