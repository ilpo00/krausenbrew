import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HOP_USE_LABEL } from "./hop-use";

const CONSUMERS = [
  "app/workbench/workbench.tsx",
  "app/starters/[slug]/page.tsx",
  "app/recipes/create/draft-preview.tsx",
  "app/recipes/[id]/recipe-view.tsx",
];

describe("HOP_USE_LABEL", () => {
  it("has the three public hop use labels", () => {
    expect(HOP_USE_LABEL).toEqual({ boil: "Boil", hopStand: "Whirlpool", dryHop: "Dry hop" });
  });

  it.each(CONSUMERS)("%s imports the shared map and defines no hop use labels of its own", (file) => {
    const source = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    expect(source).toContain("HOP_USE_LABEL");
    expect(source).not.toMatch(/boil: "/i);
    expect(source).not.toMatch(/hopStand: "/);
    expect(source).not.toMatch(/dryHop: "/);
  });
});
