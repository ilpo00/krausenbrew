---
type: decision
status: stable
updated: 2026-12-04
sources: [m1-plan, phase-2-research]
tags: [data-model, postgres, rls, jsonb, batch, rapt, v1]
---

# v1 data model: versioned JSONB documents, frozen batch snapshots, per-owner RLS

Editable things (recipe, equipment profile, water profile, custom ingredient, batch) are versioned JSONB documents saved whole. Append-only facts (readings, client events) are rows. Full record: `docs/phase-3/adr/0002-data-model.md`.

**The rule in one line:** what describes my brewhouse is live; what describes an ingredient lot is per recipe; what was brewed is frozen.

## Decision (accepted 2026-11-23)
- **Recipe = one JSONB document**, not normalised child tables and not event-sourced. One row means one atomic save with one version check ([[never-lose-an-edit]]). The body *is* the engine's input type ([[calc-engine-package]]).
- Document columns: client-generated `id` uuid, `owner_id`, `version` (server-incremented), `schema_version`, `body`, timestamps, `deleted_at`. A few scalars copied out for listing.
- **Ingredient facts are copied into the recipe line**, with an optional reference to the catalogue or a custom ingredient. A catalogue fix or a deleted custom ingredient never silently moves an OG or IBU.
- **Equipment and water profiles are referenced live.** Editing the profile re-scales every unbrewed recipe (#10).
- **Batch freezes** a snapshot: recipe body + equipment + water, the engine's outputs, and `engine_version`. **The snapshot may be refreshed until the first checklist step is ticked, then it is frozen** (decided 2026-11-23). The checklist comes from the snapshot.
- **Reading** rows: `measured_at`, gravity and/or temperature, `role` (og/fg), `source`, `external_id` with `unique (owner_id, source, external_id)`: ready for RAPT (D7).
- **Built in #18:** the snapshot is never refreshed (the refresh-while-planned window is not built); a trigger on `batch` rejects any change to `recipe_snapshot`, `calc_snapshot` or `engine_version`. Readings are insert-only in the UI; a correction is a new reading and the latest per role is shown.
- `document_revision`: server-written history for every document table (checkpoints, overwritten conflict versions, pre-delete, pre-upgrade).
- `client_event`: insert-only telemetry for pilot metrics S2 and S3.
- **Computed numbers are never stored**, except inside batch snapshots ([[calc-engine-owns-the-numbers]]).

## Catalogue
**Versioned JSON in the repo** (`packages/catalog/`), not a database table (decided 2026-11-23). Each file carries provenance and licence status and is listed in `docs/phase-2/ingredient-data-sources.md`. Search merges it with the user's custom ingredients. BJCP style ranges only once permission is in hand. Revisit if it outgrows a few hundred KB.

## Security
- Every owned table: `owner_id default auth.uid()`, RLS on, four policies on `owner_id = (select auth.uid())`. Nothing readable by `anon`.
- **Composite foreign keys** `(parent_id, owner_id)` make cross-owner references impossible even if a policy were wrong.
- Revision and event tables: insert and select only.
- Tests: a second user can't read, write or reference the first user's rows (#9).

## Consequences
- We own document schema evolution: `schema_version`, pure forward-only upgrade functions with tests, a `pre_upgrade` revision before the first upgraded save. Server-side checks are thin; the client validator is the real gate.
- No cross-recipe SQL in v1; nothing needs it.
- No sharing tables in v1. v1.1 adds a `recipe_share` table, so "private by default" stays structural.

Related: [[v1-stack]], [[v1-desktop-first]], [[phase-0-decisions]] (D7), [[grainfather-as-oracle]].
