# Phase 3 architecture decision records (v1)

Issue #23, milestone M2 · Design sprint. Each ADR has context, options considered, a recommendation and consequences. All are **proposed** until the user accepts them; accepted ADRs are then summarised in `wiki/decisions/` (not before).

| ADR | Topic | Recommendation in one line | Status |
|---|---|---|---|
| [0001](0001-stack.md) | Stack | Next.js App Router on Vercel + Supabase, with client-rendered product surfaces and no server actions for user data | proposed |
| [0002](0002-data-model.md) | Data model | Versioned JSONB documents for recipe, equipment, water, custom ingredients and batch; rows for readings and events; ingredient facts copied into recipes; batches freeze a snapshot; composite FKs + per-owner RLS | proposed |
| [0003](0003-auth.md) | Auth | Supabase Auth with Google + 6-digit email code; no Apple; no session time-box; re-auth inline without discarding edits; prod sign-ups closed | proposed |
| [0004](0004-calc-engine-packaging.md) | Calc engine | `packages/brew-calc` workspace package, zero dependencies, TS source transpiled by Next, synchronous in the browser (< 5 ms), golden fixtures read in place | proposed |
| [0005](0005-persistence-never-lose-an-edit.md) | Never lose an edit | IndexedDB write-ahead outbox, whole-document saves with a version check, saving device wins with the overwritten version kept, events for S3, #12 tested in two layers | proposed |
| [0006](0006-ai-pipeline-deferred.md) | AI pipeline | Deferred to v2, with five commitments that keep it cheap | proposed |

Foundations phase 3 also listed **offline**. For v1 that is settled by [[v1-desktop-first]] (no offline-first app) and ADR 0005 (local durability of unsynced edits). The offline-first plan for a later iOS client is `../platform-pwa-vs-native.md`.

## Decisions waiting on the user

Collected from the ADRs. Each has a recommended default.

| # | Question | Default | ADR |
|---|---|---|---|
| Q1 | Prod Supabase on Pro (no pausing, backups) or Free + keep-alive + nightly dump? | Pro from pilot round 1 | 0001 |
| Q2 | Change #9's AC: Google sign-in verified by a redirect test + manual check, not full e2e? | Yes | 0003 |
| Q3 | Close prod sign-ups for round 1? | Yes | 0003 |
| Q4 | Domain + email provider before round 1 or before v1.1? | Before v1.1; round 1 uses Supabase's built-in sender for the founder only | 0003 |
| Q5 | Conflict policy: saving device wins, overwritten version kept and restorable; no auto-merge until v1.1? | Yes | 0005 |
| Q6 | Accept that an offline **reload** shows the browser offline page in v1 (no edit lost)? | Yes | 0005 |
| Q7 | Batch snapshot refreshable until the first checklist tick? | Yes | 0002 |
| Q8 | Ingredient/style catalogue as JSON in the repo rather than a DB table? | Yes | 0002 |

## Spikes before M3 build

1. PGlite runs `supabase/migrations` and the RLS policies with a stub `auth.uid()` (decides whether RLS tests run in `npm test`). ADR 0001.
2. On the dev project: email OTP template with a 6-digit code, and `auth.admin.generateLink` returning an OTP usable by `verifyOtp` in tests. ADR 0003.
