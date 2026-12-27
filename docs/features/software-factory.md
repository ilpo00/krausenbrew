# Software factory

Defects are recorded in `factory/learning/` with `factory/bin/learn`, and `factory/lessons.md` is generated from them. The gate fails a job whose spec's `AC<n>` criteria are not each traced to an existing test in `build.md`'s `## Criteria trace` table, and `factory/bin/proof` generates the PR's Proof block, which `job advance <id> review` writes into the PR body.

`docs/review-later.md` row numbers are unique. The gate fails the verdict when two rows share a number and names the number and its lines in `checks.md` (`## Review-later row numbers`); it never renumbers. Builders number new rows last, after merging `origin/main`. `protected_paths` semantics are unchanged.
After the local checks pass, the gate waits for the required CI checks on the pushed commit, because the signed-in and pgTAP tests skip locally; a failure goes back to the builder with the failed steps' log, and a cancelled or unfinished run writes no verdict. `job merge` syncs again when `main` moved while CI ran.

A job whose issue is a bug, or that had a failed round or feedback, must add a ledger entry or give the reason under `## No lesson` in `build.md`. Only `## Judgment calls for the human` escalates; `## Notes` does not.

Before `checks.sh`, the gate runs `npm ci --prefer-offline --no-audit --no-fund` in the worktree. When it fails with `ENOTEMPTY`, or leaves a partial `node_modules` (no `node_modules/.package-lock.json`), the gate removes `node_modules` and retries once; `checks.md` records the retry and its outcome, and a failed final install is `GATE: FAIL` without running `checks.sh`. The gate also warns in `checks.md` when the port it hands to `checks.sh` already answers (a server may be reused); the verdict is unchanged. A stale server on Playwright's default port 3000 is not detected.

`e2e/signed-out-sweep.spec.ts` runs axe and a 390 px no-horizontal-overflow check on every public route, and fails when an `app/**/page.tsx` route is in neither its public list nor its redirects-to-sign-in list.
## Verifier (#116, slice 1)

`.claude/agents/verifier.md` is a black-box tester that runs on a different model (`opus`) from the builder (`sonnet`). Its inputs are `<job folder>/spec.md` and a preview URL for the branch; it never reads the diff, `git log`, `build.md`, `round-*` files, reviews, proof or the application source. It reads the `factory/learning/` entries whose `area:` tags match the job (`factory/bin/learn list --area <a>`) and turns them into extra checks. Its outputs are `e2e/verify/<job-id>.spec.ts`, one Playwright test per acceptance criterion with a title starting `AC<n>:`, and `<job folder>/verify.md` with an `| AC | Result | Evidence |` table and a last line `VERDICT: PASS` or `VERDICT: CHANGES` (CHANGES when any criterion fails or cannot be tested). It commits only that spec file, with author email `verifier@factory.invalid`.

The gate fails a branch with any non-merge commit that adds, modifies, renames (either side) or deletes a file under `e2e/verify/`, judged per commit so an add followed by a delete is still caught. A commit is exempt only when its author email is `verifier@factory.invalid` and the one file it touches is `e2e/verify/<job-id>.spec.ts` for this job. The email is forgeable by a builder: the rule is a tripwire for honest mistakes and a visible audit trail (the author line shows in review), not a security boundary. The email and path are constants in `factory/bin/gate`; `factory/config.json` is unchanged on purpose because it is itself a protected path.

Slice 1 delivers the agent file and the gate rule. Still open on #116: the verifier stage in `factory/bin/job`, the preview server on a free port, routing by risk and `ui` surface, the ledger entry for a repeated CHANGES verdict, and the planted-defect test.

The v2 retrospective, with figures, proposal status and the review learning-cycle design, is in [docs/m4/factory-retrospective.md](../m4/factory-retrospective.md).
