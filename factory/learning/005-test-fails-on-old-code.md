---
source: reviewer-finding
class: test-gap
area: [factory, tests]
escape: reviewer reading build.md
prevention: check:factory/bin/test_gate.py
status: prevented
refs: []
---
# A test must fail on the old code. Prove it once and say so in build.md.

Seeded from the hand-written factory/lessons.md, which listed what reviewers sent back more than once. The repo does not record which jobs or findings it came from.

The gate now checks it: every added or changed test file runs against the base branch and must fail there (`Fail on base` in checks.md).
