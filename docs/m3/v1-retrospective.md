# v1 retrospective (2026-12-06)

Scope: M3, from the S0 skeleton (2026-11-30) to the v1 wrap (2026-12-06). Figures come from `gh`, `factory/jobs/*/job.json` and git. Where I could not measure something, it says so. This is the coordinator's view plus the user's feedback; the user's reading of it comes first.

## The numbers

| Measure | Value |
|---|---|
| Merged PRs | 73, average 1,041 changed lines and 10.4 files; 10 PRs over 1,500 lines |
| Factory jobs | 29. Rounds: 10 jobs took 1, 9 took 2, 10 took 3 |
| Factory agent cost | $90.46 API-equivalent (about $3.10 a job; most expensive #12 at $10.14, #104 at $8.73). The coordinator session's own cost is not in this and I cannot measure it |
| CI runs | 210: 155 success, 30 failure, 24 cancelled. 149 triggered by pull requests, 61 by pushes to `main` |
| CI time | about 6 job-minutes per run, so roughly 1,300 billed minutes (estimate; GitHub's billing page is the real number). The repo was private until 2026-12-05 |
| Review findings (to 2026-12-04) | 56 CHANGES verdicts: ux 21, ui 21, code 14, security 0 of 8 runs. 0 of 50 review rounds had a local gate failure |
| Escalated to the user | about 59 % (policy, not defects) |
| `docs/review-later.md` | 141 rows, none of which the user has reviewed yet |

## What worked

1. **The calc engine owns every number.** Golden fixtures, a zero-dependency engine and ESLint bans on the brewing constants meant no calculation bug reached the user. This is the strongest part of v1.
2. **Spec first, then a builder, then a gate.** Issue → intake → spec with acceptance criteria → PR gave 29 reviewable units in about four days. Throughput was the factory's real win.
3. **Strong tests on the risky mechanics.** pgTAP for RLS and the delete/save rules, two-tab and offline-outbox specs, and a "test must fail on the old code" rule caught real races before users did.
4. **Written decisions.** ADRs, the wiki and `review-later.md` made every judgment call findable. The user's later "remove the status" and "add delete" calls could be done cleanly because the reasoning was on file.
5. **Production verification with real tools.** The end-to-end check of the live app found nothing broken at the end, and it was cheap.

## What did not work

1. **CI spend.** Every PR ran the full two-job suite on open and on every push. `main` then ran it again after each merge (61 runs, 29 % of all runs). Docs-only PRs ran everything, and there were 12 separate review-later docs PRs in the first push. Billing failed once and every job on PR #95 failed in 1 to 2 seconds. That cost nothing in correctness but stopped the factory.
2. **The `supabase` job is the only place the riskiest tests run.** The local gate never failed in a review round. It filters almost nothing; CI and the coordinator found the real defects (#76, #78, #81).
3. **Reviewer agents were expensive and noisy.** ux and ui (cheapest model) gave 75 % of the CHANGES verdicts, flipped between rounds and did not converge. Security found nothing in 8 runs and was never tested against a planted defect. Reviews are paused; I do not know how many defects they prevented, which means I cannot call them worth it or not.
4. **The builder checked its own work.** The same agent wrote the code and the proof. Proof was prose in the PR body that a person had to read, and big PRs (10 over 1,500 lines) made that reading shallow.
5. **Value discipline was weak.**
   - Built then removed: batch status control and its measured-ABV tie-in (PR #99, reversed in #103).
   - Built but informational only: misc and fermentation steps.
   - Missing until the user asked: recipe delete (#104). No agent raised it.
   - Still missing: a home page (`/` is a placeholder), password-free email sign-in (SMTP deferred), any proof that results match the reference tool through the UI (#24).
   - Every ingredient row in the catalogue is `verified: false`.
6. **Process fragility.** The gate collided with the builder's `npm ci` three times (the builder's final notification arrives after its report), the gate used a fixed port that another dev server held, and I spent a build round by advancing a job on a gate failure I had not read. Hosted-database migrations were applied by hand through the MCP connector with no drift check.
7. **Context cost.** `CLAUDE.md` is loaded by every session and every subagent and is now one long paragraph per feature. That is a token tax on every job and it mixes "how to work" with "what exists".

## v2 proposals

None of these is applied. The user decides which go in.

### Proof you can run, not read
- A script generates the PR's `## Proof` from the gate output: commit SHA, test counts, changed paths, and the base-vs-branch check below. Prose proof becomes optional.
- **Fail-on-base check:** the gate runs each new or changed test file against the base checkout and requires at least one failure. This enforces the existing lesson "a test must fail on the old code" mechanically.
- **Criteria trace:** every acceptance criterion in `spec.md` has an id, and the build ends with a table `criterion → test file::name`. The gate fails if any criterion has no test.
- **Turn repeated review findings into rules:** focus after removal, one status region per message, no overflow at 390 px, no "Saved" while pending. Axe plus a Playwright overflow check plus ESLint rules replace the cheap-model UX reviewer for these.
- **PR size budget:** a soft cap of about 400 changed lines; larger jobs are split in the spec.

### A verifier that is not the builder
- A separate tester agent gets only `spec.md` and a running preview, never the builder's diff or notes. It writes black-box e2e tests from the acceptance criteria. The builder cannot edit those files.
- Different model from the builder. It runs on medium and high risk only; the deterministic checks above run on every job.
- A reviewer, if any, reads the diff after the deterministic checks pass, and sees the proof table first.
- Test the security lens once against a planted defect before trusting its silence.

### CI and PR control
- `paths-ignore` for `docs/**`, `wiki/**`, `factory/**` and `*.md` on the `supabase` job; run it on `supabase/**`, `lib/outbox/**`, `lib/supabase/**`, `app/**` and `e2e/**` changes only.
- Do not re-run the full suite on push to `main` for a squash-merge of a green PR; run a short smoke and the deploy check instead. Fix billing first; a public repo's standard runners are free, and a merge queue is available if needed.
- Batch `review-later` rows into the job's own PR (the rule already says so; the 12 docs PRs show it slips).
- One required check name for branch protection, so merges cannot bypass it.
- Report CI minutes per week in the status doc so the cost is visible.

### Token cost
- Split `CLAUDE.md`: keep the working rules and invariants (about a page); move per-feature behaviour into `docs/features/<area>.md`, read only by jobs that touch that area.
- Cap cost per job in `config.json` and record it; flag any job above $5 for a smaller spec.
- Intake, spec and the deterministic checks on the cheapest model that does the job; the builder on the strongest only when risk is high.
- Smaller PRs mean fewer rounds, which is the biggest saving: a three-round job costs about twice a one-round one.

### Value
- Every v2 issue states who benefits, what they can do afterwards that they could not before, and how we will see it used (the `pilot_s3` view and `client_event` rows exist for this). No such sentence, no build.
- Start v2 with the value proposition, the ingredient-data sourcing plan and a designed home page, before more editor features.

## Questions for the user

1. Which proposals go into v2? My order of impact: PR size budget, CI path filters, fail-on-base and criteria trace, verifier agent, `CLAUDE.md` split.
2. Do you want reviews to stay paused for v2, or replaced by the deterministic checks and the verifier?
3. Should a stopgap `/` (redirect to `/recipes` or `/sign-in`) ship with v1, or wait for the designed home page?
