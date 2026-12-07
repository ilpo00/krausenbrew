---
source: post-merge-fix
class: data
area: [batch, format]
escape: formatter unit tests stopped well above the smallest numbers
prevention: check:lib/batch/shopping-list.test.ts
status: prevented
refs: [#78, #93]
---
# Test formatters at the extremes: amounts below about 1e-99 made the amount formatter throw RangeError (#78).

The coordinator fixed it after round 3 with 1e-100 tests that fail on the old code (docs/review-later.md row 113, PR #93). lib/batch/shopping-list.test.ts keeps the 1e-100 case.
