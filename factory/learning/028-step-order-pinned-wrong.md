---
source: agent-mistake
class: wrong-assumption
area: [batch, brew-day]
escape: order tests pinned dry hops after every fermentation step while the step said at the end of primary
prevention: check:lib/batch/brew-day.test.ts
status: prevented
refs: [#293]
---
# Check an order test against what the step text promises, with two or more items of each kind
