import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const doc = read("docs/m4/factory-retrospective.md");

function section(text: string, heading: string): string {
  const start = text.indexOf(`\n## ${heading}`);
  if (start < 0) return "";
  const rest = text.slice(start + 1);
  const next = rest.indexOf("\n## ", 3);
  return next < 0 ? rest : rest.slice(0, next);
}

function originMainAvailable(): boolean {
  try {
    execSync("git rev-parse --verify origin/main", { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

describe("factory retrospective", () => {
  it("AC1: has the five sections and names its sources", () => {
    for (const h of [
      "v2 figures",
      "Proposals from the v1 retrospective",
      "Development points",
      "Learning cycle for reviews",
      "Recommendation",
    ]) {
      expect(doc).toContain(`\n## ${h}`);
    }
    const figures = section(doc, "v2 figures");
    expect(figures).toContain("job.json");
    expect(figures).toContain("gh ");
    expect(figures).toContain("factory/bin/learn report");
    expect(figures).toMatch(/not measured/i);
  });

  it("AC2: one proposals row per v1 proposal bullet", () => {
    const v1 = section(read("docs/m3/v1-retrospective.md"), "v2 proposals");
    const bullets = v1.split("\n").filter((l) => l.startsWith("- ")).length;
    const rows = section(doc, "Proposals from the v1 retrospective")
      .split("\n")
      .filter((l) => /^\| \d+ \|/.test(l));
    expect(bullets).toBeGreaterThan(0);
    expect(rows).toHaveLength(bullets);
    for (const row of rows) {
      expect(row).toMatch(/\| (applied|partly applied|not applied) \|/);
    }
  });

  it("AC3: at least five numbered development points with size and action", () => {
    const items = section(doc, "Development points")
      .split("\n")
      .filter((l) => /^\d+\. /.test(l));
    expect(items.length).toBeGreaterThanOrEqual(5);
    for (const item of items) {
      expect(item).toMatch(/Action: /);
      expect(item).toMatch(/Size: (s|m|l)\./);
    }
  });

  it("AC4: learning cycle names learn add, planted, security and a repeat threshold", () => {
    const s = section(doc, "Learning cycle for reviews");
    expect(s).toContain("factory/bin/learn add");
    expect(s).toContain("planted");
    expect(s).toContain("security");
    expect(s).toMatch(/\b\d+ (findings|in total)/);
  });

  it("AC5: leaves config, checks and learning entries unchanged", (ctx) => {
    ctx.skip(!originMainAvailable(), "origin/main is unavailable");
    const changed = execSync("git diff --name-only origin/main...HEAD", {
      encoding: "utf8",
    })
      .split("\n")
      .filter(Boolean);
    for (const p of changed) {
      expect(p).not.toBe("factory/config.json");
      expect(p).not.toBe("factory/checks.sh");
      expect(p.startsWith("factory/learning/")).toBe(false);
    }
  });

  it("AC6: the recommendation is last and ends with the user deciding", () => {
    const headings = doc.split("\n").filter((l) => l.startsWith("## "));
    expect(headings[headings.length - 1]).toBe("## Recommendation");
    const lines = doc.split("\n").filter((l) => l.trim() !== "");
    expect(lines[lines.length - 1]).toMatch(/user decides/i);
  });
});
