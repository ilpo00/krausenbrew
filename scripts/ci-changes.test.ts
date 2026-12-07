import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script
import { classify } from "./ci-changes.mjs";

describe("classify", () => {
  it("runs only the factory checks for a docs, wiki and factory PR", () => {
    expect(classify("pull_request", ["docs/x.md", "wiki/y.md", "factory/bin/gate", "CLAUDE.md"])).toEqual({
      checks: "docs",
      supabase: false,
    });
  });

  it("runs everything for a lib PR", () => {
    expect(classify("pull_request", ["lib/a.ts"])).toEqual({ checks: "full", supabase: true });
  });

  it("runs full checks without Supabase for an unlisted root config", () => {
    expect(classify("pull_request", ["eslint.config.mjs"])).toEqual({ checks: "full", supabase: false });
  });

  it("runs Supabase for a lockfile change", () => {
    expect(classify("pull_request", ["package-lock.json"]).supabase).toBe(true);
  });

  it("runs Supabase for workspace manifests, root configs, scripts and workflows", () => {
    for (const file of [
      "packages/catalog/package.json",
      "next.config.ts",
      "playwright.config.ts",
      "vitest.config.ts",
      "tsconfig.json",
      ".nvmrc",
      "scripts/ci-changes.mjs",
      ".github/workflows/ci.yml",
      "supabase/migrations/x.sql",
      "app/page.tsx",
      "e2e/a.spec.ts",
    ]) {
      expect(classify("pull_request", [file]), file).toEqual({ checks: "full", supabase: true });
    }
  });

  it("treats templates, process and .claude files as docs", () => {
    expect(
      classify("pull_request", [
        ".github/ISSUE_TEMPLATE/bug.md",
        ".github/pull_request_template.md",
        "process/a.md",
        ".claude/agents/builder.md",
      ]),
    ).toEqual({ checks: "docs", supabase: false });
  });

  it("treats a nested markdown file outside the docs folders as code", () => {
    expect(classify("pull_request", ["lib/README.md"]).checks).toBe("full");
  });

  it("runs the smoke on a push whatever changed", () => {
    expect(classify("push", ["lib/a.ts"])).toEqual({ checks: "smoke", supabase: false });
  });

  it("runs everything on workflow_dispatch", () => {
    expect(classify("workflow_dispatch", [])).toEqual({ checks: "full", supabase: true });
  });

  it("gives docs for an empty pull_request diff", () => {
    expect(classify("pull_request", [])).toEqual({ checks: "docs", supabase: false });
  });
});
