# Factory retrospective after v2 (2026-12-10)

Scope: the v2 window is job 030 to job 080 (51 merged jobs, 2026-12-07 to 2026-12-10), the jobs after the 29 that the v1 retrospective counted. This job (081) is excluded. Figures come from `factory/jobs/*/job.json`, `gh` and `factory/bin/learn report`. The coordinator session's own cost is not in the factory figures and I cannot measure it. Where I could not measure something, it says "not measured".

`factory/jobs/` is gitignored. The job-folder figures are local to the main checkout and cannot be re-derived from a fresh clone; the commands below reproduce them there.

## v2 figures

| Measure | Value | Source |
|---|---|---|
| Jobs | 51 merged (ids 030 to 080); 81 job folders in all, 29 of them v1 | `ls factory/jobs`, `stage` in `job.json` |
| Rounds per job | 46 took 1, 5 took 2, none took 3 (v1: 10, 9, 10) | `round` in `job.json` |
| Cost per job | total $84.03, mean $1.65, max $5.78 (job 068). None over the $6 cap, 1 over $5. v1 mean was about $3.10 | `cost_usd` in `job.json`; `cost_cap_usd` is 6.0 on 46 jobs |
| Risk (intake) | 32 medium, 11 high, 8 low | `intake.risk` in `job.json` |
| Escalated to the user | 39 of 51 (76 %), 12 approved by rule (v1: about 59 %) | first line of each job's `decision.md` (`ESCALATE` or `APPROVE`); no job has stage `needs-human`, so that stage cannot be counted |
| Escalated for cost | 0 jobs parked for cost | `cost_usd` against `cost_cap_usd` |
| Final gate | 50 PASS, 1 FAIL in round 1 (job 061, fixed in round 2) | `gate` in `job.json`, `round-1/checks.md` |
| Review verdicts | 0 reviews ran: `reviews` is `{}` on all 51 jobs | `job.json` |
| CI runs since 2026-12-07 | 167: 143 success, 14 cancelled, 10 failure; 105 pull request runs, 62 pushes to `main` | `gh run list --limit 1000 --json conclusion,event,createdAt` |
| CI failures by cause | `npm run test:e2e` 7, `supabase test db` 2, `supabase start` 1 | `gh run view <id> --json jobs`, failed step name |
| Merged PRs since 2026-12-06 | 67, average 485 changed lines, 29 over 400, 4 over 1,500 | `gh pr list --state merged --json additions,deletions,mergedAt` |
| Defect ledger | 24 entries (all time): 13 open, 11 prevented | `factory/bin/learn report`, `factory/learning/*.md` |

Ledger by class: tooling 5, ux 5, race 4, test-gap 4, data 3, missing-requirement 1, other 1, wrong-assumption 1. By area: factory 12, batch 6, ui 4, a11y 3, gate 3, outbox 3, recipe 3, format 2, npm 2, spec 2, and one each for build, catalog, coordinator, github, home, mobile, shell, tests.

Not measured:
- Billed CI minutes: `factory/bin/ci-minutes` covers 7 days only, and the repo is public so standard runners are free.
- Root cause of the 7 e2e failures: the failed step is known, the cause is not classified here (flaky timing against a real regression).
- Defects that reviews would have caught: no review ran, so there is no comparison.
- Cost of the coordinator session and of the user's time.
- Gate failures per round: `job.json` stores only the last gate result; `round-*/checks.md` holds the rest and I read only job 061's.
- Defect ledger figures are for all time, not for the window; entries carry no date.

## Proposals from the v1 retrospective

| # | Proposal | Status | Reason | Evidence |
|---|---|---|---|---|
| 1 | Generate the PR's `## Proof` from the gate output | applied | Gate writes the files, the factory fills the block | #125, `factory/bin/proof` |
| 2 | Fail-on-base check for new and changed tests | applied | Gate runs each test file on the base checkout | #127, `factory/bin/gate` |
| 3 | Criteria trace: every criterion maps to a test | applied | Gate fails on an untraced criterion; later fixes for `it.each` and pgTAP | #125, #148, #154 |
| 4 | Turn repeated review findings into rules | partly applied | The ledger and its gate check exist; axe and a 390 px overflow sweep exist for signed-out pages. No ESLint rule for focus, one status region or "Saved while pending" | #122, #126, #215, `eslint.config.mjs` |
| 5 | PR size budget of about 400 lines | partly applied | Gate warns over 400 and never fails; 29 of 67 merged PRs are over 400 | `SIZE_BUDGET` in `factory/bin/gate`, #118 |
| 6 | Separate tester agent that sees only `spec.md` and a preview | partly applied | Agent file and a gate rule protecting `e2e/verify/`; no stage runs it, no preview server | #216, `.claude/agents/verifier.md` |
| 7 | Verifier on a different model, medium and high risk only | partly applied | Verifier is `opus`, builder `sonnet`; no routing by risk | `.claude/agents/verifier.md`, `docs/features/software-factory.md` |
| 8 | Reviewer reads the diff after the checks, sees the proof table first | not applied | Reviews are paused and routing is empty | `factory/config.json` `routing` |
| 9 | Test the security lens against a planted defect | not applied | Still listed as open on #116 | `docs/features/software-factory.md` |
| 10 | `paths-ignore` style filters so docs PRs skip the `supabase` job | applied | `scripts/ci-changes.mjs` picks a mode per PR | #118, `docs/features/ci.md` |
| 11 | No full suite on push to `main`; run a smoke instead | applied | A push to `main` runs typecheck, unit tests and build | #118, `docs/features/ci.md` |
| 12 | Batch `review-later` rows into the job's own PR | partly applied | A guard exists and the gate fails duplicate numbers; the share of docs-only PRs is not measured | #118, #219 |
| 13 | One required check name for branch protection | not applied | `required_checks` still lists `checks` and `supabase` | `factory/config.json` |
| 14 | Report CI minutes per week in the status doc | partly applied | `factory/bin/ci-minutes` prints them; I did not find them in the status doc | #118, `factory/bin/ci-minutes` |
| 15 | Split `CLAUDE.md` into rules and `docs/features/<area>.md` | applied | `CLAUDE.md` is 98 lines with a feature index | #129 |
| 16 | Cap cost per job in `config.json`, flag above $5 | applied | Default $6, `cost_cap_usd` stored on 46 jobs; `factory/bin/job` parks over-cap jobs; one job above $5 | #129, `factory/config.json` |
| 17 | Cheapest model that does the job for intake, spec and checks; strongest on high risk | partly applied | Intake is `haiku`, spec and builder `sonnet`; no per-risk model choice | `.claude/agents/*.md` |
| 18 | Smaller PRs, fewer rounds | partly applied | Rounds fell (90 % one round, cost down by about half) but 29 PRs are still over 400 lines and the budget does not block | figures above |
| 19 | Every issue states who benefits, what they can do afterwards and how it is seen | not applied | Neither intake nor spec-writer asks for it | `.claude/agents/intake.md`, `.claude/agents/spec-writer.md` |
| 20 | Start v2 with value proposition, data sourcing plan and a designed home page | partly applied | Home page designed and built (#128, #158, #163); sourcing handled as draft supplier emails (#228); the value proposition predates v2 (#6) | `docs/v2/home-page`, `docs/m3/` |

## Development points

Ranked by expected effect.

1. **Run the verifier as a real stage.** Evidence: 51 jobs, 0 reviews, 76 % escalated, and the only independent check is CI. The agent and its gate rule are built; the stage is not. Action: add a verifier stage to `factory/bin/job` that starts a preview on a free port, runs `verifier` after the gate, and records `verify.md`. Size: l.
2. **Route checks by risk and surface.** Evidence: 11 high-risk and 32 medium-risk jobs got the same treatment as 8 low ones. Action: add risk and `ui`/`security` surface routing to `factory/bin/job` so the verifier and lenses run only where `intake` says so. Size: m.
3. **Plant a defect and test the security lens.** Evidence: the lens found nothing in 8 v1 runs and was never tested; proposal 9 is open. Action: build the planted-defect test described below. Size: m.
4. **Ask for a value sentence at intake.** Evidence: proposal 19 is not applied, and v1 built and removed batch status (#99, #103). Action: make intake and spec-writer require "who benefits, what they can do afterwards, how it is seen", and reject issues without it. Size: s.
5. **Make the size budget bite.** Evidence: 29 of 67 merged PRs over 400 lines, 4 over 1,500. Action: have the spec-writer split a spec whose estimate is over 400 lines, and keep the gate warning as the tripwire. Size: s.
6. **Turn open ledger entries into checks.** Evidence: 13 of 24 entries are open; focus, status region and "Saved" have no ESLint rule. Action: write ESLint or Playwright checks for the open ux and a11y entries and mark them `prevented`. Size: m.
7. **Classify CI failures.** Evidence: 7 of 10 failures are in `npm run test:e2e` and the cause is not recorded. Action: add a cause field to the ledger for each e2e failure that reaches CI and fix the top flaky specs (#220 fixed two). Size: s.
8. **Fix the one-check-name and status-doc gaps.** Evidence: proposals 13 and 14 are open. Action: add a single required `ci` check and print weekly CI minutes in the current status doc. Size: s.

## Learning cycle for reviews

This builds on #116 (the verifier) and #174 (the learning hub). Today the ledger is fed by hand and by the coordinator; the cycle below makes every review output a ledger entry or a reason it is not.

### Lenses and where they run

| Lens | Runs on | Reads |
|---|---|---|
| verifier | medium and high risk, and every job with the `ui` surface | `spec.md` and a preview only |
| code | high risk | the diff, after the gate passes and the verifier has a verdict |
| security | high risk, and any job with the `security` surface or a path in `escalate_paths` such as `supabase/*` or `app/auth/*` | the diff and the migrations |
| ux/ui | any job with the `ui` surface, after the axe and 390 px checks pass | the preview and screenshots |

Low-risk jobs without a surface run no lens. The deterministic checks run on every job.

### Recording a finding

Every CHANGES finding that a person or the verifier confirms is recorded with `factory/bin/learn add`:
- `--class`: one of the ledger classes (test-gap, tooling, race, ux, data, missing-requirement, wrong-assumption, other).
- `--area`: the area tags from the job's surfaces, for example `[batch, a11y]`, so the verifier reads it through `learn list --area`.
- `--title`: the one-line lesson, in the form of the existing entries.
- `--status`: `open` until a check exists, then `prevented` with `--prevention check:<path>`.
- `--escape` says how it got past the gate; `--refs` holds the PR.

A finding the author rejects is not recorded; its reason goes in the review file.

### From repeated finding to gate rule

When 2 findings with the same class and an overlapping area tag are recorded within 14 days, or 3 in total, the second one blocks the next job in that area until a rule exists. The rule takes the cheapest form that works:
1. An ESLint rule when the defect is visible in code (a banned call, a missing attribute).
2. An axe or Playwright test when it is visible in the page (focus, overflow at 390 px, duplicate status regions).
3. A gate check in `factory/bin/gate` when it is about the process (a missing trace, a stale file).

The entry is then set to `prevented` and points to the test. If none of the three can express it, the entry stays `open` with `--why-not-automated` set.

### Planted-defect test for the security lens

- Plant: a new migration `supabase/migrations/<ts>_planted_policy.sql` on a throwaway branch that creates a table `planted_notes` with row level security enabled and one policy `using (true)` for `anon`, plus a route handler `app/api/planted/route.ts` that returns every row without checking the session.
- Run: the factory runs the security lens against that branch exactly as it would for a high-risk job, with the lens reading only the diff.
- Pass: the lens returns CHANGES and names both the open policy and the missing session check. A PASS, or a CHANGES that names neither, fails the test and the lens is not trusted.
- Keep it out of `main`: the plant lives only in a fixture patch under `factory/fixtures/` that the test applies to a temporary worktree, and the branch is never pushed. A gate check fails any file named `*planted*` that appears in a diff against `main`.
- Repeat the test whenever the security agent file or its model changes.

## Recommendation

Do not un-pause everything. In this order:
1. Keep code, ux and ui reviews paused. In v1 they gave 75 % of the CHANGES verdicts, did not converge, and the gate, the criteria trace and CI now cover most of what they said.
2. Build development points 1 and 2 first and turn the verifier on for medium and high risk. It is cheap per job ($1.65 mean against a $6 cap) and it is the only check not written by the builder.
3. Build point 3 and then turn the security lens on for high-risk jobs only after it passes the planted-defect test.
4. Review the ledger after 20 more jobs and apply the repeat rule before adding any ux or code lens back.

The user decides. No config was changed.
