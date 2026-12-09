import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { SIGNED_IN_ENV, buildPageList, lighthouseConfig, medianSummary, serialise, summarise, table } from "./perf-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const RUNS = Number(process.env.PERF_RUNS ?? 3);
const OUT = process.env.PERF_OUT ?? `${root}docs/performance/results.json`;
const SALTS = { gypsum: 0, calciumChloride: 0, epsomSalt: 0, canningSalt: 0, bakingSoda: 0, slakedLime: 0 };

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitFor(url) {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`The server did not answer at ${url}`);
}

async function readCode(mailpit, address) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const list = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`);
    const { messages } = await list.json();
    if (messages.length > 0) {
      const { Text } = await (await fetch(`${mailpit}/api/v1/message/${messages[0].ID}`)).json();
      const match = Text.match(/\b(\d{6})\b/);
      if (match) return match[1];
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("No sign-in code arrived");
}

async function seedSignedIn(chromium, chromePath, origin) {
  const { createClient } = await import("@supabase/supabase-js");
  const browser = await chromium.launch({ executablePath: chromePath });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const address = `perf-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
    await page.goto(`${origin}/sign-in`);
    await page.getByLabel("Email").fill(address);
    await page.getByRole("button", { name: "Email me a code" }).click();
    await page.getByLabel("6-digit code").fill(await readCode(process.env.SUPABASE_MAILPIT_URL, address));
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(/\/recipes$/);

    const cookies = await context.cookies();
    const auth = cookies
      .filter((cookie) => /-auth-token(\.\d+)?$/.test(cookie.name))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((cookie) => decodeURIComponent(cookie.value))
      .join("");
    const raw = auth.startsWith("base64-") ? Buffer.from(auth.slice(7), "base64url").toString() : auth;
    const api = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${JSON.parse(raw).access_token}` } },
    });

    await page.goto(`${origin}/equipment`);
    await page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 }).waitFor();
    const equipment = await api.from("equipment_profile").select("id").single();
    const recipeId = crypto.randomUUID();
    const body = {
      name: "Performance ale",
      styleId: null,
      equipmentProfileId: equipment.data.id,
      batchSizeL: 23,
      boilTimeMin: 60,
      fermentables: [{ id: "f0", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true }],
      hops: [{ id: "h0", name: "Pellet hop", form: "pellet", massG: 30, alphaAcidPercent: 6, use: "boil", timeMin: 60, temperatureC: null }],
      yeasts: [{ id: "y0", name: "Dry yeast", attenuation: 0.75 }],
      water: { sourceProfileId: null, targetProfileId: null, mashSalts: SALTS, spargeSalts: SALTS },
    };
    const created = await api.from("recipe").insert({ id: recipeId, name: body.name, schema_version: 1, equipment_profile_id: equipment.data.id, body });
    if (created.error) throw new Error(`Could not seed a recipe: ${created.error.message}`);
    await page.goto(`${origin}/recipes/${recipeId}`);
    await page.locator("#recipe-name").waitFor();
    await page.getByRole("button", { name: "Brew this" }).click();
    await page.waitForURL(/\/batches\/[0-9a-f-]{36}$/);
    const batchId = page.url().split("/").pop();
    return { recipeId, batchId, cookie: cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ") };
  } finally {
    await browser.close();
  }
}

async function main() {
  if (!existsSync(`${root}.next/BUILD_ID`)) {
    console.error("There is no production build. Run `npm run build` first (with the Supabase env vars set to measure signed-in pages).");
    process.exit(1);
  }
  const starters = JSON.parse(readFileSync(`${root}packages/catalog/data/starters.json`, "utf8")).items;
  const pages = buildPageList(process.env, starters[0].slug);

  const { chromium } = await import("@playwright/test");
  const chromePath = chromium.executablePath();
  const port = await freePort();
  const origin = `http://localhost:${port}`;
  const server = spawn(`${root}node_modules/.bin/next`, ["start", "-p", String(port)], {
    cwd: root,
    env: { ...process.env, RECIPE_MODEL_FAKE: "1", RECIPE_MODEL_PROVIDER: "fake", RECIPE_MONTHLY_COST_CEILING_USD: "1" },
    stdio: "ignore",
  });
  let chrome;
  try {
    await waitFor(`${origin}/`);
    const seeded = pages.some((page) => !page.skipped) && SIGNED_IN_ENV.every((key) => process.env[key])
      ? await seedSignedIn(chromium, chromePath, origin)
      : null;

    const { launch } = await import("chrome-launcher");
    const { default: lighthouse } = await import("lighthouse");
    chrome = await launch({ chromePath, chromeFlags: ["--headless=new", "--no-sandbox"] });

    const results = [];
    for (const page of pages) {
      if (page.skipped) {
        results.push(page);
        continue;
      }
      const path = page.template.replace(":id", page.name === "batch" ? seeded?.batchId : seeded?.recipeId);
      const flags = {
        port: chrome.port,
        output: "json",
        logLevel: "error",
        ...(page.auth === "signed-in" ? { extraHeaders: { Cookie: seeded.cookie } } : {}),
      };
      const summaries = [];
      for (let run = 0; run < RUNS; run++) {
        const result = await lighthouse(`${origin}${path}`, flags, lighthouseConfig);
        if (new URL(result.lhr.finalDisplayedUrl).pathname !== path) throw new Error(`${page.name} was redirected away from ${page.template}`);
        summaries.push(summarise(result.lhr));
      }
      results.push({ ...page, runs: RUNS, ...medianSummary(summaries) });
      console.error(`measured ${page.name}`);
    }

    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, `${serialise(results)}\n`);
    console.log(table(results));
  } finally {
    await chrome?.kill();
    server.kill();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
