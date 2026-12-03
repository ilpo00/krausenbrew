import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    silent: false,
    include: ["packages/**/test/**/*.test.ts", "{app,lib}/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
  },
});
