---
source: ci-failure
class: tooling
area: [factory, gate]
escape: the gate used one fixed port that another dev server held
prevention: check:factory/bin/test_gate.py
status: prevented
refs: [#107, #110]
---
# Never give the gate a fixed port: one collided with another job's dev server, so it now picks a free port per run.

Source: docs/m3/v1-retrospective.md "What did not work" item 6. PR #110 (9e2e02f) added the port tests in factory/bin/test_gate.py.
