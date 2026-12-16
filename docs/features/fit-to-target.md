# Fit to target

Fit to target (#241): the recipe editor's Numbers section has a Fit to target button, shown only when `computeNumbers` returns numbers. It opens a panel (`app/recipes/[id]/fit-target-panel.tsx`) below the Numbers list with a target select (IBU, OG or colour in EBC), a value field prefilled with the recipe's current figure, the changed lines with amount now and after, the target now and after, Apply and Cancel. The add, substitute and pack-fit panels and this one close each other, and undo, redo and remove close it.

The maths is the existing `scaleHopsForIbu`, `scaleFermentablesForOg` and `scaleFermentablesForColour`; `lib/recipe/fit-target.ts` (`fitToTarget`) only wraps them. It reuses `Target`, `TARGET_RANGE`, `SOLVERS`, `UNREACHABLE` and the amount formatters from `lib/recipe/workbench.ts`, and checks every resulting line against `LIMITS.massKg` and `LIMITS.massG`. IBU changes every non-dry-hop line by one factor; OG and colour change fermentables only. Lines whose rounded amount does not change are not listed.

The value is parsed with `parseNumber`; empty, non-numeric and out-of-range values show a message naming the range and unit. A solver `null` or a line over its limit shows a plain reason. In both cases Apply is `aria-disabled` and points at the reason. Amounts are rounded to 0.01 kg and whole grams; the rounded amounts are what Apply writes, and the "after" figure is `computeNumbers` on the body built from them, so it can differ from the typed target by display rounding. A positive amount that rounds to zero shows as `<0.01 kg` or `<1 g`.

Apply is one `actions.edit(update, "now")`, so autosave, undo, history and the outbox see one edit. It remounts the fields so Amount shows the new values and returns focus to the button, as Cancel and Escape do. The panel has one `role="status"` region carrying the outcome (target now and after, nothing to change, or the reason).

Tests: `lib/recipe/fit-target.test.ts`, `app/recipes/[id]/fit-target-panel.test.tsx`, `app/recipes/[id]/recipe-view.test.tsx`, `app/recipes/[id]/recipe-editor-fit-target.test.tsx`; `e2e/fit-to-target.spec.ts` skips without Supabase env vars and runs in the `supabase` CI job.

Left out: several targets at once, ABV or FG targets, remembering the last target, water or mash changes, the workbench, the batch page and the recipe creator, adding or removing lines, changing hop use or times.
