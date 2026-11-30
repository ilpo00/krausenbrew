# #18 Minimal batch log: brew date, measured OG/FG, notes

> Issue #18 · M3 · area:ferment · size:s · Status: **high-level** · Approver: escalates (schema shape matters for D7)

## Summary
- A batch is created from a recipe and stores the brew date, measured OG and FG, and free notes. It can be edited later.
- Readings go in a generic `readings` table (value, unit, time, source), so RAPT Pill can write to the same table after the pilot (D7).
- Measured OG/FG are **not** a parity metric (pilot §3). They are recorded, not compared.

## Purpose
Capability #9. Each pilot round has a record, and the retro issue (pilot §5) can cite it.

## Behaviour
- "Start batch" from a recipe creates a batch linked to the recipe (and a snapshot of the recipe's computed numbers, so later recipe edits don't rewrite history).
- The brewer sets the brew date, adds OG and FG readings (with the time defaulting to now), and writes notes. Everything autosaves (#12's mechanism).
- The recipe shows its batches.

## Data touched
`batches` (owner, recipe_id, brew_date, notes, computed snapshot JSON) and `readings` (batch_id, kind og/fg/gravity/temperature, value, unit, measured_at, `source` manual/rapt). RLS per #9.

## Dependencies
#9, #12. #17 may create the batch.

## Acceptance criteria
1. A batch can be created from a recipe and edited later. Verify: an e2e test creates, reloads and edits.
2. Readings are stored with value, time and source, so RAPT can feed the same table later. Verify: the migration has `readings` with `value`, `unit`, `measured_at`, `source` (an enum including `manual`), `kind`; nothing OG/FG-specific on `batches`. *(sharpened)*
3. Editing the recipe after a batch exists doesn't change the batch's recorded computed numbers. Verify: an e2e test. *(added)*

## Left to M2
Where batches appear (recipe page or their own list), and the entry form.

## Open questions
1. Snapshot the full recipe or only its computed numbers? Recommendation: computed numbers + recipe JSON at brew time, which is cheap and makes pilot retros reproducible.
