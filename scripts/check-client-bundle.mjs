import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const FORBIDDEN = [
  "service_role",
  "SUPABASE_SERVICE_ROLE_KEY",
  "RECIPE_MODEL_PROVIDER",
  "RECIPE_MONTHLY_COST_CEILING_USD",
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "DEEPSEEK_API_KEY",
  "api.deepseek.com",
  "@anthropic-ai/sdk",
  "@google/genai",
  "@google/generative-ai",
  "@ai-sdk/",
  "node_modules/openai/",
];

export function findForbidden(dir) {
  const hits = [];
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const text = readFileSync(file, "utf8");
    for (const needle of FORBIDDEN) if (text.includes(needle)) hits.push({ file, needle });
  }
  return hits;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? ".next/static";
  const hits = findForbidden(dir);
  for (const { file, needle } of hits) console.error(`${needle} found in ${file}`);
  if (hits.length > 0) process.exit(1);
  console.log(`${dir}: no server-only secrets (service role, model provider, model keys including DeepSeek's, or SDKs)`);
}
