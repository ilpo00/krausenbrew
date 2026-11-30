---
type: decision
status: stable
updated: 2026-11-23
sources: [m1-plan]
tags: [persistence, autosave, indexeddb, outbox, conflicts, pilot, v1]
---

# Never lose an edit: IndexedDB outbox, versioned whole-document saves, saving device wins

Every committed edit is written to an IndexedDB outbox before the UI changes status, then synced as a whole document through a `save_document` RPC with an expected-version check. Nothing is ever discarded silently. Full record: `docs/phase-3/adr/0005-persistence-never-lose-an-edit.md`, the most important ADR for v1.

## Context
Losing work is the user's top complaint about the incumbent, and any lost edit stops the pilot round (metric S3). [[v1-desktop-first]] removed the offline-first app but kept this promise. So the design is **local durability of unsynced edits**, not an offline app.

Failure modes covered: network drops, session that can't be refreshed, tab close/crash/reload, server rejection, the same document edited in two places, app version changing under an open tab, local storage failing.

## Decision (accepted 2026-11-23)
- **Write path:** edits commit on debounce, blur and `pagehide`; the draft (with `base_version` and `base_body`) is written locally first.
- **Sync:** whole document, one RPC, optimistic concurrency, retries forever with backoff. Supabase paused or down degrades to "saved on this computer".
- **One writer per document per browser** (Web Locks); a second tab is read-only, with hand-over via `BroadcastChannel`.
- **Load:** a local dirty draft wins over the server copy; a version mismatch goes to the conflict path.
- **Auth expiry:** state `auth-required`, editing continues, inline re-auth ([[v1-auth]]).
- **Conflicts (decided 2026-11-23):** the device saving now wins; the overwritten version is stored in `document_revision` and offered via Compare and Restore. Automatic merging waits for v1.1. Stable list-item ids and `base_body` make a merge addable without a data change.
- **Version skew:** forward-only upgrades; a newer server schema opens read-only and asks for a reload, keeping the local draft.
- **Offline reload (decided 2026-11-23):** shows the browser's offline page, since v1 has no service worker. No edit is lost. A service worker is the fix if the pilot hits it.
- **Telemetry:** `save_failed`, `save_recovered`, `save_rejected`, `save_conflict`, `local_store_failed`, `draft_stale` events in `client_event`; a `pilot_s3` view counts unrecovered failures.

## Testing (#12)
Every acceptance criterion is tested twice: a unit test of the outbox state machine with fake IndexedDB and a fake clock (no secrets, in `npm test`), and a Playwright test in a real browser against the dev project (offline context, blocked token refresh, forced rejection, broken IndexedDB, two-context conflict).

## Consequences
- Accepted gaps, stated openly: keystrokes in the last 300 ms before a crash, storage the user clears by hand, the offline reload page.
- We own a small sync engine. It is the riskiest code in v1 and gets the most tests after the calc engine.
- `document_revision` grows with 10-minute checkpoints; retention can be added when it matters.

Related: [[v1-data-model]], [[v1-stack]], [[calc-engine-owns-the-numbers]].
