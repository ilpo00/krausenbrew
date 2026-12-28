# Factory retrospective: the look and fixes run (2026-12-27 to 28)

Scope: jobs 108 to 133. Figures come from `factory/jobs/*/job.json` and `decision.md` (local to the main checkout, gitignored) and from `gh`. The coordinator session's cost is not in them and was not measured.

## Figures

| Measure | Value |
|---|---|
| Jobs | 26: 25 merged, 1 waiting for the owner (111, capacity warning) |
| Rounds | 20 took one, 5 took two |
| Intake risk (merged) | 14 low, 11 medium |
| Job cost | $36.02 total, $1.39 mean, $8.43 max (job 116, over the $6 cap) |
| Escalated | 14 of 25 |
| Escalated only because the PR added a ledger entry | 10 of those 14 |
| Merged PRs from #298 | 25, 428 changed lines on average, 11 over 400, 1 over 1,500 |
| CI runs since 2026-12-27 15:00 UTC | 68 success, 5 failure, 4 cancelled |

## What worked

1. Persona walkthroughs found what tests did not: a hidden next step, a stuck Brew this message, a stale hop time and an edit view that opened far from the ingredients. All four were fixed (#328 to #331).
2. The fail-on-base gate caught a test that proved nothing about its change (job 126).
3. Giving each concurrent job its own review-later row range stopped row collisions.

## What did not

1. `decide` escalates every bug fix, because a bug fix adds a file under `factory/learning/`, a path a person must see. The coordinator then merged 10 such PRs by hand, so the escalation carried no information.
2. The cost cap is checked when a round starts, so a single long round can pass it (job 116).
3. Jobs share one scratchpad, one local Supabase stack and one shell environment. A file was overwritten, the stack broke when its source worktree was removed, and a token reached a transcript.
4. CI retries a failed e2e test once and reports the run green. Two real bugs (#297, #299) showed up first as flaky tests.
5. The Homebrew and `npx` Supabase CLI are killed on launch on the build machine, so builders work around it in different ways.

## Changed in this PR

- `factory/bin/learn add` takes a number no job worktree already uses (test in `factory/bin/test_learn.py`).
- `.claude/agents/builder.md`: rules for the shared machine.
- Ledger entries 039 to 043.

## Proposed, for the owner to decide

| # | Proposal | Cost of doing it |
|---|---|---|
| 1 | `decide` stops escalating when the only person-path changes are `factory/learning/*` and `factory/lessons.md` | A wrong lesson reaches builders without a person reading it first |
| 2 | Set Playwright `failOnFlakyTests` in CI | A flaky test blocks the merge until it is fixed |
| 3 | Make `decide` or `job merge` stop a job that ends over its cost cap | A finished, green PR waits for a person |
| 4 | Reinstall the Supabase CLI on the build machine | A change to the machine |
| 5 | Turn reviews back on for risk high only, now that v1 has shipped | About the price of one more agent per such job |
