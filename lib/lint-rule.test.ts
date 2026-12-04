import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

async function messages(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.map((message) => message.ruleId);
}

describe("brewing constants outside brew-calc", () => {
  const spellings = ["131.25", "131.250", "1.4922", "1.49220", "0.000125", "1.25e-4", ".000125", "1.65", "1.650", "4.15", "4.150", "415e-2"];
  it.each(spellings)("fails on %s", async (spelling) => {
    expect(await messages(`export const x = ${spelling};`, "lib/probe.ts")).toContain("no-restricted-syntax");
  });

  it("passes on other numbers and on strings", async () => {
    expect(await messages('export const x = [1.5, 4.5, "1.65"];', "lib/probe.ts")).toEqual([]);
  });

  it("fails on a math import", async () => {
    expect(await messages('import m from "./math";\nexport default m;', "lib/probe.ts")).toContain("no-restricted-imports");
  });

  it("does not apply inside brew-calc", async () => {
    expect(await messages("export const x = 131.25;", "packages/brew-calc/src/probe.ts")).not.toContain("no-restricted-syntax");
  });
});
