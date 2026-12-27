import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script
import { SIGNED_IN_ENV, budgets, buildPageList, lighthouseConfig, normalisePath, overBudget, serialise, summarise } from "./perf-lib.mjs";

const lhr = (inp?: number) => ({
  audits: {
    "largest-contentful-paint": { numericValue: 1234.5 },
    "cumulative-layout-shift": { numericValue: 0.012 },
    "total-blocking-time": { numericValue: 80 },
    ...(inp === undefined ? {} : { "interaction-to-next-paint": { numericValue: inp } }),
    "network-requests": {
      details: {
        items: [
          { url: "http://localhost/", resourceType: "Document", transferSize: 1000 },
          { url: "http://localhost/a.js", resourceType: "Script", transferSize: 5000 },
          { url: "http://localhost/b.js", resourceType: "Script", transferSize: 3000 },
          { url: "http://localhost/c.css", resourceType: "Stylesheet", transferSize: 700 },
          { url: "http://localhost/d.woff2", resourceType: "Font", transferSize: 300 },
        ],
      },
    },
  },
});

describe("summarise", () => {
  it("returns the metrics from the audits", () => {
    expect(summarise(lhr(150))).toEqual({ lcp: 1234.5, cls: 0.012, tbt: 80, inp: 150, totalBytes: 10000, jsBytes: 8000, requests: 5 });
  });

  it("returns null INP without throwing when the audit is absent", () => {
    expect(summarise(lhr()).inp).toBeNull();
  });

  it("counts only Script requests as JS bytes and all transfer sizes as total bytes", () => {
    const result = summarise(lhr());
    expect(result.jsBytes).toBe(8000);
    expect(result.totalBytes).toBe(10000);
  });
});

it("replaces uuid segments with :id and drops host and query string", () => {
  expect(normalisePath("https://example.com:3000/recipes/0b8f5c1e-3c2a-4d6e-9f10-2a7b8c9d0e1f?x=1#top")).toBe("/recipes/:id");
  expect(normalisePath("http://localhost:1234/batches/0B8F5C1E-3C2A-4D6E-9F10-2A7B8C9D0E1F/")).toBe("/batches/:id/");
  expect(normalisePath("/starters/citra-pale-ale?start=1")).toBe("/starters/citra-pale-ale");
});

describe("budgets", () => {
  const baseline = { lcp: 1000, cls: 0.01, tbt: 50, inp: null, totalBytes: 300000, jsBytes: 240000, requests: 25 };

  it("is the baseline times the margin rounded up", () => {
    expect(budgets(baseline, 1.2)).toEqual({ lcp: 1200, cls: 0.012, tbt: 60, totalBytes: 360000, jsBytes: 288000, requests: 30 });
    expect(budgets({ lcp: 1001 }, 1.2)).toEqual({ lcp: 1202 });
  });

  it("flags a metric over its budget and passes one at or under it", () => {
    const limits = budgets(baseline, 1.2);
    expect(overBudget({ ...baseline, lcp: 1201, tbt: 60 }, limits)).toEqual(["lcp"]);
    expect(overBudget(baseline, limits)).toEqual([]);
  });
});

it("configures mobile, 390 px wide, simulated throttling with 4x CPU slowdown", () => {
  expect(lighthouseConfig.settings.formFactor).toBe("mobile");
  expect(lighthouseConfig.settings.screenEmulation.width).toBe(390);
  expect(lighthouseConfig.settings.throttlingMethod).toBe("simulate");
  expect(lighthouseConfig.settings.throttling.cpuSlowdownMultiplier).toBe(4);
});

describe("page list", () => {
  const full = Object.fromEntries(SIGNED_IN_ENV.map((key: string) => [key, "x"]));

  it("returns three public pages and four skipped signed-in pages without the env vars", () => {
    const pages = buildPageList({}, "citra-pale-ale");
    expect(pages.filter((page: { skipped: boolean }) => !page.skipped).map((page: { template: string }) => page.template)).toEqual(["/", "/ingredients", "/starters/citra-pale-ale"]);
    const skipped = pages.filter((page: { skipped: boolean }) => page.skipped);
    expect(skipped).toHaveLength(4);
    for (const page of skipped) expect(page.reason).toContain("NEXT_PUBLIC_SUPABASE_URL");
  });

  it("skips the signed-in pages when email sign-in is not switched on", () => {
    const pages = buildPageList({ ...full, NEXT_PUBLIC_EMAIL_SIGN_IN: "" }, "citra-pale-ale");
    const skipped = pages.filter((page: { skipped: boolean }) => page.skipped);
    expect(skipped).toHaveLength(4);
    for (const page of skipped) expect(page.reason).toContain("NEXT_PUBLIC_EMAIL_SIGN_IN");
  });

  it("returns all seven pages unskipped with the env vars", () => {
    const pages = buildPageList(full, "citra-pale-ale");
    expect(pages).toHaveLength(7);
    expect(pages.some((page: { skipped: boolean }) => page.skipped)).toBe(false);
  });
});

it("leaves out any field not on the allowed list", () => {
  const page = {
    name: "home",
    template: "/",
    auth: "public",
    runs: 3,
    skipped: false,
    lcp: 900,
    cls: 0,
    tbt: 20,
    inp: null,
    totalBytes: 1,
    jsBytes: 1,
    requests: 1,
    headers: { Authorization: "Bearer secret-token" },
    cookie: "sb-auth-token=abc",
    email: "person@example.com",
  };
  const out = serialise([page]);
  for (const leaked of ["Authorization", "secret-token", "sb-auth-token", "person@example.com"]) expect(out).not.toContain(leaked);
  expect(JSON.parse(out)[0].lcp).toBe(900);
});

it("keeps lighthouse out of the helper module", () => {
  const text = readFileSync(new URL("./perf-lib.mjs", import.meta.url), "utf8");
  expect(text).not.toMatch(/from\s+["']lighthouse["']|import\(\s*["']lighthouse["']|require\(\s*["']lighthouse["']/);
});

describe("JavaScript trim (#211)", () => {
  const results = JSON.parse(readFileSync(new URL("../docs/performance/results.json", import.meta.url), "utf8"));
  const jsKb = (name: string) => results.find((page: { name: string }) => page.name === name).jsBytes / 1024;

  it("keeps the public pages at or under their JS limits", () => {
    expect(jsKb("home")).toBeLessThanOrEqual(179);
    expect(jsKb("starter")).toBeLessThanOrEqual(171);
    expect(jsKb("ingredients")).toBeLessThanOrEqual(143.2);
  });

  it("keeps the recipe list, editor, batch and dashboard rows at their baseline", () => {
    expect(["recipe list", "recipe editor", "batch", "dashboard"].map((name) => Math.round(jsKb(name)))).toEqual([222, 261, 239, 238]);
  });

  it("documents each page and the shared chunks in bundles.md", () => {
    const text = readFileSync(new URL("../docs/performance/bundles.md", import.meta.url), "utf8");
    for (const heading of ["## Shared chunks", "## `/`", "## `/starters/citra-pale-ale`", "## `/ingredients`"]) expect(text).toContain(heading);
  });
});
