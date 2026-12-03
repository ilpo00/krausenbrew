import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FIXTURES = join(import.meta.dirname, "../../../../docs/phase-2/fixtures");
const files = readdirSync(FIXTURES).filter((f) => f.endsWith(".json")).sort();

describe("golden fixtures", () => {
  it("finds fixture files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)("%s parses and is not empty", (file) => {
    const data: unknown = JSON.parse(readFileSync(join(FIXTURES, file), "utf8"));
    expect(data).toBeTruthy();
    expect(Object.keys(data as object).length).toBeGreaterThan(0);
  });
});
