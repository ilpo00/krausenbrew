# Software factory: quality review (2026-12-04)

This reviews 22 jobs (001–022, issues #7–#81) after the first build push. Figures come from `factory/jobs/*/` and `gh run list`. Ideas are proposals and none is applied. The user decides.

## What the numbers say

| Measure | Value |
|---|---|
| Jobs | 22. 21 merged, 1 (#81) approved but waiting on CI |
| Cost | $74.86 API-equivalent (about $3.40 a job). The most expensive job was #12 at $10.14 |
| Rounds | 4 jobs took 1 round, 8 took 2 and 10 took 3 (the maximum). Average 2.3 |
| Local gate failures in review rounds | **0 of 50 rounds** |
| CHANGES verdicts | 56 in all: ux 21, ui 21, code 14, security 0 (of 8 runs) |
| Approver outcome | 9 APPROVE, 13 ESCALATE (59 %) |
| Escalation causes | Policy (high risk, RLS, CI edits) 8. Rounds exhausted 4. Merge gate failed 1 |
| Coordinator fixes after the factory | #76 (stale `.next`), #78 (RangeError), #81 (same-tab hand-over), plus follow-up PRs #59, #62, #71, #74, #79 |
| Separate review-later docs PRs | 12. Each one ran full CI twice and made a Vercel preview |

## Findings

1. **The gate cannot see the riskiest tests.**
   - pgTAP and the signed-in Playwright specs run only in the `supabase` CI job, which needs Docker. Docker isn't available locally, so `factory/checks.sh` skips them.
   - The gate never failed in a review round, so it filters almost nothing.
   - The bugs that mattered were found by CI or by the coordinator: #81's "We couldn't find this batch", #76's stale types.
2. **`job merge` does not wait for CI, and nothing stops it.**
   - It runs the local gate, then `gh pr merge`.
   - Branch protection is not available on a private repo on the free plan.
   - An APPROVE therefore merges without the `supabase` job ever passing. `main` stayed green only because the coordinator happened to watch CI.
3. **The UX and UI reviewers (haiku) cause 75 % of the rework and don't converge.**
   - They gave 42 of the 56 CHANGES verdicts.
   - Their verdicts flip between rounds. Examples: #9 ui went PASS then CHANGES; #65 ux went PASS then CHANGES; #10 ui went PASS then CHANGES.
   - Each round re-reviews from scratch and finds new nits, so 4 of the 5 exhausted-rounds escalations were ux/ui.
   - They also can't render signed-in pages without Supabase. They build scratch harness pages in the worktree instead, which caused #76's merge gate failure.
4. **The security reviewer never objected** (0 CHANGES in 8 runs on sonnet). Either the risky surfaces were all clean, or the lens is too shallow to catch anything. It hasn't been tested against a planted defect.
5. **Escalation by policy adds a step without adding a reader.**
   - 8 escalations were "high risk, nothing open".
   - The coordinator then re-read the proof and merged every one. Nothing was changed.
6. **Fixing after the rounds bypasses review.**
   - Seven coordinator fixes or follow-up PRs went in with no reviewer.
   - They are logged in review-later, but no second reader checked them.
7. **Quota burn caused the pause.**
   - Every builder push to a draft PR runs six CI jobs, each with its own `npm ci`. The Docker `supabase` job is the heavy one.
   - Every push also makes a Vercel preview. The factory reviewers use local ports, not the previews.
   - 12 docs-only review-later PRs doubled that.
   - `cancel-in-progress` on `main` also cancelled 6 merge-commit runs, so not every merged commit has a full CI result.
8. **Review-later is too big to review.** It has 119 rows in two days, most of them low stakes. The few that matter are hard to find among the rest (for example 3, "most likely to revisit").
9. **The state machine has a gap.** After APPROVE, `job advance needs-human` is refused, so a bug found after approval (as in #81) has no legal state. The coordinator worked around it by hand.

## Improvement ideas, highest impact first

1. **Run Supabase locally in the gate.**
   - Install Colima (free) with the Docker CLI, and add `supabase start`, pgTAP and the signed-in e2e to `checks.sh`, behind a flag.
   - The gate would then match CI, reviewers could open real signed-in pages, and scratch harnesses would no longer be needed.
   - This fixes 1, part of 3, and reduces 7.
2. **Make merge wait for green CI.**
   - `job merge` should check `gh pr checks <pr> --required --watch` (or poll the six job names) and go to `needs-human` on red.
   - Add an `approve → needs-human` move for bugs found after approval.
   - This fixes 2 and 9.
3. **Cut CI and Vercel usage.**
   - Trigger CI on `pull_request` types `ready_for_review` and `synchronize` only when the PR is not a draft, plus `push` to main. Factory PRs stay draft until approve, so each job runs CI about once.
   - Merge lint, typecheck, unit and golden into one job with a single `npm ci`.
   - Use `paths-ignore: ['docs/**', 'wiki/**', '**/*.md']` for docs-only changes.
   - In Vercel, disable deployments for `factory/*` and `docs/*` branches (`git.deploymentEnabled`) and deploy a preview on demand when the user wants to look.
   - Keep `cancel-in-progress` for PR refs, but not for `main`.
   - This fixes 7.
4. **Put review-later rows in the job's own PR**, written by the coordinator before merge, instead of a separate docs PR. That means half as many PRs and one CI run fewer per job.
5. **Make later review rounds check fixes, not start over.**
   - In round 2 and later, a reviewer first checks its previous findings. It may raise new issues only if they are blocking (broken flow, a11y failure, wrong data), not taste.
   - Add a severity field (`blocking` or `nit`). Only blocking issues send the job back, and nits go to a list.
   - Consider sonnet for ux on high-risk jobs only.
   - This fixes 3.
6. **Replace policy escalation with a structured second read.**
   - For high-risk jobs, let the approver merge when CI is green and a security or code reviewer on sonnet passed.
   - Escalate only on open judgment calls or exhausted rounds.
   - This fixes 5.
7. **Send coordinator fixes through one review.** A fix after the rounds gets one reviewer-code pass (haiku is enough) before merge. This fixes 6.
8. **Tier review-later.** Add a `Revisit?` column (`likely`, `maybe`, `no`) and a short "Top 10 to read" list at the top of the file. This fixes 8.
9. **Calibrate the security reviewer.** Run it once on a branch with a planted RLS hole (an update policy without `with check`, for example) and confirm it objects. This addresses 4.
10. **Stop reviewers from writing to the worktree.** Their agent prompts should say they write only to `factory/jobs/<id>/` and the scratchpad, and the gate should fail if the worktree has untracked files after review.
