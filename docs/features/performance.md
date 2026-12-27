# Performance (#172)

`npm run perf` measures page weight and Core Web Vitals with Lighthouse at 390 px. It is on demand only: it is not part of `npm test`, `factory/checks.sh` or any workflow.

## Run it

```
npm run build        # set the env vars below first to measure signed-in pages
npm run perf
```

The script starts `next start` on a free port with the fake recipe model, runs Lighthouse (mobile, 390 px wide, simulated slow 4G, 4x CPU) three times per page, takes the median, stops the server, writes `docs/performance/results.json` and prints a table. `PERF_RUNS` sets the number of runs and `PERF_OUT` the output path. It fails with a message when `.next` is missing. It needs the Playwright Chromium (`npx playwright install chromium`).

Pages: `/`, `/ingredients` and the first starter, signed out. Signed in: the recipe list, one recipe editor, one batch and the dashboard. These need `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_MAILPIT_URL` from a local `supabase start` (as in [auth](auth.md)), and `NEXT_PUBLIC_EMAIL_SIGN_IN=1`, which is read at build time, so it must be set before `npm run build`; without them they are listed as skipped. The script signs in with a throwaway `perf-*@example.test` account through the sign-in page and Mailpit, seeds a recipe and a batch, and never writes the account, cookies or ids anywhere: output holds path templates (`/recipes/:id`) and the metrics only. Never point it at production.

Recorded per page: LCP, CLS, TBT, INP (null when Lighthouse has none; a page load has no interaction), total transfer bytes, JavaScript bytes, request count.

## Code

- `scripts/perf-lib.mjs`: pure helpers (summarise, normalise a URL, page list, budgets, serialiser, Lighthouse config), tested in `scripts/perf.test.ts`. It never imports `lighthouse`.
- `scripts/perf.mjs`: starts the server and the browser and runs Lighthouse.

## Baseline and budgets

[docs/performance/baseline.md](../performance/baseline.md) holds the baseline numbers, proposed budgets (baseline x 1.2, not enforced) and findings. To refresh it, run the two commands above on a quiet machine, copy the table into the doc with the date, commit sha and environment, and recompute the budgets with `budgets()` from `scripts/perf-lib.mjs`. [docs/performance/recipe-editor-lcp.md](../performance/recipe-editor-lcp.md) records why the recipe editor's LCP was 2.9 s and the fix. [docs/performance/query-plans.md](../performance/query-plans.md) has `EXPLAIN` plans from a seeded local stack.

## JavaScript on public pages (#211)

[docs/performance/bundles.md](../performance/bundles.md) lists what the shared and per-page chunks hold and the before and after JS KB for `/`, `/starters/citra-pale-ale` and `/ingredients`. Next loads every client module a route imports statically, rendered or not, so client components used only when signed in are loaded with `next/dynamic` (`app/dashboard-lazy.tsx`, `start-button-lazy.tsx` in the starter and ingredient folders). `scripts/perf.test.ts` checks the recorded limits in `results.json`: `/` 179 KB, a starter 171 KB, `/ingredients` 143 KB (a recorded shortfall: it is all shared framework code).

## Not covered

Brew day on a slow device, API latency (including the live recipe model), INP from real interactions, enforcement of budgets in CI.

[docs/resource-optimisation.md](../resource-optimisation.md) (#173) quotes these page weights in a cost and headroom table.
