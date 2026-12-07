---
source: post-merge-fix
class: race
area: [batch, outbox]
escape: no test opened the brew-day page after the batch page in the same tab
prevention: check:lib/batch/open-batch.test.ts
status: prevented
refs: [#81, #95]
---
# Going from the batch page to brew day in one tab showed "We couldn't find this batch": load the server row before opening (#81).

The coordinator's first fix (docs/review-later.md row 118) could overwrite saved ticks; row 123 made the editors load the server row first. lib/batch/open-batch.test.ts covers it.
