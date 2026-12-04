# CLAUDE.md

Guidance for Claude Code sessions working in this repository.

Don't flatter me. Use radical candor. Tell me what I need to know even if I don't want to hear it.

## What Krausenbrew is

A homebrewing app: **design a recipe**, **manage ingredients**, **run the brew day** from it, **follow the batch to completion**. It replaces the Grainfather brewing community for its users: match Grainfather on calculation correctness, beat it on experience.

The project is also a portfolio piece about **how** the work is done. Every phase leaves a readable artifact behind (a decision record, a spec, a test suite).

## Where we are

**M3 · v1 build.** The app skeleton exists (S0, #28): Next.js App Router at the repo root, npm workspaces, `packages/brew-calc`, Vitest, Playwright, CI, and a Supabase config with no migrations yet. Features #7–#18 are built on it, one issue per PR. The phase plan and open decisions are in [docs/00-foundations.md](docs/00-foundations.md). Add a dependency or deploy target only when an issue asks for it; versions are pinned exactly.

Stack (accepted ADRs in `docs/phase-3/adr/`): Next.js App Router on Vercel, Supabase (Postgres + RLS + Auth), calc engine as a zero-dependency TypeScript package compiled by Next (`transpilePackages`), GitHub Issues + Project board.

Commands: `npm test` (unit + golden, no secrets), `npm run test:golden`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:e2e` (after `build`). `factory/checks.sh` runs all of them, the same as CI.

Auth (#9): Supabase Auth with Google and a 6-digit email code, cookie sessions through `@supabase/ssr` (`lib/supabase/`, `/sign-in`, `/auth/callback`, `/recipes`). Env vars are listed in `.env.example`: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (without them the app builds and `/sign-in` shows "not connected"), plus the Google client id and secret read by `supabase/config.toml`. App code never reads a service-role key (`scripts/check-client-bundle.mjs` checks the build). RLS tests are pgTAP in `supabase/tests/database/`; they and the Supabase Playwright specs (`e2e/sign-in-supabase.spec.ts`, skipped without env vars) run only in the `supabase` CI job (`supabase start` needs Docker), not in `npm test`.

Equipment (#10): `/equipment` (signed in) edits the owner's `equipment_profile` document row (`supabase/migrations/`, ADR 0002 shape, check constraints on `body`), seeded from the Brew Monk 30L preset in `lib/equipment/` (proven equal to the golden fixture by a unit test) and previewing volumes from `@krausenbrew/brew-calc`. Its DB-to-engine integration test (`lib/equipment/integration.test.ts`) and `e2e/equipment.spec.ts` skip without Supabase env vars and run in the `supabase` CI job.

Batch (#18): "Brew this" on `/recipes/<id>` creates a `planned` `batch` document (`/batches/<id>`) holding a frozen `recipe_snapshot` (recipe, equipment, water profiles) and `calc_snapshot` (engine numbers); a database trigger rejects any change to the snapshots or `engine_version`. Brew date and notes autosave through the outbox. Readings (`reading` rows, ADR 0002 shape) are insert-only: OG/FG are added through the generic outbox `insert_row` op (IndexedDB `rows` store, `on conflict (id) do nothing`, allow-list in `lib/outbox/supabase-transport.ts`) and a correction is a new reading. `save_document` accepts `recipe` and `batch`. pgTAP in `supabase/tests/database/08-batch-and-reading.test.sql`; `lib/batch/integration.test.ts` and `e2e/batch-log.spec.ts` skip without Supabase env vars and run in the `supabase` CI job.

Brew day (#17): `/batches/<id>/brew-day` (signed in) is a separate surface in `app/batches/[id]/brew-day/`, linked once from the batch page. `generateSteps` in `lib/batch/brew-day.ts` turns the frozen `recipe_snapshot` and `calc_snapshot` into ordered steps with stable ids (`mash-water`, `hop-<lineId>`); it computes nothing and states no gravity but the expected OG. Ticked step ids are the optional `ticked` array in the batch body (no migration; ids no longer in the list are ignored) and save through the outbox like other batch edits, so they work offline. `useWakeLock` keeps the screen on and re-acquires on `visibilitychange`; there are no timers. Core ESLint `no-restricted-imports` blocks (`eslint.config.mjs`) stop the folder importing `app/recipes/`, `batch-view` or `batch-editor` and stop `app/recipes/` importing the folder; `lib/isolation-rule.test.ts` proves it. `e2e/brew-day.spec.ts` skips its signed-in tests without Supabase env vars and runs in the `supabase` CI job.

Catalogue (#11): `packages/catalog` holds hand-authored generic fermentables, hops and yeasts as JSON, every item with `source_name`, `source_url`, `retrieved_at`, `basis` and a `verified` flag (all rows are `verified: false`: authored from general knowledge, not checked against a cited source, so do not treat the numbers as sourced until flagged); each data file needs a row in `docs/phase-2/ingredient-data-sources.md` §8 (`verified` only if all rows are, else `authored-unverified`) and no Grainfather, supplier, Brewtarget or BJCP data goes in. `packages/brew-calc` has the input validator (`validateFermentable`, `validateHop`, `validateYeast`) that the catalogue tests and the `/library` form both use. `custom_ingredient` and `style` are owner-RLS document tables (`supabase/migrations/`, pgTAP files `04` and `05`); `/library` (signed in) searches the catalogue plus the owner's rows and creates custom ingredients and styles, showing colour in EBC (stored as °L, EBC = °L × 1.97). Catalogue and validator tests run in `npm test`; the pgTAP files, `lib/library/integration.test.ts` and `e2e/library.spec.ts` run in the `supabase` CI job.

Recipes (#12): `/recipes` lists the owner's recipes and starts new ones; `/recipes/[id]` is the editor (name, style, equipment, batch/boil, fermentable, hop and yeast lines from `@krausenbrew/catalog` and `custom_ingredient`, live OG/IBU/EBC from `@krausenbrew/brew-calc`). The body's optional `mashSteps` (1 to 10 steps of `{ id, temperatureC, timeMin }`, 30 to 80 °C, edited in the Mash steps section and listed by the brew-day generator) feed `calculateRecipe`; bodies without it load as one 66 °C step with identical numbers. There is no save button: edits go through the write-ahead outbox in `lib/outbox/` (IndexedDB draft per user, sync loop, `save_document` RPC, `client_event` rows; ADR 0005), and the header shows the ADR 0005 §8 status text, never "Saved" while an edit is staged, pending or unacknowledged (`pending` and `no-local-store` show "Saving…" at once; `synced` shows "Saved"). The editor asks for `navigator.storage.persist()` once on open (`lib/outbox/persist.ts`). The `recipe`, `document_revision` and `client_event` tables, `save_document` and the `pilot_s3` view are in `supabase/migrations/20261205120000_recipe_and_save_document.sql`, tested by `supabase/tests/database/06-recipe-and-save-document.test.sql`. The outbox unit tests (`lib/outbox/*.test.ts`) run in `npm test`; `lib/outbox/integration.test.ts` and `e2e/recipe-editor.spec.ts` skip without Supabase env vars and run in the `supabase` CI job. Two tabs (#64): `/recipes/[id]` takes the Web Lock `doc:recipe:<id>` through `lib/outbox/doc-lock.ts` and only the holder tab is editable; a second tab shows the recipe read-only (`<fieldset disabled>`, Brew this `aria-disabled`) with "Open in another tab: edit here instead", which asks the holder over a `BroadcastChannel` to commit staged edits, sync and drop the document (`Outbox.release`) before releasing the lock, and the requester then reloads the server row and the draft. A waiting tab takes over when the holder closes; without `navigator.locks` or `BroadcastChannel` the editor behaves as before. Tests: `lib/outbox/doc-lock.test.ts`, `app/recipes/[id]/recipe-editor-lock.test.tsx`; `e2e/recipe-two-tabs.spec.ts` skips without Supabase env vars and runs in the `supabase` CI job. A shared nav (`app/app-nav.tsx`) shows for signed-in pages.

Misc (#68): the recipe body's optional `misc` array (at most 30 lines of `{ id, name, amount, unit, stage, timeMin, notes }`: name 1 to 100 trimmed characters, amount above 0 up to 1000 in g, kg, ml, l, tsp, tbsp or each, stage mash, boil, whirlpool, fermentation or packaging, `timeMin` null or a whole 0 to 300 only for mash and boil, notes up to 500 characters) is edited in the Misc section of `/recipes/[id]` (`app/recipes/[id]/misc-section.tsx`, `lib/recipe/misc.ts`). It is informational only: no calculation, shopping list or brew-day step reads it (it rides along in a batch's `recipe_snapshot`), and old bodies load with an empty list and no migration. Tests: `lib/recipe/body.test.ts`, `lib/recipe/misc.test.ts`, `lib/recipe/calc.test.ts`, `app/recipes/[id]/misc-section.test.tsx`; `e2e/misc.spec.ts` skips without Supabase env vars and runs in the `supabase` CI job.

Live numbers (#13): the editor's Numbers section shows OG, FG (labelled an estimate, following the recipe's mash steps), ABV, IBU, EBC and the four volumes, all from `calculateRecipe` through `lib/recipe/calc.ts`, and the selected own style's ranges with an accessible out-of-range marker (`lib/recipe/style-fit.ts`). `ebcToSrm` lives in `@krausenbrew/brew-calc`; `lib/library/colour.ts` only wraps it. ESLint fails on the brewing constants (131.25, 1.4922, 0.000125, 1.65, 4.15) and on `/math` imports outside `packages/brew-calc`. `e2e/live-calculations.spec.ts` skips without Supabase env vars and runs in the `supabase` CI job.

Shopping list (#16): `/batches/<id>/shopping-list` (signed in, read-only server page in `app/batches/[id]/shopping-list/`) lists what to buy from the batch's frozen `recipe_snapshot`, linked from the batch and brew-day pages. `buildShoppingList` and `shoppingListText` in `lib/batch/shopping-list.ts` merge lines by `ref` (kind + id) or trimmed case-insensitive name, then round the sums: fermentables kg to 2 dp (whole grams under 1 kg), hops g to 0 dp, salts g to 2 dp (mash + sparge), yeast one pack per line. `amount` and `SALT_NAME` live in `lib/batch/format.ts`, shared with the brew-day steps. Copy writes plain text to the clipboard; Print uses `window.print()` and a print stylesheet hides the nav. No misc, prices or stock. `e2e/shopping-list.spec.ts` skips its signed-in tests without Supabase env vars and runs in the `supabase` CI job.

Water (#15): `/water` (signed in) manages the owner's `water_profile` document rows (ADR 0002 shape: Ca, Mg, Na, Cl, SO4, HCO3 in ppm, each 0..1000 as a check constraint; soft delete, version-checked saves) through `lib/water/` and `app/water/`. `/recipes/[id]` has a Water section: source and target pickers, grams of six salts for mash and sparge stored in the recipe body (`water`; older recipes without it load with the default), and result tables from `calculateWater` beside the target, recomputed live in the browser. HCO3 to alkalinity-as-CaCO3 goes through `bicarbonateToAlkalinity` in `packages/brew-calc`. `supabase/tests/database/07-water-profile.test.sql` and `e2e/water.spec.ts` (the signed-in tests) run only in the `supabase` CI job.

Substitution (#14): each hop and fermentable line in the recipe editor has a Substitute button (`app/recipes/[id]/substitute-panel.tsx`): pick from the add-panel search, then a Before/After preview of OG, IBU, colour and style fit from `computeNumbers`, with Keep amount (and Keep IBU for hops, in 0.1 g steps). Accept is one `actions.edit(..., "now")` through `lib/recipe/substitute.ts`; Cancel and Escape change nothing. Keep IBU comes from `hopMassForSameIbu` in `packages/brew-calc/src/recipe.ts` (built on `tinsethHopIbu`, `null` for dry hops or a replacement with no bitterness). Tests: `packages/brew-calc/test/unit/hop-substitution.test.ts`, `app/recipes/[id]/substitute-panel.test.tsx`; `e2e/substitution.spec.ts` skips without Supabase env vars and runs in the `supabase` CI job.

Conflict notice (#65): when the outbox overwrites a newer server version, `Outbox.conflict(table, id)` holds the overwritten `{ body, version }` in memory (cleared by `dismissConflict`; no new IndexedDB state). After a reload `app/recipes/[id]/page.tsx` reads the newest `conflict_overwritten` `document_revision` (`loadConflictRevision`), and `conflictFromRevision` in `lib/recipe/compare.ts` accepts it only while the recipe version is the revision version + 1 and the body validates; the in-memory conflict wins. The writable editor then shows `app/recipes/[id]/conflict-notice.tsx`: a `role="status"` notice with Compare (read-only table from the pure `compareBodies`, name, style, equipment, batch size, boil time and the four line kinds; water salts and mash steps are not compared), Restore other version and Dismiss. Restore first flushes the pending edit, then `Outbox.keep` calls the `keep_revision` RPC (`supabase/migrations/20261208120000_keep_revision.sql`, idempotent, version-checked, recipes only) so the replaced version is always saved as a `restore_replaced` `document_revision`; if that fails the Restore is refused and the notice stays. Only then does one `edit(..., "now")` apply the other body through the outbox (the app never writes a revision itself). There is still no history UI, so the replaced version cannot be reopened from the app after a reload. "Put back my version" re-applies it in memory until the next edit or a reload. Tests: `supabase/tests/database/09-keep-revision.test.sql`, `lib/recipe/compare.test.ts`, `app/recipes/[id]/conflict-notice.test.tsx`, `lib/outbox/outbox.test.ts`, `lib/outbox/supabase-transport.test.ts`; `e2e/recipe-conflict.spec.ts` skips without Supabase env vars and runs in the `supabase` CI job.

## Read first

1. [wiki/index.md](wiki/index.md): every settled decision and convention. `wiki/AGENTS.md` is the wiki's schema; follow it when writing there.
2. [docs/00-foundations.md](docs/00-foundations.md): phase plan, decisions D1–D10.
3. The document for your area: `docs/phase-2/` (brewing calculations, ingredient data, standards, golden fixtures), [docs/software-factory.md](docs/software-factory.md) (dev workflow).

## Invariants already settled

Changing one of these is a decision, not a refactor. Record it in `wiki/decisions/` first.

1. **The calc engine computes every number.** OG, FG, ABV, IBU, colour and volumes come from deterministic, tested code. An LLM may propose ingredients and process, **never** a number. See [[calc-engine-owns-the-numbers]].
2. **Grainfather is the calibration oracle, not a data source.** Parity is proven by golden fixtures exported from the user's own recipes. Grainfather's ingredient database is never copied. See [[grainfather-as-oracle]].
3. **Ingredient and style data are used only within their licence.** Every data source has a verified licence/terms entry in `docs/phase-2/ingredient-data-sources.md` before it's used. Copyrighted reference material (PDFs, papers) stays out of git (`docs/*.pdf` is ignored).
4. **Docs live in the repo.** Long-term context goes in `wiki/`, never in a place cloud sessions can't see. See [[docs-in-repo]].

Carried over from liesi; they become binding when the relevant phase lands:
- Recipes are private/unlisted by default; publishing is a separate explicit act.
- The brew-day surface is a separate product from the recipe page and shares no components with it.
- Timers are wall-clock (`endsAt - Date.now()`), never interval counters. The screen stays awake (wake lock re-acquired on `visibilitychange`).

## Proof, verification, comments (hard rule)

- **Every PR has a `## Proof` section** (template: `.github/pull_request_template.md`): what changed, how its impact was proven (exact commands and output, fixture diffs, screenshots or preview route), and how to verify it. No proof, no merge.
- **Until v1 works (user, 2026-12-03):** the factory approver merges low/medium-risk work; the coordinator merges escalated work after reading its proof. Every judgment call made without the user goes into [docs/review-later.md](docs/review-later.md), which the user reviews afterwards.
- **Minimal code comments.** A comment never justifies a change; proof does. See [[proof-over-comments]].

## Agent-ready rules (cloud-first)

Work must be doable from a Claude Code cloud session started on a phone:

1. Everything a session needs is in the repo. No knowledge lives only on a laptop.
2. `npm install && npm test` passes in a fresh clone **without secrets**.
3. An issue is **Ready** only when its acceptance criteria can be verified by an agent without asking the user.
4. The PR's Vercel preview is the review surface.

## Working with other sessions

- One **coordinator** session assigns work; **worker** sessions do one task each. A worker touches only the files its brief names.
- Commit or push only when the brief or the user says so. Never commit to `main` directly once the GitHub remote exists; use a branch + PR.
- Before changing the wiki, read `wiki/AGENTS.md`. Update `wiki/index.md` and append to `wiki/log.md` in the same change.

## Software factory

Installed under `.claude/` and `factory/`. `factory/checks.sh` is real since S0 and gates every job, but the factory stays **idle** until the remaining conditions in [docs/factory-workflow.md](docs/factory-workflow.md) §3 are met. Adaptation plan and open proposals: [docs/software-factory.md](docs/software-factory.md). Don't run `/factory run` or create GitHub labels for it until the user approves.
