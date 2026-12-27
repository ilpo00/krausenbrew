import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const dir = mkdtempSync(join(tmpdir(), "contrast-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const css = readFileSync("app/tokens-v2.css", "utf8");
const beer = readFileSync("lib/recipe/beer-colours.json", "utf8");

function run(...args: string[]) {
  return spawnSync("node", ["scripts/check-contrast.mjs", ...args], { encoding: "utf8" });
}

function runCopies(v2: string, colours: string) {
  writeFileSync(join(dir, "tokens-v2.css"), v2);
  writeFileSync(join(dir, "beer-colours.json"), colours);
  return run("app/tokens.css", join(dir, "tokens-v2.css"), join(dir, "beer-colours.json"));
}

function withColour(srm: number, colour: string) {
  const data = JSON.parse(beer);
  data.colours[srm - 1] = colour;
  return JSON.stringify(data);
}

function changed(from: RegExp, to: string) {
  const next = css.replace(from, to);
  expect(next).not.toBe(css);
  return next;
}

describe("check-contrast v2", () => {
  it("passes and prints every v2 pair in light and dark", () => {
    const { status, stdout } = run();
    expect(status).toBe(0);
    for (const theme of ["light", "dark"]) {
      for (let srm = 1; srm <= 40; srm++) {
        const text = srm <= 14 ? "v2-ink" : "v2-white";
        expect(stdout).toMatch(new RegExp(`^PASS ${theme} +${text} +on beer SRM ${srm} +[\\d.]+ \\(min 4\\.5\\)$`, "m"));
      }
      expect(stdout).toMatch(new RegExp(`^PASS ${theme} +v2-on-foam +on v2-foam `, "m"));
    }
  });

  it("accepts unchanged copies", () => {
    expect(runCopies(css, beer).status).toBe(0);
  });

  it.each([
    [14, "#333333", "v2-ink"],
    [15, "#EEEEEE", "v2-white"],
  ])("fails when the colour at SRM %i is too weak for its text", (srm, colour, text) => {
    const { status, stdout } = runCopies(css, withColour(srm, colour));
    expect(status).toBe(1);
    expect(stdout).toMatch(new RegExp(`^FAIL light +${text} +on beer SRM ${srm} `, "m"));
  });

  it("fails when on-foam is too weak on foam", () => {
    const { status, stdout } = runCopies(changed(/--v2-on-foam: #0a0601;/, "--v2-on-foam: #bbbbbb;"), beer);
    expect(status).toBe(1);
    expect(stdout).toMatch(/^FAIL light +v2-on-foam +on v2-foam /m);
  });

  it("fails when the two dark blocks differ", () => {
    const { status, stdout } = runCopies(changed(/--v2-foam: #14100b;/, "--v2-foam: #000000;"), beer);
    expect(status).toBe(1);
    expect(stdout).toContain("FAIL the two dark v2 blocks differ");
  });
});

describe("check-contrast v2 editing ground", () => {
  const editor = readFileSync("app/recipes/[id]/recipe-editor.module.css", "utf8");

  it("passes and prints the text and field-border pairs in light and dark", () => {
    const { status, stdout } = run();
    expect(status).toBe(0);
    for (const theme of ["light", "dark"]) {
      for (const [fg, bg] of [["ink", "surface"], ["mute", "surface"], ["mute", "surface-sunk"], ["warn", "surface"], ["danger", "surface"], ["line-strong", "field"]]) {
        expect(stdout).toMatch(new RegExp(`^PASS ${theme} +editing-${fg} +on ${bg} `, "m"));
      }
    }
  });

  it.each([
    ["--mute", "editing-mute"],
    ["--line-strong", "editing-line-strong"],
  ])("fails when %s is too weak on the ground", (token, pair) => {
    const weak = editor.replace(new RegExp(`${token}: color-mix\\(in srgb, var\\(--v2-on-foam\\) \\d+%`), `${token}: color-mix(in srgb, var(--v2-on-foam) 20%`);
    expect(weak).not.toBe(editor);
    writeFileSync(join(dir, "editor.css"), weak);
    const { status, stdout } = run("app/tokens.css", "app/tokens-v2.css", "lib/recipe/beer-colours.json", join(dir, "editor.css"));
    expect(status).toBe(1);
    expect(stdout).toMatch(new RegExp(`^FAIL light +${pair} `, "m"));
  });
});
