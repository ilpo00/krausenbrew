---
source: agent-mistake
class: wrong-assumption
area: [home, batch]
escape: The dashboard query leaves out finished batches but the copy claimed there were none, and no test seeded a finished batch; found by persona testing
prevention: check:app/dashboard.test.tsx
status: prevented
refs: [#296]
---
# Empty-state text must be true for what the query filters out: a list of open batches that is empty does not mean there are no batches
