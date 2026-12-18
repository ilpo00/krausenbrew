import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dryStyles } from "../src/index";

const FILE = JSON.parse(readFileSync(join(import.meta.dirname, "../src/dry-styles.json"), "utf8"));

describe("dry styles", () => {
  it("are read from the data file as non-empty, unique, lowercase strings", () => {
    expect(dryStyles).toEqual(FILE.items);
    expect(dryStyles.length).toBeGreaterThan(0);
    expect(new Set(dryStyles).size).toBe(dryStyles.length);
    for (const entry of dryStyles) {
      expect(entry).toBe(entry.trim().toLowerCase());
      expect(entry).not.toBe("");
    }
    expect(dryStyles).toEqual(expect.arrayContaining(["saison", "brut ipa", "brut", "dry pilsner"]));
  });
});
