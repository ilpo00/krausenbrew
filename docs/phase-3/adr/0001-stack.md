# ADR 0001: Stack for v1: Next.js App Router on Vercel, Supabase (Postgres, RLS, Auth)

- **Status:** accepted (2026-11-23)
- **Date:** 2026-11-22
- **Issue:** #23 (M2 · Design sprint)
- **Confirms:** foundations §3.1, §3.2 (provisional stack)

## Context

Foundations §3 picked Next.js on Vercel and Supabase provisionally, before v1 was scoped. M1 has since narrowed v1 to a **desktop-first web app for one brewer** ([[v1-desktop-first]]). The v1 surfaces are, in practice, three client-heavy screens: the recipe editor (with live calculations, substitution and water), the brew-day checklist, and the batch log. The top value is **never losing an edit**; the second is **trustworthy numbers**, which come from a pure TypeScript engine running in the browser ([ADR 0004](0004-calc-engine-packaging.md)).

So the question is not "which framework renders pages best". It is: which stack gives a reliable client-side editor, a database with per-owner security, sign-in, a preview URL per PR, and a test setup an agent can run in a cloud session without Docker or secrets.

## Decision drivers

1. Per-PR preview URL as the review surface (CLAUDE.md agent-ready rule 4).
2. `npm install && npm test` passes in a fresh clone without secrets (rule 2).
3. Row-level security per owner, enforced in the database, not in app code.
4. Sign-in with Google and a 6-digit email code ([ADR 0003](0003-auth.md)).
5. Low operational load: one person, no servers to run.
6. Keep the door open for v1.1 sharing and a later iOS client (platform analysis rules N1–N7).

## Options considered

| Option | For | Against |
|---|---|---|
| **A. Next.js App Router on Vercel + Supabase** (the provisional choice) | Vercel previews per PR out of the box. Supabase gives Postgres, RLS and Auth in one managed service with a JS client that works in the browser and in a future WebView or React Native client. Same stack as liesi: known patterns, portfolio continuity. Server rendering is there when public recipes arrive. | The App Router's strengths (server components, server actions) are mostly **unused** by a client-side editor, and server actions are actively harmful for autosave (see below). Two places code can run means discipline is needed about which one owns a write. |
| B. Vite + React SPA on Vercel (static) + Supabase | Simplest model for what v1 actually is: one client app. No server/client boundary to get wrong. Static export drops straight into Capacitor later. | Loses server rendering for later public pages; needs a separate router and auth callback handling. Leaves the foundations plan and the liesi pattern for a small gain. |
| C. Local-first sync stack (e.g. Replicache/Zero, PowerSync, ElectricSQL) over Postgres | Durability and conflict handling come from the library. | A second managed service or a self-hosted sync server, a new data model to learn, and cost, all for **one user**. Hides the very thing this project wants to show (how "never lose an edit" is achieved and tested). Revisit only if sharing in v1.1 makes concurrent editing real. |
| D. Firebase / Firestore | Offline persistence built in. | No SQL, no RLS in the Postgres sense, weaker fit for the relational parts (batches, readings for RAPT). Abandons D4 (hosted Supabase dev project), already set up. |

## Recommendation

**Option A, with three rules that remove its main risk.**

1. **Client-rendered product surfaces.** The recipe editor, brew-day checklist and batch log are client components that read and write through `supabase-js` under RLS, via the local outbox in [ADR 0005](0005-persistence-never-lose-an-edit.md). This is rule N2 from the platform analysis, now motivated by durability rather than Capacitor.
2. **No server actions or route handlers for user data writes.** A server action fails as a unit when the network or the session is gone, and its payload lives only in memory. Every user write goes through the outbox. Server code is limited to: the auth callback route, route gating (redirect to sign-in when there is no session), and nothing else in v1.
3. **Node runtime only** (Fluid Compute), no Edge Functions (foundations §3.1). No Supabase Edge Functions in v1 either; Postgres functions (RPC) cover the server-side logic ([ADR 0005](0005-persistence-never-lose-an-edit.md)).

Concrete choices that follow:

| Concern | Choice |
|---|---|
| Language | TypeScript, `strict` |
| Repo layout | npm workspaces. The Next app stays at the repo root (liesi lesson, foundations §5); `packages/brew-calc` is a workspace package ([ADR 0004](0004-calc-engine-packaging.md)); `packages/catalog` holds the licensed ingredient and style data ([ADR 0002](0002-data-model.md)) |
| Versions | Current stable majors at scaffold time (M3), pinned exactly in `package-lock.json`; no `latest` ranges |
| Database migrations | SQL files under `supabase/migrations/`, applied with the Supabase CLI. Migrations are the only way the schema changes |
| Unit and integration tests | Vitest. Runs the calc engine, the outbox state machine (with a fake clock and a fake IndexedDB) and, if the spike below passes, migrations + RLS on PGlite. **No secrets, no Docker.** This is `npm test` |
| End-to-end tests | Playwright against the PR preview (or `next dev`) and the hosted **dev** Supabase project (D4). Needs secrets, so it runs in CI and in sessions that have the dev key: `npm run test:e2e`, not part of `npm test` |
| Environments | Two Supabase projects: **dev** (exists, D4; previews and e2e) and **prod** (created in M3). Region in the EU, nearest to Finland |

**Spike before M3 build starts (half a day):** run the `supabase/migrations` SQL and the RLS policies inside PGlite (Postgres compiled to WASM, an npm devDependency) with a stub `auth` schema whose `auth.uid()` reads a session setting. If it works, RLS tests join `npm test` and run in every cloud session. If it doesn't (for example an extension PGlite lacks), RLS tests run in the e2e job against the dev project only. **(unverified: PGlite compatibility with Supabase-flavoured migrations.)**

## Consequences

- Positive: no new service beyond what foundations already planned; previews and the auth flow are standard; the editor is a plain client app whose durability we control and can test.
- Negative: Next.js brings framework weight that v1 barely uses. We accept it for previews, the auth callback, and later public pages. If the App Router fights the client-side editor during M3, option B is the fallback, and the outbox and engine move over unchanged because neither depends on Next.
- **Supabase Free projects pause after about a week without activity** (check the current terms when prod is created), and Free has no usable backups. Both clash with "never lose an edit". The ADR originally recommended Pro from round 1. **Decided 2026-11-23: prod runs on Free for pilot round 1, with a daily keep-alive and a nightly database dump; prod moves to Pro when friends join (v1.1).** Round 1 has one user, so the cost of Pro buys little that the job below doesn't cover. See "Prod on Free: keep-alive and nightly dump" below.
- Every write path is client → Postgres under RLS, so RLS policies are the security boundary. They get their own tests ([ADR 0002](0002-data-model.md)).
- Vercel ↔ GitHub link (foundations 0.10) becomes a prerequisite for the first M3 PR.

## Prod on Free: keep-alive and nightly dump (M3 work)

One scheduled GitHub Actions workflow, `.github/workflows/prod-db-backup.yml`, built in M3 alongside the prod project:

| Step | What | Schedule |
|---|---|---|
| Keep-alive | One read against the prod REST API with the `anon` key (for example `select` on a one-row health table readable by `anon` and holding no user data). The dump below is also database activity, but a REST request is what the pause rule is documented to count, so both run. **(Unverified: which activity Supabase counts; check in M3.)** | Daily |
| Dump | `pg_dump` (Supabase CLI `supabase db dump`, schema + data) of the prod database over the session pooler | Nightly |
| Encrypt | The dump is encrypted with [`age`](https://age-encryption.org) to a **public** key committed at `ops/backup-recipient.txt`. The private key never touches the repo or CI: it lives in the user's password manager | Nightly |
| Store | The encrypted file is uploaded as a workflow artifact with 90-day retention (the maximum for a private repo). A file older than that is gone by design | Nightly |
| Fail loudly | A failed run emails the user (GitHub's default for scheduled-workflow failures). A dump smaller than a floor (for example 1 KB) fails the run | Nightly |

Secrets: the prod database connection string and the prod `anon` key are **GitHub Actions secrets** (`PROD_DB_URL`, `PROD_SUPABASE_ANON_KEY`), never in git and never in cloud-session environments (D4: agents get the dev key only). The `age` recipient is a public key, so committing it leaks nothing.

Acceptance for the M3 job: one manual run produces an artifact; that artifact is decrypted locally and restored into a scratch database (the dev project's branch or a local Postgres) and a recipe written beforehand is present. A backup that has never been restored doesn't count.

What this gives and doesn't: recovery point of at most one day for server-side loss; recovery is manual (decrypt, `psql` into a new project). Edits not yet synced are protected by the outbox ([ADR 0005](0005-persistence-never-lose-an-edit.md)), not by this. Free's other limits (database size, egress) are far above what one user needs. GitHub disables scheduled workflows after 60 days without repository activity only in public repos; if the repo goes public (D5) before the move to Pro, check this.

**Trigger to move to Pro:** the first friend's account (v1.1), or any pause or failed dump in round 1, whichever comes first. On Pro, daily backups are included; the workflow keeps the dump as an off-site copy or is retired then.

## Related

[ADR 0002](0002-data-model.md) · [ADR 0003](0003-auth.md) · [ADR 0004](0004-calc-engine-packaging.md) · [ADR 0005](0005-persistence-never-lose-an-edit.md) · `docs/00-foundations.md` §3, §7 · `docs/phase-3/platform-pwa-vs-native.md` §6 (N1–N7) · [[v1-desktop-first]] · [[phase-0-decisions]] (D4, D9)
