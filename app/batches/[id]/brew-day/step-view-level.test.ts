import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./step-view.module.css", import.meta.url), "utf8");
const rule = (source: string) => source.match(/^ *\.actions \{([^}]*)\}/m)?.[1] ?? "";

describe("v2 beer level styles", () => {
  it("takes the height of the actions from the level and eases it", () => {
    expect(rule(css)).toContain("--level-floor: 144px;");
    expect(rule(css)).toContain("min-height: calc(var(--level-floor) + var(--level) * (213px - var(--level-floor)));");
    expect(rule(css)).toContain("transition: min-height 300ms ease-out;");
  });

  it("does not animate the level under reduced motion", () => {
    const media = css.match(/@media \(prefers-reduced-motion: reduce\) \{\n([\s\S]*?)\n\}/)?.[1] ?? "";
    expect(rule(media)).toContain("transition: none;");
  });
});
