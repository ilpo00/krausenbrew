<!-- factory:proof -->

**Gate**
- Commit 3f9c2a1b7e4d5c6a8b9f0e1d2c3b4a5968778695
- Port 51234 (PORT passed to checks.sh)
- checks.sh passed in 31s
- Criteria trace: 2 criteria, all traced
- Fail on base: 3 test files, 1 failed on base, 1 waived, 1 not run (no runner), 0 problems
  - lib/sample.test.ts: failed on base (2 failing)
  - factory/bin/test_sample.py: waived: skips every test without Supabase env vars
  - e2e/sample.spec.ts: not run: no runner in the gate for Playwright
- Test summaries from checks.log:
  - `Tests  832 passed | 6 skipped (838)`
  - `Tests  22 passed | 1 skipped (23)`
  - `17 passed (2.7s)`

**Changed paths**

| Path | Added | Deleted |
|---|---|---|
| factory/bin/proof | 120 | 4 |
| factory/bin/test_sample.py | 35 | 0 |
| public/logo.png | - | - |
| docs/software-factory.md | 2 | 1 |

**Acceptance criteria trace**

| Criterion | Test |
|---|---|
| AC1 | lib/sample.test.ts::adds one |
| AC2 | lib/sample.test.ts::skips one |
| AC2 | factory/bin/test_sample.py::test_skips_one |

<!-- /factory:proof -->
