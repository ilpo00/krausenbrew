# Performance baseline (390 px, simulated slow 4G, 4x CPU)

Issue #172, first slice. These numbers are the baseline: later runs are compared against them.

## Run

| | |
|---|---|
| Date | 2026-12-09 |
| Commit | `8f01895` (base of the branch) plus the uncommitted `npm run perf` script of this slice; no app code differs |
| Command | `npm run build && npm run perf` with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_MAILPIT_URL` set to a local `supabase start` stack (the build needs them too) |
| Lighthouse | 13.7.0, performance category only, mobile form factor, 390 x 844 at 3x, throttling method `simulate`, slow 4G (RTT 150 ms, 1.6 Mbit/s down), CPU slowdown 4x |
| Browser | Chromium 1255 from Playwright 1.65.2, headless |
| Node | v24.14.1 |
| Machine | Apple M2, 8 cores, macOS 27.2 |
| Server | `next start` on a free port, production build, fake recipe model, same machine |
| Supabase | local (Docker), not hosted; signed-in pages use a throwaway local account that the script creates and never records |
| Runs | 3 per page; each number is the median of the 3 |

Nothing here was measured against production or the hosted database.

## Baseline

| page | template | LCP ms | CLS | TBT ms | INP ms | total KB | JS KB | requests |
|---|---|---|---|---|---|---|---|---|
| home | / | 908 | 0.001 | 39 | - | 216 | 161 | 21 |
| ingredients | /ingredients | 906 | 0.000 | 25 | - | 224 | 143 | 39 |
| starter | /starters/citra-pale-ale | 910 | 0.000 | 39 | - | 203 | 146 | 23 |
| recipe list | /recipes | 919 | 0.000 | 26 | - | 280 | 222 | 27 |
| recipe editor | /recipes/:id | 920 | 0.000 | 35 | - | 322 | 261 | 29 |
| batch | /batches/:id | 957 | 0.000 | 65 | - | 297 | 239 | 29 |
| dashboard (signed in) | / | 916 | 0.000 | 28 | - | 299 | 238 | 30 |

The raw summary is `results.json` next to this file. INP is `-` (null): Lighthouse reports it only for interactions, and a page-load run has none. Total and JS KB are transfer sizes; the home pages also count the `/` document.

The recipe editor row was re-measured on 2026-12-09 at commit `9614085` plus the RecipeView remount key (same environment, local Supabase) after the editor began painting the server recipe read-only while it opens; it was 2868 ms LCP before. See [recipe-editor-lcp.md](recipe-editor-lcp.md). The other rows are from the original run.

All seven pages were measured. Nothing is listed as not measured.

### Update for #211 (JavaScript trim)

The home, ingredients and starter rows and their budgets were re-measured on the #211 branch (same environment as above, 3 runs, median); the table above holds the new numbers. The other four rows (recipe list, recipe editor, batch, dashboard) keep the original baseline values and were not re-measured for the record. The #211 run of those pages, for reference: recipe list 222 KB JS, recipe editor 261, batch 239 (unchanged); dashboard 256 KB JS against 238 (+18 KB, 6 more requests): the dashboard now loads its three client components as separate lazy chunks. Before and after for the three pages is in [bundles.md](bundles.md). The old numbers for those three were: home 238 JS KB (292 total), ingredients 143 (224), starter 228 (285).

## Proposed budgets

Baseline x 1.2, rounded up (CLS to 3 decimals, everything else to whole units). **Budgets are not enforced yet**: nothing in CI, `npm test` or the gate reads them.

| page | LCP ms | CLS | TBT ms | total KB | JS KB | requests |
|---|---|---|---|---|---|---|
| home | 1090 | 0.002 | 47 | 259 | 194 | 26 |
| ingredients | 1087 | 0 | 30 | 269 | 172 | 47 |
| starter | 1093 | 0 | 47 | 244 | 176 | 28 |
| recipe list | 1103 | 0 | 31 | 336 | 267 | 33 |
| recipe editor | 1105 | 0 | 42 | 387 | 314 | 35 |
| batch | 1149 | 0 | 78 | 356 | 287 | 35 |
| dashboard | 1099 | 0 | 33 | 359 | 285 | 36 |

A CLS budget of 0 and TBT budgets under 35 ms are too tight to enforce on a laptop: when budgets are enforced, floor CLS at 0.01 and TBT at 100 ms.

## Findings (candidates for issues; none opened)

- The recipe editor's LCP was 2.9 s, three times every other page; fixed, see [recipe-editor-lcp.md](recipe-editor-lcp.md).
- Every page ships 143 to 261 KB of JavaScript, including static public pages (`/ingredients` 143 KB, a starter 228 KB). Candidate issue: how much of the shared bundle a public page needs.
- Variance: in a one-run trial, home TBT was 189 ms against 23 ms in the baseline's median. TBT on this machine is noisy; use the median of at least 3 runs.
- LCP sits near 0.9 s on six pages. That is close to the floor of the simulated network (RTT plus one round trip for the document), so the throttled run says little about the server's speed.
- CLS is 0 on every page except home (0.001).
- Database: see [query-plans.md](query-plans.md). Every query is under 1 ms on the local stack with seeded volume; no finding.

## Follow-up slices (not done here)

1. Brew-day page on a slow device (CPU and memory profile for a long session, wake lock, timers).
2. API latency, including the generate route against the live model (needs keys and a cost decision).
3. Query plans on the hosted database or a larger seeded local one, and re-running them when a migration changes an index.
4. CI enforcement of the budgets, once the numbers stay stable across several runs.
5. INP: a scripted interaction run (editing an ingredient amount) in Lighthouse's user-flow mode.
