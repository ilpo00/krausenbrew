---
source: agent-mistake
class: test-gap
area: [factory]
escape: the criteria trace was built and tested for Vitest and Python only; no pgTAP-only job had run since
prevention: check:factory/bin/test_gate.py
status: prevented
refs: [#142, #153]
---
# Trace pgTAP descriptions in the criteria trace

`declares_test` knew Python `def` names and it/test/describe titles, so a job whose criteria are all pgTAP (job 042, the recipe_generation migration) could never pass the trace check. Fixed in factory/bin/gate: a `.sql` test is matched by its quoted description as the last argument of a pgTAP call; the new test covers multi-line calls, doubled quotes and a commented-out string.
