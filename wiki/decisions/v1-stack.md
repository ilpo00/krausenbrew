---
type: decision
status: stable
updated: 2026-12-02
sources: [foundations-md, m1-plan]
tags: [stack, nextjs, supabase, vercel, backups, v1]
---

# v1 stack: Next.js on Vercel + Supabase, client-rendered, prod on Free with nightly dumps

v1 is Next.js App Router on Vercel with Supabase (Postgres, RLS, Auth). The product surfaces are client-rendered, user data is never written by server code, and prod runs on Supabase Free for pilot round 1 with a scheduled keep-alive and an encrypted nightly dump. Full record: `docs/phase-3/adr/0001-stack.md`.

## Context
Foundations picked the stack provisionally. [[v1-desktop-first]] then shrank v1 to three client-heavy screens for one brewer (recipe editor, brew-day checklist, batch log). The top value is "never lose an edit" ([[never-lose-an-edit]]); numbers come from a browser-side engine ([[calc-engine-package]]).

## Decision (accepted 2026-11-23)
- **Next.js App Router on Vercel + Supabase.** Alternatives rejected: a Vite SPA (simpler, but loses previews-as-usual and later public pages; it is the fallback if the App Router gets in the way), a local-first sync service (a second service for one user, and it hides what this project wants to show), Firebase (no SQL/RLS).
- **Three rules:**
  1. Editor, brew day and batch log are client components writing through `supabase-js` under RLS, via the outbox.
  2. **No server actions or route handlers for user-data writes.** A server action loses its payload when the network or session is gone. Server code is only the auth callback and route gating.
  3. Node runtime only; no Edge Functions; Postgres RPCs for server-side logic.
- npm workspaces: the app at the repo root, `packages/brew-calc`, `packages/catalog`.
- `npm test` = Vitest, no secrets, no Docker. `npm run test:e2e` = Playwright against the dev Supabase project (needs the dev key; CI and sessions that have it).
- Migrations are SQL files in `supabase/migrations/`, the only way the schema changes.
- Two Supabase projects, EU region: **dev** (D4, exists) and **prod** (created in M3).

## Prod on Free (decided 2026-11-23)
Supabase Free pauses idle projects and has no usable backups. The user chose Free for round 1 anyway (one user), with:
- a daily keep-alive request and a nightly `pg_dump` in a GitHub Actions workflow (`prod-db-backup`, M3 work);
- the dump encrypted with `age` to a public key committed in the repo; the private key lives only in the user's password manager;
- stored as a workflow artifact, 90-day retention;
- prod DB URL and anon key as GitHub Actions secrets, never in git or cloud sessions;
- done only after one restore drill succeeds.

Recovery point: one day for server-side loss. Unsynced edits are covered by the outbox, not the dump.

**Move to Pro** when the first friend joins (v1.1), or earlier on any pause or failed dump.

## Not Rust (decided 2026-12-02)
The user asked whether to build in Rust; the evaluation (`docs/research/rust-evaluation.md`) said no, and the user agreed. TypeScript stays end to end, including the calc engine. Reopen only on one of the note's four triggers: the calc budget breaks even in a Web Worker, a native-Swift iOS app needs a shared engine, a CPU-heavy server workload appears, or learning Rust becomes a stated goal.

## Consequences
- RLS policies are the security boundary: every write is client → Postgres. They get per-table tests ([[v1-data-model]]).
- Whether RLS tests run in `npm test` depends on a spike: Supabase migrations + RLS in PGlite.
- Next.js weight is accepted for previews, the auth callback and later public pages.

Related: [[v1-auth]], [[phase-0-decisions]] (D4, D5, D9), [[calc-engine-owns-the-numbers]].
