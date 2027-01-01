# CLAUDE.md

Guidance for Claude Code sessions working in this repository.

Don't flatter me. Use radical candor. Tell me what I need to know even if I don't want to hear it.

## What Krausenbrew is

A homebrewing app: **design a recipe**, **manage ingredients**, **run the brew day** from it, **follow the batch to completion**. It replaces the Grainfather brewing community for its users: match Grainfather on calculation correctness, beat it on experience.

The project is also a portfolio piece about **how** the work is done. Every phase leaves a readable artifact behind (a decision record, a spec, a test suite).

## Where we are

**M3 · v1 build.** The app skeleton exists (S0, #28): Next.js App Router at the repo root, npm workspaces, `packages/brew-calc`, Vitest, Playwright, CI, and a Supabase config with no migrations yet. Features #7–#18 are built on it, one issue per PR. The phase plan and open decisions are in [docs/00-foundations.md](docs/00-foundations.md). Add a dependency or deploy target only when an issue asks for it; versions are pinned exactly.

Stack (accepted ADRs in `docs/phase-3/adr/`): Next.js App Router on Vercel, Supabase (Postgres + RLS + Auth), calc engine as a zero-dependency TypeScript package compiled by Next (`transpilePackages`), GitHub Issues + Project board.

Commands: `npm test` (unit + golden, no secrets), `npm run test:golden`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:e2e` (after `build`). `factory/checks.sh` runs all of them. `npm run eval:recipes -- --model fake` rewrites the recipe creator evaluation report (`npm test` fails when it is stale). CI has two required jobs, `checks` and `supabase` (pgTAP, integration and signed-in e2e).

## Features

One file per feature in `docs/features/`, moved from this file:

- [Auth (#9)](docs/features/auth.md): Supabase Auth, sign-in, env vars, RLS tests
- [Account (#234)](docs/features/account.md): `/account`, both sign-outs, Download my data, display name, Delete account (#235)
- [Equipment (#10)](docs/features/equipment.md): equipment profile, Brew Monk preset
- [Batch (#18)](docs/features/batch.md): batch page, readings, one writer per browser
- [Brew day (#17)](docs/features/brew-day.md): brew-day steps, ticks, wake lock, isolation
- [Catalogue (#11)](docs/features/catalogue.md): ingredient catalogue, validator, library
- [Starters (#130, #135)](docs/features/starters.md): starter recipes as catalogue data, `starterToBody`, pages, Start from this
- [Ingredients (#138)](docs/features/ingredients.md): public `/ingredients` pages from the catalogue, `ingredientToBody`, Start a recipe with this
- [Workbench (#133)](docs/features/workbench.md): ingredient sliders on a starter, live numbers strip, hosted on `/`
- [Recipes (#12)](docs/features/recipes.md): recipe editor, outbox, mash steps, two tabs
- [Misc (#68)](docs/features/misc.md): misc lines in recipe, brew day and shopping list
- [Fermentation (#76)](docs/features/fermentation.md): fermentation steps
- [Live numbers (#13)](docs/features/live-numbers.md): Numbers section, style fit, ESLint constants
- [Shopping list (#16)](docs/features/shopping-list.md): batch shopping list, copy and print
- [Water (#15)](docs/features/water.md): water profiles and salts
- [Substitution (#14)](docs/features/substitution.md): hop and fermentable substitution
- [Pack fit (#156)](docs/features/pack-fit.md): fit a hop amount to quarter packs in the recipe editor
- [Fit to target (#241)](docs/features/fit-to-target.md): fit IBU, OG or colour to a target in the recipe editor
- [Warnings](docs/features/warnings.md): non-blocking warnings on odd recipe settings
- [Result solvers (#132)](docs/features/result-solvers.md): IBU, OG and colour solvers in `brew-calc`
- [Serving (#190)](docs/features/serving.md): taps 1 and 2, `/serving` iPad display, Display mode, recipe taste scales
- [RAPT Pill](docs/features/rapt.md): data stream to `POST /api/rapt`, key on `/account`, gravity and temperature charts on the batch
- [Recipe creator (#140)](docs/features/recipe-creator.md): recipe intent, validator, `assembleRecipe`, `FakeModel`, `POST /api/recipes/generate`, `/recipes/create` page (DeepSeek Flash adapter, off until its env vars are set on Vercel; e2e test switch)
- [Conflict notice (#65)](docs/features/conflict-notice.md): overwritten version, Compare, Restore
- [Re-auth dialog (#83)](docs/features/re-auth.md): sign in again from the recipe editor
- [Delete (#102)](docs/features/delete.md): recipe delete, `delete_recipe` RPC
- [Security headers (#106)](docs/features/security-headers.md): CSP and other response headers
- [Navigation (#131)](docs/features/navigation.md): signed-in `AppNav`, signed-out public bar and footer
- [Theme](docs/features/theme.md): light and dark, the switch in the bar, Appearance on `/account`
- [Home (#134)](docs/features/home.md): public `/` for signed-out visitors, signed-in dashboard (#137), golden proof figures
- [Performance (#172)](docs/features/performance.md): `npm run perf` Lighthouse baseline at 390 px, on demand only
- [Resource optimisation (#173)](docs/resource-optimisation.md): cost and headroom table, ranked follow-up issues
- [CI](docs/features/ci.md): change detection, which steps run, CI minutes
- [Software factory](docs/features/software-factory.md): defect ledger, criteria trace, generated Proof

## Read first

1. [wiki/index.md](wiki/index.md): every settled decision and convention. `wiki/AGENTS.md` is the wiki's schema; follow it when writing there.
2. [docs/00-foundations.md](docs/00-foundations.md): phase plan, decisions D1–D10.
3. The document for your area: `docs/phase-2/` (brewing calculations, ingredient data, standards, golden fixtures), [docs/software-factory.md](docs/software-factory.md) (dev workflow), and the `docs/features/` file for the feature you touch (see Features).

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
- **Until v1 works (user, 2026-12-03):** the factory merges low/medium-risk work by rule (`factory/bin/job decide`) after CI is green; the coordinator merges escalated work after reading its proof. Every judgment call made without the user goes into [docs/review-later.md](docs/review-later.md), which the user reviews afterwards.
- **Minimal code comments.** A comment never justifies a change; proof does. See [[proof-over-comments]].

## Agent-ready rules (cloud-first)

Work must be doable from a Claude Code cloud session started on a phone:

1. Everything a session needs is in the repo. No knowledge lives only on a laptop.
2. `npm install && npm test` passes in a fresh clone **without secrets**.
3. An issue is **Ready** only when its acceptance criteria can be verified by an agent without asking the user.
4. Vercel does not deploy `factory/**`, `docs/**` or `process/**` branches (`vercel.json`, free-tier limit); when a preview is needed, run `vercel deploy`.

## Working with other sessions

- One **coordinator** session assigns work; **worker** sessions do one task each. A worker touches only the files its brief names.
- Commit or push only when the brief or the user says so. Never commit to `main` directly once the GitHub remote exists; use a branch + PR.
- Before changing the wiki, read `wiki/AGENTS.md`. Update `wiki/index.md` and append to `wiki/log.md` in the same change.

## Software factory

Installed under `.claude/` and `factory/`; in use since the user's v1 mandate (2026-12-03). `factory/checks.sh` gates every job. Agent reviews are **paused** until v1 is ready to ship (user, 2026-12-05): `factory/config.json` routes no reviewers. Current focus: [docs/m3/v1-status.md](docs/m3/v1-status.md). Adaptation plan and open proposals: [docs/software-factory.md](docs/software-factory.md). `factory/bin/job` parks a job that is over its cost cap (default $6, `max_cost_usd_per_job` in `factory/config.json` overrides) in `needs-human` instead of starting a round.
