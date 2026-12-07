---
source: reviewer-finding
class: ux
area: [outbox, recipe, batch]
escape: status-text unit tests
prevention: check:lib/batch/save-status.test.ts
status: prevented
refs: []
---
# Never show "Saved" while an edit is staged, pending or unacknowledged.

Seeded from the hand-written factory/lessons.md, which listed what reviewers sent back more than once. The repo does not record which jobs or findings it came from. lib/batch/save-status.test.ts covers the batch and brew-day status text; app/recipes/[id]/recipe-view.test.tsx covers the recipe editor's.
