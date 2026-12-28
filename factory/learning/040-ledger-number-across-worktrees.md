---
source: coordinator-mistake
class: race
area: [factory]
escape: Concurrent jobs each numbered from their own branch and merged two entries with the same number
prevention: check:factory/bin/test_learn.py
status: prevented
refs: []
---
# A ledger number is taken as soon as any job worktree uses it
