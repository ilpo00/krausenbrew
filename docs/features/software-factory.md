# Software factory

Defects are recorded in `factory/learning/` with `factory/bin/learn`, and `factory/lessons.md` is generated from them. The gate fails a job whose spec's `AC<n>` criteria are not each traced to an existing test in `build.md`'s `## Criteria trace` table, and `factory/bin/proof` generates the PR's Proof block, which `job advance <id> review` writes into the PR body.

`docs/review-later.md` row numbers are unique. The gate fails the verdict when two rows share a number and names the number and its lines in `checks.md` (`## Review-later row numbers`); it never renumbers. Builders number new rows last, after merging `origin/main`. `protected_paths` semantics are unchanged.

`e2e/signed-out-sweep.spec.ts` runs axe and a 390 px no-horizontal-overflow check on every public route, and fails when an `app/**/page.tsx` route is in neither its public list nor its redirects-to-sign-in list.
## Verifier (#116, slice 1)

`.claude/agents/verifier.md` is a black-box tester that runs on a different model (`opus`) from the builder (`sonnet`). Its inputs are `<job folder>/spec.md` and a preview URL for the branch; it never reads the diff, `git log`, `build.md`, `round-*` files, reviews, proof or the application source. It reads the `factory/learning/` entries whose `area:` tags match the job (`factory/bin/learn list --area <a>`) and turns them into extra checks. Its outputs are `e2e/verify/<job-id>.spec.ts`, one Playwright test per acceptance criterion with a title starting `AC<n>:`, and `<job folder>/verify.md` with an `| AC | Result | Evidence |` table and a last line `VERDICT: PASS` or `VERDICT: CHANGES` (CHANGES when any criterion fails or cannot be tested). It commits only that spec file, with author email `verifier@factory.invalid`.

The gate fails a branch with any non-merge commit that adds, modifies, renames (either side) or deletes a file under `e2e/verify/`, judged per commit so an add followed by a delete is still caught. A commit is exempt only when its author email is `verifier@factory.invalid` and the one file it touches is `e2e/verify/<job-id>.spec.ts` for this job. The email is forgeable by a builder: the rule is a tripwire for honest mistakes and a visible audit trail (the author line shows in review), not a security boundary. The email and path are constants in `factory/bin/gate`; `factory/config.json` is unchanged on purpose because it is itself a protected path.

Slice 1 delivers the agent file and the gate rule. Still open on #116: the verifier stage in `factory/bin/job`, the preview server on a free port, routing by risk and `ui` surface, the ledger entry for a repeated CHANGES verdict, and the planted-defect test.
