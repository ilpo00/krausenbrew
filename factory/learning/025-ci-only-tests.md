---
source: agent-mistake
class: test-gap
area: [factory, gate, tests]
escape: The gate passed with the tests skipped and CI ran only at merge.
prevention: check:factory/bin/test_gate.py
status: prevented
refs: [#252, #253, #254]
---
# Signed-in and pgTAP tests skip locally, so a passing gate proves nothing about them until CI has passed.
