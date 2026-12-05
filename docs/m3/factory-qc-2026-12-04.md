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

## Addendum (2026-12-05): quota, CI minutes and model budget

The monthly GitHub Actions allowance (2,000 minutes) ran out on 2026-12-04, five days into the month.

### Where the minutes went
- **182 CI runs** between 2026-12-01 and 2026-12-04: 130 on pull requests, 52 on pushes to `main`. That is about 8 runs per factory job.
- **About 13 billed minutes per run.** Each of the six jobs is rounded up to a whole minute: `supabase` 6–7 min, `e2e` 1–2, `lint`, `typecheck`, `unit` and `golden` 1 each. Every job runs its own `npm ci`.
- **The `e2e` job is redundant.** The `supabase` job runs the full `npm run test:e2e` suite with Supabase available, so it runs everything the `e2e` job runs plus the signed-in specs, and it builds again too.

### Proposals: CI and free tiers
1. **One CI job instead of six:**
   - One `npm ci`, then lint, typecheck, unit, golden, `supabase start`, pgTAP, integration, build, bundle check and e2e, in that order.
   - Drop the separate `e2e` job and cache the Playwright browsers.
   - Estimate: about 7–8 billed minutes per run instead of 13.
2. **Run CI once per job, not on every push:**
   - Trigger on `pull_request` (`ready_for_review`, plus `synchronize` only when the PR is not a draft) and `workflow_dispatch`.
   - Factory PRs stay draft until the approve stage, and the local gate covers the builder rounds.
   - Drop the `push: main` run: `job merge` already syncs the branch with `main` before merging and the queue runs one job at a time, so the main run repeats the PR run. Replace it with a nightly or manual run.
   - Add `paths-ignore` for docs, wiki and Markdown.
3. **Make the local gate equal CI.** Install Colima and the Docker CLI (free), and run the same single CI script locally. CI then confirms the result instead of finding bugs, and the factory can run with CI off for a whole month if needed.
4. **Free minutes, two options (user's call):**
   - **Make the repo public.** Standard runners are then free with no minute cap, and branch protection becomes available, so a required CI check can block a merge.
     - The clean-room `grainfather-engine.md` and the PDFs have never been committed (both are gitignored, and `git log --all` is empty for them).
     - Run a secret scan of the full history (e.g. gitleaks) first.
     - It is a portfolio project anyway.
   - **A self-hosted runner on the Mac.** It costs no minutes, but runs only while the Mac is on, and it needs Colima for the Supabase step.
5. **Vercel Hobby (100 deploys a day):**
   - Add `vercel.json` with `git.deploymentEnabled` set to false for `factory/*` and `docs/*`.
   - Deploy `main` only, plus a preview on demand (`vercel deploy`) when the user wants to look.
   - The factory reviewers use local ports and never open the previews.

### Proposals: Claude usage
The factory agents already run below Opus: intake, spec-writer, builder and approver on sonnet; reviewer-code, ux and ui on haiku; security on sonnet. Factory spend was $74.86 for 22 jobs. The bigger costs are elsewhere:

1. **Rework rounds.**
   - Haiku ux and ui reviewers sent 42 change requests. Each one triggered another sonnet builder round, a gate and a full set of reviewers.
   - A cheap reviewer that is noisy costs more than an accurate one.
   - Proposal: merge ux and ui into one `reviewer-ux-ui` on haiku that renders once. Make later rounds check fixes plus blocking issues only (finding 3). Set `max_rounds` to 2.
2. **Replace the approver agent with a script.**
   - The approver mostly restates the gate and reviewer verdicts.
   - A rule can merge instead: gate PASS, all reviews PASS, CI green, risk low or medium, no open judgment calls in `build.md`. Anything else escalates.
   - That saves one sonnet agent per job.
3. **Lower effort per agent** (`effort:` in the agent frontmatter):
   - intake: low (haiku is enough with the routing rubric)
   - reviewer-code on low-risk jobs: low
   - reviewer-ux-ui: low
   - spec-writer: medium
   - builder: medium, or high only for jobs intake rates high
   - security: medium, routed only when a migration, RLS policy, RPC or auth file changes
4. **Reuse what the agents learned.**
   - Start `factory/lessons.md` with the reviewer findings that keep coming back: focus after an action, duplicate `role="status"`, the 390 px layout, scratch pages in the worktree, mutation-proof tests.
   - Builders and spec-writers read it, so more jobs pass in round 1.
   - This is the "learning factory" idea from the Daytona article (Devin's consolidated notes, Copilot Memory).
5. **Run the coordinator session on Sonnet, with Opus only for escalations and hand fixes.**
   - The coordinator is the most expensive part: one long Opus context, compacted several times, that also reads CI logs and diffs.
   - Its usage is not measured in `cost_usd`.
   - Also start a new coordinator session per batch of jobs, not one session for days.
6. **Batch small issues.** A docs or test-only follow-up such as #59, #62 or #74 goes into the next related job instead of its own PR, CI run and preview.

### From the Daytona article (2026-12-02, "The 7 best software factories")
- **Keep the staged design.** The article calls staged factories the most controllable and auditable. The products it lists are paid or proprietary, or (OpenHands self-hosted) single-user with no isolation. None is cheaper than this repo's scripts plus a Claude plan.
- **"Start with every gate closed" and loosen gates from measured pass rates.** We now have the data:
  - Security passed 8/8, so route it narrowly.
  - The policy escalations were all merged unchanged, so let the scripted rule merge them.
  - The ux and ui reviewers are noisy, so tighten their rubric before loosening anything.
- **Measure "merged without rework," not PR counts.** 5 of 21 merges needed a follow-up PR (#59, #62, #71, #74, #79). Track that rate per job in `job summary`.
- **Merge only on independent passing checks** (OpenHands' watchdog, Copilot's hard gate). This is the same as finding 2: `job merge` must wait for green CI.
- **The environment must run the real checks.** This is the same as finding 1: run Supabase locally.

## Applied 2026-12-05 (the user's go-ahead)
- Repository public (gitleaks over all history: one false positive, `PRESET_KEY = "brew-monk-30l"`). Branch protection requires `checks` and `supabase`.
- CI: two jobs instead of six (the duplicate e2e run is gone), cached Playwright, `workflow_dispatch`, no cancelling on `main`. Draft and docs-only skipping were not done: minutes are free on a public repo and a skipped required check would count as a pass.
- Vercel: no automatic deploys for `factory/**`, `docs/**`, `process/**`.
- Factory: `job merge` waits for CI; `job decide` replaces the approver; `job escalate` covers bugs found after approval; one UX/UI reviewer; 2 rounds; later rounds only block on blocking findings; per-agent effort, intake on haiku; `factory/lessons.md`; review-later rows go in the job's PR.
- Not done: Supabase in the local gate (Colima), calibrating the security reviewer, tiering review-later.
