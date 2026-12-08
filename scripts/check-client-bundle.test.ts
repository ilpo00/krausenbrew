import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
// @ts-expect-error plain .mjs script
import { findForbidden } from "./check-client-bundle.mjs";

it("detects a planted service_role string and passes a clean directory", () => {
  const dir = mkdtempSync(join(tmpdir(), "bundle-"));
  mkdirSync(join(dir, "chunks"));
  writeFileSync(join(dir, "chunks", "a.js"), "console.log('ok')");
  expect(findForbidden(dir)).toEqual([]);
  writeFileSync(join(dir, "chunks", "b.js"), "const k = 'service_role';");
  expect(findForbidden(dir)).toHaveLength(1);
});

it.each(["RECIPE_MONTHLY_COST_CEILING_USD", "ANTHROPIC_API_KEY", "@anthropic-ai/sdk", "DEEPSEEK_API_KEY", "api.deepseek.com"])("detects a planted %s", (needle) => {
  const dir = mkdtempSync(join(tmpdir(), "bundle-"));
  writeFileSync(join(dir, "a.js"), "console.log('ok')");
  expect(findForbidden(dir)).toEqual([]);
  writeFileSync(join(dir, "b.js"), `const k = "${needle}";`);
  expect(findForbidden(dir)).toEqual([{ file: join(dir, "b.js"), needle }]);
});
