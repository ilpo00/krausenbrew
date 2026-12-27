# CI

The first step of each (`scripts/ci-changes.mjs`) picks a mode and skips steps, so both still succeed. A code PR runs everything as before. A PR that changes only docs, wiki, factory, process or `.claude` files runs only the factory script checks (Python tests, `bash -n`, `py_compile`) and skips the Supabase steps; `supabase` steps run only when the PR touches `supabase/`, `lib/`, `app/`, `e2e/`, `packages/`, package files, root configs, `scripts/` or workflows. A push to `main` runs typecheck, unit tests and build only. `factory/bin/ci-minutes` prints the last 7 days of runs and a billed-minute estimate.

`npm run perf` (Lighthouse, [performance](performance.md)) is on demand only: no job or step runs it.

The `supabase` job retries `supabase start` once (after `supabase stop --no-backup`) when it fails, for Docker networking errors on the runner. Test failures are never retried. After pgTAP, one step starts a second, temporary auth container and checks that repeated wrong sign-in codes get a 429 ([auth](auth.md#sign-in-abuse-limits-201)).

`playwright.config.ts` has two projects: `chromium` runs every spec, and `chromium-new-look` runs every spec again with the `ui=2` cookie, except `nav-v2`, `batch-v2`, `public-v2` and `ui-version` (they set v2 themselves), `nav` (v1 navigation, covered by `nav-v2`) and `security-headers` (not a journey). A new spec runs on both looks by default. A test that sets `ui` to both values itself, or checks behaviour only v1 has, skips in `chromium-new-look` with a reason.

Budget: the `supabase` job takes at most 15 minutes wall-clock (median of the PR's successful runs); actions minutes are free on this public repo.

| Job | Before, wall-clock | Before, billed | After, wall-clock | After, billed |
|---|---|---|---|---|
| `supabase` | median 9.4 min, range 9.1 to 10.6 (10 successful PR runs, 2026-12-27) | about 10 min | 13.2 min | 14 min |
| `checks` | median 2.3 min, range 2.1 to 4.4 (10 successful PR runs, 2026-12-28) | about 3 min | 3.0 min | 4 min |

After is from [run 52189024407](https://github.com/ilpo00/krausenbrew/actions/runs/52189024407) (PR #342, 2026-12-28): the `supabase` e2e step went from 482 s (392 tests) to 646 s (629 passed, 42 skipped), and the `checks` e2e step from 42 s to 72 s.
