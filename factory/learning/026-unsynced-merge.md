---
source: agent-mistake
class: race
area: [factory, merge]
escape: A hand merge did not re-run CI after another PR landed, and main went red.
prevention: check:factory/bin/test_job.py
status: prevented
refs: [#252]
---
# Never merge a PR tested against an older main: sync and wait for CI again.
