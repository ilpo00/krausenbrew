GATE: PASS
COMMIT: 3f9c2a1b7e4d5c6a8b9f0e1d2c3b4a5968778695

## Summary
- Port 51234 (PORT passed to checks.sh)
- checks.sh passed in 31s
- Protected paths: none changed
- Criteria trace: 2 criteria, all traced
- Fail on base: 3 test files, 1 failed on base, 1 waived, 1 not run (no runner), 0 problems
- Size: 162 changed lines (budget 400; lockfiles and generated files excluded)
- Commit 3f9c2a1

## Criteria trace
| Criterion | Test |
|---|---|
| AC1 | lib/sample.test.ts::adds one |

## Fail on base
- lib/sample.test.ts: failed on base (2 failing)
- factory/bin/test_sample.py: waived: skips every test without Supabase env vars
- e2e/sample.spec.ts: not run: no runner in the gate for Playwright

## Ledger
No problems or warnings.
