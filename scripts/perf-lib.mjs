const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SIGNED_IN_ENV = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_EMAIL_SIGN_IN", "SUPABASE_MAILPIT_URL"];

export const METRICS = ["lcp", "cls", "tbt", "inp", "totalBytes", "jsBytes", "requests"];
const PRECISION = { lcp: 0, cls: 3, tbt: 0, inp: 0, totalBytes: 0, jsBytes: 0, requests: 0 };
const ALLOWED = ["name", "template", "auth", "runs", "skipped", "reason", ...METRICS];

export const lighthouseConfig = {
  extends: "lighthouse:default",
  settings: {
    onlyCategories: ["performance"],
    formFactor: "mobile",
    screenEmulation: { mobile: true, width: 390, height: 844, deviceScaleFactor: 3, disabled: false },
    throttlingMethod: "simulate",
    throttling: {
      rttMs: 150,
      throughputKbps: 1638.4,
      requestLatencyMs: 562.5,
      downloadThroughputKbps: 1474.56,
      uploadThroughputKbps: 675,
      cpuSlowdownMultiplier: 4,
    },
  },
};

export function normalisePath(url) {
  const { pathname } = new URL(url, "http://localhost");
  return pathname.split("/").map((segment) => (UUID.test(segment) ? ":id" : segment)).join("/");
}

export function summarise(lhr) {
  const value = (id) => lhr.audits[id]?.numericValue ?? null;
  const items = lhr.audits["network-requests"]?.details?.items ?? [];
  const bytes = (item) => item.transferSize ?? 0;
  return {
    lcp: value("largest-contentful-paint"),
    cls: value("cumulative-layout-shift"),
    tbt: value("total-blocking-time"),
    inp: value("interaction-to-next-paint"),
    totalBytes: items.reduce((sum, item) => sum + bytes(item), 0),
    jsBytes: items.filter((item) => item.resourceType === "Script").reduce((sum, item) => sum + bytes(item), 0),
    requests: items.length,
  };
}

export function median(values) {
  const sorted = values.filter((value) => value !== null).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function medianSummary(summaries) {
  return Object.fromEntries(METRICS.map((metric) => [metric, median(summaries.map((summary) => summary[metric]))]));
}

export function buildPageList(env, starterSlug) {
  const signedIn = SIGNED_IN_ENV.every((key) => env[key]);
  const reason = `${SIGNED_IN_ENV.join(", ")} are not all set`;
  const page = (name, template, auth) => ({ name, template, auth, skipped: auth === "signed-in" && !signedIn, reason: auth === "signed-in" && !signedIn ? reason : null });
  return [
    page("home", "/", "public"),
    page("ingredients", "/ingredients", "public"),
    page("starter", `/starters/${starterSlug}`, "public"),
    page("recipe list", "/recipes", "signed-in"),
    page("recipe editor", "/recipes/:id", "signed-in"),
    page("batch", "/batches/:id", "signed-in"),
    page("dashboard", "/", "signed-in"),
  ];
}

export function budgets(baseline, margin) {
  return Object.fromEntries(
    METRICS.filter((metric) => baseline[metric] !== null && baseline[metric] !== undefined).map((metric) => {
      const scale = 10 ** PRECISION[metric];
      return [metric, Math.ceil(Math.round(baseline[metric] * margin * scale * 1e6) / 1e6) / scale];
    }),
  );
}

export function overBudget(result, limits) {
  return Object.keys(limits).filter((metric) => result[metric] !== null && result[metric] > limits[metric]);
}

export function serialise(pages) {
  const clean = pages.map((page) => Object.fromEntries(ALLOWED.filter((key) => key in page).map((key) => [key, page[key]])));
  return JSON.stringify(clean, null, 2);
}

export function table(pages) {
  const header = ["page", "template", "LCP ms", "CLS", "TBT ms", "INP ms", "total KB", "JS KB", "requests"];
  const num = (value, digits = 0) => (value === null || value === undefined ? "-" : value.toFixed(digits));
  const kb = (value) => (value === null || value === undefined ? "-" : (value / 1024).toFixed(0));
  const rows = pages.map((page) =>
    page.skipped
      ? [page.name, page.template, "skipped", "", "", "", "", "", ""]
      : [page.name, page.template, num(page.lcp), num(page.cls, 3), num(page.tbt), num(page.inp), kb(page.totalBytes), kb(page.jsBytes), String(page.requests)],
  );
  return [header, ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");
}
