---
type: decision
status: draft
updated: 2026-12-08
sources: [foundations-md]
tags: [ai, recipe, v2, provider]
---

# Recipe creator model: DeepSeek Flash

The user chose DeepSeek Flash (`deepseek-flash`) as the [[recipe-creator]]'s model on 2026-12-08, from the benchmark findings (`research/recipe-benchmark-r2/findings.md` on branch `claude/recipe-benchmark-r2-1e389b`, commit 9383bdc). Full record: `docs/phase-3/adr/0007-recipe-creator.md` (`## Open`).

- `lib/recipe-gen/deepseek.ts` calls DeepSeek's OpenAI-compatible chat API with plain `fetch` in JSON mode; no SDK, no new dependency. The model proposes intent only; the engine computes every number ([[calc-engine-owns-the-numbers]]).
- It is registered as provider `deepseek` and eval model `deepseek-flash`. Production stays `not_configured` until the user sets `RECIPE_MODEL_PROVIDER=deepseek`, `RECIPE_MONTHLY_COST_CEILING_USD` and `DEEPSEEK_API_KEY` on Vercel.
- Every failure is `model_failed`, with no key and no response body in any message. The key is server-only; the bundle check fails on `DEEPSEEK_API_KEY` and `api.deepseek.com`.
- Cost uses the peak list price (USD 0.30 input, 1.20 output per million tokens). The DeepSeek prepaid balance is the hard spending cap; no global ceiling is enforced in code (`docs/review-later.md`).

Open: the monthly cost ceiling value (user), and whether `deepseek-flash` matches DeepSeek's live model list.
