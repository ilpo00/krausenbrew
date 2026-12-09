# Software factory

Defects are recorded in `factory/learning/` with `factory/bin/learn`, and `factory/lessons.md` is generated from them. The gate fails a job whose spec's `AC<n>` criteria are not each traced to an existing test in `build.md`'s `## Criteria trace` table, and `factory/bin/proof` generates the PR's Proof block, which `job advance <id> review` writes into the PR body.

`e2e/signed-out-sweep.spec.ts` runs axe and a 390 px no-horizontal-overflow check on every public route, and fails when an `app/**/page.tsx` route is in neither its public list nor its redirects-to-sign-in list.
