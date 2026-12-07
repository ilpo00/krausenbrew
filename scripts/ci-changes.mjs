import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const NON_CODE = [
  /^docs\//,
  /^wiki\//,
  /^factory\//,
  /^process\//,
  /^\.claude\//,
  /^[^/]+\.md$/,
  /^\.github\/ISSUE_TEMPLATE\//,
  /^\.github\/pull_request_template\.md$/,
];

const SUPABASE = [
  /^supabase\//,
  /^lib\//,
  /^app\//,
  /^e2e\//,
  /^packages\//,
  /^package\.json$/,
  /^package-lock\.json$/,
  /^[^/]+\/package\.json$/,
  /^next\.config\.[^/]+$/,
  /^playwright\.config\.[^/]+$/,
  /^vitest\.config\.[^/]+$/,
  /^tsconfig\.json$/,
  /^\.nvmrc$/,
  /^scripts\//,
  /^\.github\/workflows\//,
];

const matches = (patterns) => (file) => patterns.some((p) => p.test(file));

export function classify(event, files) {
  if (event === "push") return { checks: "smoke", supabase: false };
  if (event !== "pull_request") return { checks: "full", supabase: true };
  return {
    checks: files.every(matches(NON_CODE)) ? "docs" : "full",
    supabase: files.some(matches(SUPABASE)),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const arg = (name) => {
    const i = args.indexOf(name);
    return i === -1 ? undefined : args[i + 1];
  };
  const event = process.env.GITHUB_EVENT_NAME ?? "";
  const base = arg("--base");
  const head = arg("--head");
  const files =
    base && head
      ? execFileSync("git", ["diff", "--name-only", `${base}...${head}`], { encoding: "utf8" })
          .split("\n")
          .filter(Boolean)
      : [];
  const { checks, supabase } = classify(event, files);
  const out = `checks=${checks}\nsupabase=${supabase}\n`;
  process.stdout.write(out);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, out);
}
