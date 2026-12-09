import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEEPSEEK_PRICE_USD_PER_MTOK } from "../lib/recipe-gen/deepseek";

const doc = readFileSync("docs/resource-optimisation.md", "utf8");
const claude = readFileSync("CLAUDE.md", "utf8");
const results: { name: string; jsBytes: number }[] = JSON.parse(readFileSync("docs/performance/results.json", "utf8"));

const rows = doc
  .split("\n")
  .filter((line) => line.startsWith("|") && !/^\|[-| ]+\|$/.test(line) && !line.startsWith("| Item |"))
  .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));

describe("resource optimisation doc", () => {
  it("covers all four resource areas and the monthly cap", () => {
    for (const heading of ["## Supabase", "## Vercel", "## GitHub Actions", "## DeepSeek"]) expect(doc).toContain(heading);
    expect(rows.some((r) => r[0] === "Monthly cost cap" && r[2].includes("set by the user at open beta") && r[1].includes("0 USD"))).toBe(true);
  });

  it("database headroom is computed from 12.8 of 500 MB", () => {
    const row = rows.find((r) => r[0] === "Database size");
    expect(row).toBeDefined();
    expect(row![1]).toBe("12.8 MB");
    expect(row![2]).toBe("500 MB");
    expect(row![3]).toBe(`${Math.round((12.8 / 500) * 1000) / 10}%`);
  });

  it("lists the row counts from the issue", () => {
    expect(doc).toContain("1 auth user, 2 recipes, 3 batches, 2 client events and 0 `recipe_generation` rows");
  });

  it("every table row has a source", () => {
    expect(rows.length).toBeGreaterThan(20);
    for (const r of rows) expect(["issue", "repo", "user dashboard"]).toContain(r[r.length - 1]);
  });

  it("marks unreadable values for the user", () => {
    for (const item of ["Function invocations", "Bandwidth"]) {
      const row = rows.find((r) => r[0] === item);
      expect(row?.[1]).toBe("read from the Vercel dashboard by the user");
    }
    for (const item of ["File storage", "Egress", "Auth monthly active users"]) {
      const row = rows.find((r) => r[0] === item);
      expect(row?.[1]).toBe("read from the Supabase dashboard by the user");
    }
  });

  it("deepseek prices match the adapter constant", () => {
    const input = /Input price: ([\d.]+) USD per Mtok/.exec(doc);
    const output = /Output price: ([\d.]+) USD per Mtok/.exec(doc);
    expect(Number(input![1])).toBe(DEEPSEEK_PRICE_USD_PER_MTOK.input);
    expect(Number(output![1])).toBe(DEEPSEEK_PRICE_USD_PER_MTOK.output);
    expect(/Worked example with assumed token counts/.test(doc)).toBe(true);
  });

  it("bundle figures match the performance baseline", () => {
    for (const [item, name] of [
      ["Home `/`: JS KB", "home"],
      ["Recipe editor `/recipes/:id`: JS KB", "recipe editor"],
    ]) {
      const row = rows.find((r) => r[0] === item);
      const quoted = Number(/^(\d+) KB/.exec(row![1])![1]);
      const measured = results.find((r) => r.name === name)!.jsBytes;
      expect(quoted).toBe(Math.round(measured / 1024));
    }
  });

  it("follow-up list has 3 to 6 ranked issues", () => {
    const section = doc.split("## Ranked follow-up issues")[1].split("\n## ")[0];
    const items = section.split("\n").filter((l) => /^\d+\. /.test(l));
    expect(items.length).toBeGreaterThanOrEqual(3);
    expect(items.length).toBeLessThanOrEqual(6);
    expect((section.match(/^\s+- Saves: \S/gm) ?? []).length).toBe(items.length);
  });

  it("CLAUDE.md links the doc", () => {
    expect(claude).toContain("](docs/resource-optimisation.md)");
  });
});
