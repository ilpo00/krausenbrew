import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("app/tokens-v2.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
  selector: selector.trim(),
  declarations: body
    .split(";")
    .map((line) => line.trim())
    .filter(Boolean),
}));
const declarations = (selector: string) => rules.find((rule) => rule.selector === selector)?.declarations;

describe("v2 tokens", () => {
  it("scopes every rule to the v2 root and declares only --v2- properties", () => {
    expect(rules.length).toBeGreaterThan(0);
    for (const { selector, declarations } of rules) {
      for (const part of selector.split(",")) expect(part.trim().startsWith(':root[data-ui="2"]'), part).toBe(true);
      for (const line of declarations) expect(line).toMatch(/^--v2-[\w-]+\s*:/);
    }
    expect([...css.matchAll(/@[\w-]+/g)].map(String)).toEqual(["@media"]);
  });

  it("declares the type and light colour tokens", () => {
    expect(declarations(':root[data-ui="2"]')).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^--v2-font: var\(--font-gabarito\),.*sans-serif$/),
        "--v2-text-huge: 8.25rem",
        "--v2-text-name: 4rem",
        "--v2-text-title: 2.875rem",
        "--v2-text-amount: 1.875rem",
        "--v2-text-lg: 1.375rem",
        "--v2-text-md: 1.125rem",
        "--v2-weight-medium: 500",
        "--v2-weight-semibold: 600",
        "--v2-weight-bold: 700",
        "--v2-weight-heavy: 800",
        "--v2-ink: #0a0601",
        "--v2-white: #ffffff",
        "--v2-foam: #fbf7ef",
        "--v2-on-foam: #2b2a22",
      ]),
    );
  });

  it("sets the text colour on beer from data-beer", () => {
    expect(declarations(':root[data-ui="2"] [data-beer="pale"]')).toEqual(["--v2-on-beer: var(--v2-ink)"]);
    expect(declarations(':root[data-ui="2"] [data-beer="dark"]')).toEqual(["--v2-on-beer: var(--v2-white)"]);
  });
});
