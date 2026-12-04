# ADR 0005: Persistence: never lose an edit

- **Status:** accepted (2026-11-23)
- **Date:** 2026-11-22
- **Issue:** #23 (M2 · Design sprint); consumers #12 (primary), #10, #14, #15, #17, #18; pilot metric S3
- **Priority:** the most important ADR for v1. "Never lose an edit" is the first value proposition and a pilot stop condition (pilot §4)

## Context

The user's top complaint about the incumbent is losing work. v1's promise: no save button, and **no network drop, expired session, closed tab or second tab ever discards an edit**. Pilot metric S3 counts autosave failures that are never recovered; the target is zero, and any lost edit stops the pilot round.

What [[v1-desktop-first]] removed: an offline-first app (service worker, installable PWA, offline first load). What it explicitly kept: never losing an edit, on any platform. So this ADR designs **local durability of unsynced edits**, not an offline app.

The failure modes to survive, in rough order of likelihood for a laptop user:

| # | Failure | Example |
|---|---|---|
| F1 | Network drops for seconds to hours | Wi-Fi blip, laptop lid closed mid-save, router restart |
| F2 | Auth session can't be refreshed | Laptop asleep for weeks with a revoked refresh token; refresh-token reuse across tabs; Supabase auth outage |
| F3 | Tab or browser closes, crashes or reloads with unsynced edits | Cmd-W, OS update restart, a deploy prompting reload |
| F4 | Server rejects a save | Validation error, payload too large, RLS mismatch, Supabase paused or down |
| F5 | The same recipe is edited in two places | Two tabs, or laptop + phone |
| F6 | The app version changes under an open tab | A deploy while the editor is open; an old draft written by older code |
| F7 | Local storage fails | Disk full, private browsing, storage cleared by the user |

## Decision drivers

1. Zero lost edits in the pilot (S3), and every failure observable.
2. Editing never blocks on the network or on auth.
3. Every #12 acceptance criterion is testable by an agent, mostly without secrets.
4. Simple enough that one developer can reason about every state. One user, documents of a few KB to tens of KB.

## Options considered

| Option | Survives | Against |
|---|---|---|
| A. Debounced save straight to Supabase, retry in memory | F1, F2 only while the tab stays open | F3 loses everything pending. The common case for "lost my recipe" |
| B. Same, plus `beforeunload` "you have unsaved changes" | F3 partly, by nagging | A prompt is not durability; crashes and restarts skip it |
| **C. Local write-ahead outbox: every edit is written to IndexedDB first, then synced as a whole document with a version check; overwritten server versions are kept as revisions** | F1–F6; F7 detected and surfaced | We build and test a small sync state machine ourselves |
| D. Local-first sync library (Replicache/Zero, PowerSync, ElectricSQL, RxDB) | F1–F6 | A new service or server, new data model, cost and lock-in, for one user. See [ADR 0001](0001-stack.md) option C |
| E. CRDT document (Yjs/Automerge) | F1–F6 and true concurrent merge | Solves a collaboration problem v1 doesn't have; binary docs complicate RLS, SQL and export |

## Recommendation

**Option C: a local write-ahead outbox with whole-document saves, optimistic concurrency, and server-side revisions as the safety net.**

### 1. What counts as an edit

An edit is a **committed field change**: a text field after 300 ms without typing or on blur/Enter; a select, checkbox, add, remove or reorder immediately. Committed edits are what we promise never to lose. Keystrokes inside the 300 ms window before a hard crash are the only accepted gap. On `visibilitychange → hidden` and `pagehide`, the pending field is committed immediately.

### 2. Write path

```
edit ─▶ in-memory document (React state) ─▶ engine recalculates (ADR 0004)
                │
                └▶ IndexedDB draft  (same tick, awaited before the status says "Saved on this computer")
                        │
                        └▶ sync loop ─▶ Postgres RPC save_document(...) under RLS
```

- **Local draft store (IndexedDB)**, database per user id. One record per dirty document: `{table, id, owner_id, base_version, base_body, body, schema_version, local_seq, dirty_since, attempts, last_error}`. `base_body` is the server body the edits started from (used for conflict display and future merges). Records for clean documents are deleted after a successful sync.
- Why IndexedDB over `localStorage`: transactional, not limited to ~5 MB, usable from a worker, and isolates records per document. `localStorage`'s one advantage (synchronous write) is covered by the commit-on-`pagehide` rule and the short debounce. `navigator.storage.persist()` is requested on first sign-in; Chromium grants it for engaged sites, which lowers eviction risk further.
- **Whole-document saves.** The unit is the document `body` ([ADR 0002](0002-data-model.md)). Saves are idempotent: replaying the latest local body is always correct, so there are no operation logs to order.
- **New objects** get a client-generated uuid and are created by the same save call (upsert), so creating a recipe offline works.
- **Append-only rows** (readings, client events) use a second outbox op, `insert_row`, idempotent by client uuid (`on conflict (id) do nothing`).
- **Load path.** Opening a document reads the local draft first. If a dirty draft exists, the editor shows the draft, not the server copy, and syncs it: if the server's version still equals the draft's `base_version` it is an ordinary save, otherwise it is a conflict (section 5). The editor never renders a server body over a newer local draft.

### 3. Sync loop

- Runs per document when it is dirty: 1 s after the last commit, at most every 5 s during continuous typing, and immediately on `online`, window `focus`, `visibilitychange → visible`, and auth `SIGNED_IN` / `TOKEN_REFRESHED`.
- **One writer per document per browser.** A tab takes a Web Lock (`navigator.locks`, name `doc:<table>:<id>`) when it opens a document for editing. A second tab gets the editor read-only with "Open in another tab: edit here instead", which hands the lock over through a `BroadcastChannel`. Intra-browser conflicts therefore can't happen.
- The call is a Postgres function, `security invoker` so RLS applies:

  `save_document(table, id, expected_version, schema_version, body) → {status, version, server_body?}`

  - `expected_version` matches (or the row doesn't exist and `expected_version = 0`) → write, `version + 1`, return `ok`.
  - Mismatch → return `conflict` with the current server body and version. Nothing is written.
  - Body fails the thin server checks ([ADR 0002](0002-data-model.md)) → `rejected` with a reason.
  - The function also writes `document_revision` checkpoints: one when the newest checkpoint for that document is older than 10 minutes, and always `pre_delete` and `pre_upgrade`.
- On `ok`: set `base_version`, `base_body`; if `local_seq` hasn't moved since the push, mark clean and delete the draft; otherwise loop.
- **Retry policy** for network errors, `5xx` and timeouts (10 s): exponential backoff with jitter from 1 s to a 60 s cap, forever, plus the immediate triggers above. Retrying is safe because saves are idempotent.

### 4. Auth expiry (F2)

- A `401` / expired JWT triggers one `refreshSession()`. If refresh fails, the outbox moves to `auth-required`: **no data is touched, editing continues**, drafts keep accumulating locally, and the status shows "Saved on this computer. Sign in to sync". Re-authentication follows [ADR 0003](0003-auth.md): email code inline, or Google by redirect (drafts survive the redirect).
- After sign-in, drafts are pushed only if the signed-in user id equals the drafts' `owner_id`.

### 5. Conflicts (F5)

For one user, a real conflict means the same recipe was edited on two devices while one was offline or signed out. Policy for v1: **the device that is saving now wins, and the version it overwrites is kept.**

- On `conflict`, the client calls `save_document` again with the server's version and its own body, passing `overwrite_reason = 'conflict'`. In the same transaction, the function stores the overwritten server body as a `document_revision` with reason `conflict_overwritten`.
- The client logs a `save_conflict` event and shows a persistent notice: "This recipe was also changed on another device. Your version is kept; the other version is in history. [Compare] [Restore other version]". Restoring is itself a normal save, so it is undoable the same way.
- Nothing is discarded silently; the worst case is a manual restore.
- **Not in v1:** an automatic field-level 3-way merge. The local draft keeps `base_body` and every list item has a stable id ([ADR 0002](0002-data-model.md)), so a merge can be added for v1.1 sharing without a data change.

### 6. Version skew (F6)

- Every draft and every server row carries `schema_version`. On load, older bodies go through the forward-only upgrade functions ([ADR 0002](0002-data-model.md)).
- If the server holds a **newer** `schema_version` than this client understands (an old tab after a deploy), the client opens the document read-only and asks for a reload. Its own unsynced draft is kept and upgraded after reload, so even then nothing is lost.

### 7. Local storage failure (F7)

- If an IndexedDB write fails (quota, private mode, blocked), the editor shows a **blocking** warning: "This browser can't save drafts. Changes are only safe once they show Saved", switches to save-immediately mode against the server, and logs `local_store_failed`.
- Storage cleared by the user while drafts are pending cannot be detected after the fact; it is the one loss the design can't prevent. The status indicator makes unsynced state visible so that it is never cleared unknowingly.

### 8. Save status the brewer sees

| State | Text | Meaning |
|---|---|---|
| `synced` | Saved | Server has the latest edit |
| `pending` | Saving… | Local draft written; sync in flight (shown at once; the header never says Saved while an edit is unsent) |
| `local-only` | Saved on this computer. Will sync when online | Network error, retrying |
| `auth-required` | Saved on this computer. Sign in to sync | Refresh failed |
| `conflict-resolved` | Notice with Compare / Restore | Section 5 |
| `rejected` | Couldn't save to the server: [reason]. Your changes are kept here | Non-retryable server rejection; draft kept, event logged |
| `no-local-store` | Blocking warning | Section 7 |

The status is in the editor header, the brew-day checklist and the batch log, always visible. Sign-out and closing a tab with unsynced drafts warn (`beforeunload`), as a courtesy on top of the durable draft, not instead of it.

### 9. Error events for pilot metric S3

Events go to the `client_event` table ([ADR 0002](0002-data-model.md)) through the same outbox (`insert_row`), so an event raised while offline arrives later.

| Event | When | Payload |
|---|---|---|
| `save_failed` | First failure in a dirty spell of a document | `failure_id`, reason class (`network`, `auth`, `server`, `rejected`, `conflict`), HTTP status |
| `save_recovered` | That spell ends with a successful sync | `failure_id`, duration, attempts |
| `save_conflict` | Section 5 | server and local versions |
| `save_rejected` | Non-retryable rejection | `failure_id`, reason |
| `local_store_failed` | Section 7 | error name |
| `draft_stale` | A draft is still unsynced 24 h after `dirty_since` (checked on app start) | age, reason class |
| `entry_session` | A recipe's first and last edit of an entry session (gap > 30 min ends a session) | start, end, edit count (pilot metric S2) |

**S3 = `save_failed` without a matching `save_recovered`, plus every `save_rejected` and `local_store_failed`**, per pilot round, from a SQL view `pilot_s3` used in the retro issue. `draft_stale` is a warning, not a loss: the draft still exists, and the retro checks it was recovered. No third-party error tracker in v1; this table is the record.

### 10. Testing #12's acceptance criteria

Two layers. The **unit layer** runs in `npm test` with no secrets (Vitest, fake clock, `fake-indexeddb`, and a fake transport that can return `ok`, `conflict`, `rejected`, `401`, or fail). The **e2e layer** runs Playwright against a preview or `next dev` with the dev Supabase project (CI, needs the dev keys).

| #12 AC | Unit (no secrets) | E2E (Playwright, dev project) |
|---|---|---|
| **Every change persists without a save action** | Commit rules: debounce, blur, `pagehide`; draft written before status changes | (a) Edit a field, wait for "Saved", reload, value present. (b) Edit and reload **immediately** (before the sync fires): value present from the draft, then "Saved". (c) Clear IndexedDB in a fresh context and load: value present from the server |
| **Network drop doesn't discard edits; they sync when it returns** | Transport fails N times then succeeds: draft retained, backoff schedule, single final write, `save_failed` → `save_recovered` | `context.setOffline(true)`; edit several fields; status shows "Saved on this computer"; **close the page**; go online; open a new page: edits present and synced (verified by reading the row with the test user's client in a second context) |
| **Expired session doesn't discard edits; they sync when the session returns** | Transport returns `401` and refresh fails: state `auth-required`, editing continues, drafts grow; after `SIGNED_IN` with the same user id, push; with a different id, no push | Sign in; block `**/auth/v1/token**` with `page.route` (refresh fails) and expire the access token (set a past-dated session in storage); edit; banner "Sign in to sync"; unblock; sign in with email code (OTP from the admin API, [ADR 0003](0003-auth.md)) in the inline dialog **without navigating**; edits synced. Repeat with Google redirect simulated by a full reload: drafts survive |
| **Failed saves never recovered are logged as error events** | Every path in section 9 emits exactly the right events | (a) Network-drop test above: one `save_failed` and one matching `save_recovered`, so `pilot_s3` shows 0. (b) Force a `rejected` (route returns the RPC's rejection): `save_rejected` row exists and `pilot_s3` shows 1. (c) Init script makes `indexedDB.open` throw: blocking warning and `local_store_failed` |
| **Keyboard-only entry of a typical recipe** | — | Enter a fixture recipe using only `keyboard.type`/`press`; computed OG/IBU/EBC equal `calculateRecipe` for the same document |
| (extra) Conflict | Conflict path: overwrite request, revision reason, notice state | Two browser contexts, same user: context B offline edits; context A edits and syncs; B goes online: B's version wins, A's version exists in `document_revision` with `conflict_overwritten`, and "Restore other version" brings it back |
| (extra) Two tabs | Lock acquisition and hand-over | Second tab opens read-only; "edit here" hands over; no `conflict` occurs |

The unit layer covers the state machine exhaustively; the e2e layer proves the real browser, IndexedDB, Supabase and RLS behave as the unit fakes assume. Both are required for #12.

### 11. Scope of the mechanism

The outbox is generic over the document tables (`recipe`, `equipment_profile`, `water_profile`, `custom_ingredient`, `batch`) and the row tables (`reading`, `client_event`). Every v1 surface gets autosave from it: equipment edits (#10), substitutions (#14, accept or cancel is an ordinary edit or no edit), water (#15), checklist ticks (#17, part of the batch document) and the batch log (#18).

## Consequences

- Positive: every failure mode in the table is either survived or surfaced and counted. The only accepted gaps are keystrokes in the last 300 ms before a crash and storage cleared by the user, both stated openly.
- Positive: the mechanism is small (a state machine, an IndexedDB store, one RPC, one revision table) and exhaustively testable without a network.
- Negative: we own a sync engine, however small. It is the riskiest code in v1 and gets the most tests after the calc engine.
- Negative: a reload **while offline** shows the browser's offline page, because v1 has no service worker. No edit is lost (drafts are in IndexedDB and reappear when the page loads again), but the editor is unavailable until the network returns. Adding a service worker is the v1.x fix if the pilot hits it; the platform analysis already describes it.
- Negative: "device saving now wins" can surprise when a stale offline device comes back. The notice and one-click restore make it recoverable, and for one user it should be rare. `save_conflict` events will show whether it is.
- `document_revision` grows with checkpoints every 10 minutes of editing; at tens of KB per body this is negligible for one user. A retention policy (e.g. keep 30 days of checkpoints, keep conflict and pre-delete revisions forever) can be added when it matters.
- Supabase being paused or down (see [ADR 0001](0001-stack.md)) degrades to `local-only` with nothing lost, but nothing syncs either; `draft_stale` events would show it.

## Decisions taken (2026-11-23)

1. **Conflict policy accepted:** the device saving now wins, the overwritten version is kept and restorable. Automatic merging waits for v1.1 sharing.
2. **Offline reload accepted:** reloading while offline shows the browser's offline page in v1. No edit is lost; the editor is unavailable until the network returns. A service worker is the fix if the pilot hits it.

## Related

[ADR 0001](0001-stack.md) · [ADR 0002](0002-data-model.md) · [ADR 0003](0003-auth.md) · [ADR 0004](0004-calc-engine-packaging.md) · `docs/m1/pilot.md` (S2, S3, §4) · `docs/phase-3/platform-pwa-vs-native.md` §6 (offline-first plan for when iOS comes) · [[v1-desktop-first]]
