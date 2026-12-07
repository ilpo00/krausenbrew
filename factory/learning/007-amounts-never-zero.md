---
source: reviewer-finding
class: data
area: [batch, format]
escape: amount formatter unit tests
prevention: check:lib/batch/shopping-list.test.ts
status: prevented
refs: [#78]
---
# Amounts: never format a positive value as 0; handle very small numbers.

Seeded from the hand-written factory/lessons.md, which listed what reviewers sent back more than once. The repo does not record which jobs or findings it came from. lib/batch/shopping-list.test.ts asserts that tiny amounts (down to 1e-100) never show as 0 (docs/review-later.md rows 111 and 113).
