# Phase 3 architecture decision records (v1)

Issue #23, milestone M2 · Design sprint. Each ADR has context, options considered, a recommendation and consequences. All six were **accepted on 2026-11-23**. Each is summarised in `wiki/decisions/` (see the wiki index).

| ADR | Topic | Recommendation in one line | Status |
|---|---|---|---|
| [0001](0001-stack.md) | Stack | Next.js App Router on Vercel + Supabase, with client-rendered product surfaces and no server actions for user data | accepted |
| [0002](0002-data-model.md) | Data model | Versioned JSONB documents for recipe, equipment, water, custom ingredients and batch; rows for readings and events; ingredient facts copied into recipes; batches freeze a snapshot; composite FKs + per-owner RLS | accepted |
| [0003](0003-auth.md) | Auth | Supabase Auth with Google + 6-digit email code; no Apple; no session time-box; re-auth inline without discarding edits; prod sign-ups closed | accepted |
| [0004](0004-calc-engine-packaging.md) | Calc engine | `packages/brew-calc` workspace package, zero dependencies, TS source transpiled by Next, synchronous in the browser (< 5 ms), golden fixtures read in place | accepted |
| [0005](0005-persistence-never-lose-an-edit.md) | Never lose an edit | IndexedDB write-ahead outbox, whole-document saves with a version check, saving device wins with the overwritten version kept, events for S3, #12 tested in two layers | accepted |
| [0006](0006-ai-pipeline-deferred.md) | AI pipeline | Deferred to v2, with five commitments that keep it cheap | accepted |
| [0007](0007-recipe-creator.md) | Recipe creator | Model proposes intent, engine computes; clone warning; model and cost ceiling open | accepted (model open) |

Foundations phase 3 also listed **offline**. For v1 that is settled by [[v1-desktop-first]] (no offline-first app) and ADR 0005 (local durability of unsynced edits). The offline-first plan for a later iOS client is `../platform-pwa-vs-native.md`.

## Decisions taken (2026-11-23)

The user accepted the coordinator's recommended answers.

| # | Question | Answer | ADR |
|---|---|---|---|
| Q1 | Prod Supabase plan | **Free for round 1**, with a daily keep-alive and a nightly encrypted dump (M3 work). Move to Pro when friends join (v1.1) | 0001 |
| Q2 | #9's AC for Google sign-in | **Changed:** redirect test + callback unit test + manual check per release | 0003 |
| Q3 | Prod sign-ups for round 1 | **Closed** | 0003 |
| Q4 | Domain + email provider | **Before v1.1**, not round 1; Supabase's built-in sender for round 1 | 0003 |
| Q5 | Conflict policy | **Accepted:** saving device wins, overwritten version kept and restorable; auto-merge in v1.1 | 0005 |
| Q6 | Offline reload shows the browser's offline page | **Accepted** (no edit lost) | 0005 |
| Q7 | Batch snapshot refreshable until the first checklist tick | **Yes** | 0002 |
| Q8 | Catalogue as JSON in the repo | **Yes** | 0002 |

## M3 work these decisions add

- `prod-db-backup` scheduled workflow: daily keep-alive, nightly `age`-encrypted dump as a 90-day artifact, one restore drill before it counts (ADR 0001).

## v1.1 triggers

- Move prod to Supabase Pro (also triggered early by any pause or failed dump in round 1). ADR 0001.
- Buy the domain, set up a transactional email provider, reopen prod sign-ups. ADR 0003.
- Automatic merge for concurrent edits, if sharing makes conflicts real. ADR 0005.

## Spikes before M3 build

1. PGlite runs `supabase/migrations` and the RLS policies with a stub `auth.uid()` (decides whether RLS tests run in `npm test`). ADR 0001.
2. On the dev project: email OTP template with a 6-digit code, and `auth.admin.generateLink` returning an OTP usable by `verifyOtp` in tests. ADR 0003.
