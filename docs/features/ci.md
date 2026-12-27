# CI

The first step of each (`scripts/ci-changes.mjs`) picks a mode and skips steps, so both still succeed. A code PR runs everything as before. A PR that changes only docs, wiki, factory, process or `.claude` files runs only the factory script checks (Python tests, `bash -n`, `py_compile`) and skips the Supabase steps; `supabase` steps run only when the PR touches `supabase/`, `lib/`, `app/`, `e2e/`, `packages/`, package files, root configs, `scripts/` or workflows. A push to `main` runs typecheck, unit tests and build only. `factory/bin/ci-minutes` prints the last 7 days of runs and a billed-minute estimate.

`npm run perf` (Lighthouse, [performance](performance.md)) is on demand only: no job or step runs it.

The `supabase` job retries `supabase start` once (after `supabase stop --no-backup`) when it fails, for Docker networking errors on the runner. Test failures are never retried. After pgTAP, one step starts a second, temporary auth container and checks that repeated wrong sign-in codes get a 429 ([auth](auth.md#sign-in-abuse-limits-201)).

`playwright.config.ts` has two projects: `chromium` runs every spec, and `chromium-new-look` runs the recipe editor specs listed in `NEW_LOOK_SPECS` again with the `ui=2` cookie, which lengthens the `supabase` job.
