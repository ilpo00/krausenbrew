# Software factory

Defects are recorded in `factory/learning/` with `factory/bin/learn`, and `factory/lessons.md` is generated from them. The gate fails a job whose spec's `AC<n>` criteria are not each traced to an existing test in `build.md`'s `## Criteria trace` table, and `factory/bin/proof` generates the PR's Proof block, which `job advance <id> review` writes into the PR body.
