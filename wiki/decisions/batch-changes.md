---
type: decision
status: stable
updated: 2026-12-28
sources: []
tags: [batch, brew-day, hops, snapshot, ibu]
---

# Batch changes: the plan stays frozen, what was brewed is stored beside it

A running batch can record hop changes (amount, alpha, time, another hop, an extra addition) without touching the frozen snapshots or the recipe.

## Decision (user chose "level 2", 2026-12-28)
- `recipe_snapshot` and `calc_snapshot` stay frozen (the database trigger is unchanged). The optional body key `brewedHops` holds the batch's actual hop list; absent means "as planned". No migration.
- Every IBU figure and suggested amount or time comes from `brew-calc` ([[calc-engine-owns-the-numbers]]). Planned and brewed IBU are both computed by the current engine so they compare like with like.
- Suggestions change only additions that are not ticked, and are applied only when the brewer chooses one.
- The recipe is never written from a batch, and recipe edits never reach a running batch.

## Rejected
- Locked batch: the log is wrong whenever the brew differs from the plan.
- Editing the whole batch recipe mid-brew: too much at the kettle, and plan and record blur.
- Syncing recipe edits into a running batch: a later edit could silently change a brew in progress.

## Not covered
Malt, yeast and volume changes, and extending the boil. They would follow the same pattern.

Related: [[v1-data-model]], [[never-lose-an-edit]].
