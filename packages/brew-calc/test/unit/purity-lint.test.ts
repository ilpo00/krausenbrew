import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();
const filePath = "packages/brew-calc/src/__purity_probe__.ts";

async function ruleIds(code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.map((m) => m.ruleId);
}

describe("brew-calc purity lint (ADR 0004)", () => {
  it.each([
    'import React from "react";\nexport const x = React;',
    'import { createClient } from "@supabase/supabase-js";\nexport const x = createClient;',
    'import { readFileSync } from "node:fs";\nexport const x = readFileSync;',
    'import { ENGINE_VERSION } from "@krausenbrew/brew-calc";\nexport const x = ENGINE_VERSION;',
  ])("rejects a non-relative import: %s", async (code) => {
    expect(await ruleIds(code)).toContain("no-restricted-imports");
  });

  it.each(["fetch", "window", "document", "localStorage", "process"])(
    "rejects the global %s",
    async (name) => {
      expect(await ruleIds(`export const x = ${name};`)).toContain("no-restricted-globals");
    },
  );

  it("allows relative imports and plain arithmetic", async () => {
    expect(await ruleIds('import { ENGINE_VERSION } from "./index";\nexport const x = ENGINE_VERSION.length * 2;')).toEqual([]);
  });

  it("does not apply outside the package", async () => {
    const [result] = await eslint.lintText('export const x = fetch;', { filePath: "app/probe.ts" });
    expect(result.messages.map((m) => m.ruleId)).not.toContain("no-restricted-globals");
  });
});
