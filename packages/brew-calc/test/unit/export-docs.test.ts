import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "../../src");
const REQUIRED_TAGS = ["@formula", "@catalogue", "@source"];

function undocumentedFunctions(source: string): string[] {
  const missing: string[] = [];
  const pattern = /(\/\*\*(?:(?!\*\/)[\s\S])*\*\/\s*)?export function (\w+)/g;
  for (const match of source.matchAll(pattern)) {
    const doc = match[1] ?? "";
    if (!REQUIRED_TAGS.every((tag) => doc.includes(tag))) missing.push(match[2]);
  }
  return missing;
}

function exportedModules(): string[] {
  const index = readFileSync(join(SRC, "index.ts"), "utf8");
  return [...index.matchAll(/export \* from "\.\/(\w+)"/g)].map((m) => m[1]);
}

describe("export documentation", () => {
  it("finds the modules re-exported by index.ts", () => {
    expect(exportedModules()).toEqual(
      expect.arrayContaining(["gravity", "bitterness", "colour", "volumes", "recipe", "solvers"]),
    );
  });

  it.each(exportedModules())("every exported function in %s has @formula, @catalogue and @source", (name) => {
    const source = readFileSync(join(SRC, `${name}.ts`), "utf8");
    expect(undocumentedFunctions(source)).toEqual([]);
  });

  it("detects an exported function without a @formula tag", () => {
    const source = "/**\n * Docs.\n * @catalogue 1.1\n * @source x\n */\nexport function bad() {}";
    expect(undocumentedFunctions(source)).toEqual(["bad"]);
    expect(undocumentedFunctions("export function bare() {}")).toEqual(["bare"]);
  });
});
