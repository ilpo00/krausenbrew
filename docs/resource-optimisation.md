# Resource optimisation: cost and headroom

Issue #173, first slice. A table of what Krausenbrew uses against what each plan allows, and ranked follow-up issues. Nothing here was measured live: figures come from the coordinator's read-only data on the issue (2026-12-09), `docs/performance/` and the repo. Values nobody could read are marked for the user. No hosted setting changed and no issue is filed.

Source values: `issue` (the coordinator's data comment on #173), `repo` (a file in this repository), `user dashboard` (a value the user reads and fills in).

## Supabase (free tier)

| Item | Current | Limit | Percent used | Headroom | Source |
|---|---|---|---|---|---|
| Database size | 12.8 MB | 500 MB | 2.6% | 487.2 MB free | issue |
| Auth users | 1 | read from the Supabase dashboard by the user | unknown | unknown | issue |
| Rows: recipes | 2 | no row limit; counted against database size | 2.6% (size) | see database size | issue |
| Rows: batches | 3 | no row limit; counted against database size | 2.6% (size) | see database size | issue |
| Rows: client events | 2 | no row limit; counted against database size | 2.6% (size) | see database size | issue |
| Rows: `recipe_generation` | 0 | no row limit; counted against database size | 2.6% (size) | no generation recorded yet | issue |
| File storage | read from the Supabase dashboard by the user | read from the Supabase dashboard by the user | unknown | unknown | user dashboard |
| Egress | read from the Supabase dashboard by the user | read from the Supabase dashboard by the user | unknown | unknown | user dashboard |
| Auth monthly active users | read from the Supabase dashboard by the user | read from the Supabase dashboard by the user | unknown | unknown | user dashboard |

Row counts above are 1 auth user, 2 recipes, 3 batches, 2 client events and 0 `recipe_generation` rows, all dated 2026-12-09 from the coordinator's read-only query. Per-owner row caps exist (see `supabase/migrations/20261216120000_body_size_and_row_caps.sql`); they are not applied to the hosted database yet.

## Vercel (Hobby plan, auto-deploy of main)

Page weight at 390 px, simulated slow 4G, quoted as in `docs/performance/baseline.md` (local build, median of 3 runs; transfer sizes).

| Item | Current | Limit | Percent used | Headroom | Source |
|---|---|---|---|---|---|
| Home `/`: JS KB | 161 KB (216 KB total) | no plan limit; budget 194 KB (proposed, not enforced) | 83% of budget | 33 KB to budget | repo |
| Ingredients `/ingredients`: JS KB | 143 KB (224 KB total) | no plan limit; budget 172 KB | 83% of budget | 29 KB to budget | repo |
| Starter `/starters/citra-pale-ale`: JS KB | 146 KB (203 KB total) | no plan limit; budget 176 KB | 83% of budget | 30 KB to budget | repo |
| Recipe list `/recipes`: JS KB | 222 KB (280 KB total) | no plan limit; budget 267 KB | 83% of budget | 45 KB to budget | repo |
| Recipe editor `/recipes/:id`: JS KB | 261 KB (316 KB total), LCP 2868 ms | no plan limit; budget 313 KB | 83% of budget | 52 KB to budget; only page above the 2.5 s LCP line | repo |
| Batch `/batches/:id`: JS KB | 239 KB (297 KB total) | no plan limit; budget 287 KB | 83% of budget | 48 KB to budget | repo |
| Dashboard `/` signed in: JS KB | 238 KB (299 KB total) | no plan limit; budget 285 KB | 83% of budget | 47 KB to budget | repo |
| Function invocations | read from the Vercel dashboard by the user | read from the Vercel dashboard by the user | unknown | unknown | user dashboard |
| Bandwidth | read from the Vercel dashboard by the user | read from the Vercel dashboard by the user | unknown | unknown | user dashboard |

## GitHub Actions

| Item | Current | Limit | Percent used | Headroom | Source |
|---|---|---|---|---|---|
| CI run-minutes, last 100 runs | about 358 min (about 3.6 min per run) | none: the repo is public, so minutes are free | not applicable | the figure is wait time, not cost | issue |

Per PR: not measured. 3.6 min per run counts runs, not PRs; a PR has several runs. A read-only `gh run list --workflow CI --limit 100 --json event,startedAt,updatedAt` on 2026-12-09 gave about 5.0 min wall time per `pull_request` run (65 runs) and about 0.9 min per `push` run (35 runs), 357 min in all (wall time from start to last update, which can differ from run-minutes).

## DeepSeek (recipe generation)

Formula, per generation: `cost = input_tokens x input price + output_tokens x output price`, with each price per million tokens.

- Input price: 0.3 USD per Mtok
- Output price: 1.2 USD per Mtok

These are `DEEPSEEK_PRICE_USD_PER_MTOK` in `lib/recipe-gen/deepseek.ts` (peak list price). The user confirms them against DeepSeek's price page. The adapter computes `cost_usd` and `recipe_generation` records `input_tokens`, `output_tokens` and `cost_usd` per generation.

Worked example with assumed token counts (not measured): an assumed 6,000 input tokens and 3,000 output tokens cost 6,000 x 0.3 / 1,000,000 + 3,000 x 1.2 / 1,000,000 = 0.0018 + 0.0036 = 0.0054 USD. At an assumed 1,000 generations that is 5.40 USD.

| Item | Current | Limit | Percent used | Headroom | Source |
|---|---|---|---|---|---|
| DeepSeek spend recorded | 0 USD (0 rows) | none set | not applicable | no generation recorded yet | issue |
| Input price | 0.3 USD per Mtok | not applicable | not applicable | user confirms against DeepSeek's price page | repo |
| Output price | 1.2 USD per Mtok | not applicable | not applicable | user confirms against DeepSeek's price page | repo |
| Monthly cost cap | 0 USD spent | set by the user at open beta | 0% | the whole cap, once set | issue |

## Ranked follow-up issues

Ranked by the numbers above. Nothing is filed or labelled; paste the body into a new issue if wanted.

1. **Recipe editor LCP of 2.9 s**
   - Why: 2868 ms against about 910 ms on every other page; the only page past the 2.5 s line.
   - Saves: Vercel bandwidth and user wait time on the page that matters most.
   - Body: "The recipe editor's LCP is 2868 ms at 390 px (`docs/performance/baseline.md`), three times every other page. Find what the editor paints last and why, and bring it under 2500 ms. Acceptance: re-run `npm run perf` and record the new editor row."
2. **Cut JavaScript on the signed-in pages**
   - Why: the recipe editor ships 261 KB, the batch page 239 KB and the dashboard 238 KB, the three heaviest pages.
   - Saves: Vercel bandwidth.
   - Body: "Signed-in pages ship 222 to 261 KB of JavaScript (`docs/performance/baseline.md`). List what the shared and per-page chunks hold, lazy-load what the first paint does not need, and record before and after JS KB in `docs/performance/bundles.md`."
3. **Set and enforce the generation cap**
   - Why: spend is 0 USD with 0 rows, so the cap is free to set now, and the worked example shows 5.40 USD per 1,000 generations at assumed sizes.
   - Saves: DeepSeek spend.
   - Body: "Decide the monthly request limit (`request_limit` ships NULL), apply the counter migration `20261215120000_recipe_generation_counter.sql` to the hosted project, and rename or remove `RECIPE_MONTHLY_COST_CEILING_USD`. See `docs/features/recipe-creator.md` and `docs/review-later.md` rows 204 and 205."
4. **Read the Vercel and Supabase dashboards into this doc**
   - Why: function invocations, bandwidth, storage, egress and auth are unknown; the headroom table cannot be finished without them.
   - Saves: Vercel and Supabase headroom (it finds out whether any limit is near).
   - Body: "Read function invocations and bandwidth from the Vercel dashboard and storage, egress and auth from the Supabase dashboard, and fill the 'read from the ... by the user' rows in `docs/resource-optimisation.md`."
5. **Apply and check the row caps on the hosted database**
   - Why: database size is 2.6% of 500 MB today; `client_event` and `document_revision` are the tables that grow without a user acting.
   - Saves: Supabase database size.
   - Body: "Run read-only row counts on the hosted database, confirm the caps in `20261216120000_body_size_and_row_caps.sql` fit them, apply the migration with the user's OK, and record the counts here."

## Data sources and gaps

- `issue`: Supabase database size, auth user and row counts, CI run-minutes (coordinator's read-only data, 2026-12-09), DeepSeek spend of 0 USD.
- `repo`: bundle and page weight (`docs/performance/baseline.md`, `results.json`), DeepSeek prices (`lib/recipe-gen/deepseek.ts`).
- `user dashboard`, left for the user: Vercel function invocations and bandwidth; Supabase storage, egress, auth limits and auth monthly active users; the DeepSeek price confirmation; the monthly cost cap value; a per-PR CI figure.
- Percent of budget on Vercel rows is the baseline over the proposed budget (baseline x 1.2, not enforced); Vercel Hobby sets no per-page limit.
