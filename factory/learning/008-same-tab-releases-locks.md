---
source: reviewer-finding
class: race
area: [outbox, batch, recipe]
escape: unit tests of the page open path
prevention: lesson
why_not_automated: lib/batch/open-batch.test.ts covers the batch and brew-day pages only; the recipe editor's same gap is unverified (docs/review-later.md row 124).
status: open
refs: [#81]
---
# Same-tab navigation releases document locks; server-rendered data may be stale.

Seeded from the hand-written factory/lessons.md, which listed what reviewers sent back more than once. The repo does not record which jobs or findings it came from.
