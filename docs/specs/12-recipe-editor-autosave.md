# #12 Recipe editor with continuous autosave (never lose an edit)

> Issue #12 · M3 · area:recipe · size:l · Status: **high-level** · Blocked on: phase 3 persistence ADR

## Summary
- A structured editor for fermentables, hops, yeast, misc, mash steps, boil and fermentation. No save button. Every change persists.
- "Never lose an edit" is the **first value proposition** and pilot metric **S3**. It holds through network drops and expired auth sessions.
- Edits are written locally first and synced, so editing never waits on the network. How is the phase 3 persistence ADR's call.
- Size l and the core of v1. It should be split at intake: (a) data model + autosave/sync, (b) editor sections.

## Purpose
Capability #3 and job-to-be-done #1: get an online recipe into a structured recipe fast (S2 < 10 min). Grainfather's freezes and session-expiry overwrites are the reason to switch.

## Behaviour
- Create a recipe (bound to the brewer's equipment profile), name it, pick a style (#11).
- Edit lines in each section: add, remove, reorder, change amount, time, usage and form. Values come from #11 search or custom ingredients.
- **Autosave:** each change is durably stored locally at once and synced in order. The UI shows a sync state (saved / syncing / offline / error).
- **Offline or expired session:** keep editing. Changes queue and sync when the network or session returns. Re-auth never reloads the page or discards the queue.
- **Unrecoverable failure:** logged as an error event (S3). The local copy is kept, and the brewer is told.
- **S2 timing:** record the first-edit and last-edit timestamps of each entry session (pilot §3 S2). *(added: no other issue covers S2)*
- **Keyboard only:** every section can be filled without a mouse.

## Data touched
`recipes` and its child lines (`recipe_fermentables`, `recipe_hops`, `recipe_yeasts`, `recipe_misc`, `mash_steps`, `fermentation_steps`), or one JSON document per recipe, per the data-model ADR. Also `recipe_edit_sessions` (S2) and `error_events` (S3). Local store (IndexedDB or similar) per the persistence ADR. RLS per #9.

## Dependencies
#9, #10, #11. Phase 3 ADRs: data model, persistence/sync. Recipe model compatible with BeerJSON (foundations §4.1) so import is cheap later.

## Acceptance criteria
1. Every change persists without a save action. Verify: an e2e test edits a field, reloads, and the value is there.
2. An expired auth session or a network drop doesn't discard edits; they sync when the session or network returns. Verify: an e2e test (Playwright) blocks the network, edits, expires the token, restores both, and asserts the server copy.
3. A failed save that is never recovered is logged as an error event. Verify: a test forces a permanent failure and asserts one `error_events` row (S3).
4. A typical recipe can be entered keyboard-only. Verify: an e2e test enters fixture recipe <id chosen at refinement> using only keyboard events, then the engine result equals the fixture's stored values. *(sharpened: ties entry to parity)*
5. Entry-session first/last-edit timestamps are recorded. Verify: an e2e test asserts a `recipe_edit_sessions` row after an edit burst. *(added, S2)*
6. Two tabs editing the same recipe never silently lose a change. Verify: an e2e test edits different fields in two tabs and asserts both persist. *(added; conflict policy per the ADR)*

## Left to M2
Editor layout and section order, inline vs modal line editing, how the sync state is shown, the empty state, and the keyboard model (tab order, shortcuts).

## Open questions
1. Conflict policy between devices/tabs: last-write-wins per field, or something richer? This is the persistence ADR's call; criterion 6 assumes per-field merge.
2. Should the S2 timer start at recipe creation or at first edit after an idle gap? Pilot §3 says "entry session"; define the idle gap (e.g. 30 min).
