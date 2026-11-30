---
type: decision
status: stable
updated: 2026-11-23
sources: [m1-plan]
tags: [auth, supabase, google, otp, v1]
---

# v1 auth: Google + 6-digit email code via Supabase Auth; re-auth never costs an edit

Supabase Auth with Google OAuth and a 6-digit email code. No Apple until an iOS client exists. An expired session never signs the brewer out of the editor or discards anything. Full record: `docs/phase-3/adr/0003-auth.md`.

## Context
The providers were already settled (D3, narrowed by [[v1-desktop-first]]). What this decides is configuration, and how sign-in interacts with [[never-lose-an-edit]].

## Decision (accepted 2026-11-23)
- **Providers:** Google; email OTP (code template, 6 digits, 10-minute expiry). Apple off.
- **No session time-box or inactivity timeout.** A brewer returning after weeks keeps their session.
- **Re-auth in place:** a failed save with `401` or a failed refresh moves the outbox to `auth-required`. Editing continues, a banner says the changes are saved on this computer, and an inline dialog offers the email code (no navigation) or Google (full redirect; drafts survive in IndexedDB).
- After sign-in, drafts are pushed only if the user id matches their owner.
- Sign-out with unsynced edits warns; local drafts are never deleted on sign-out.
- Server code only gates routes on first load; it never redirects an open editor.
- Redirect URLs: prod, localhost, the Vercel preview wildcard.

Decided 2026-11-23 from the open questions:
1. **#9's AC changed:** Google sign-in is checked by an e2e redirect test, a callback unit test with a mocked code exchange, and a manual Google sign-in on the preview in every release. Google blocks scripted sign-ins, so full e2e isn't reliable.
2. **Prod sign-ups closed** for pilot round 1 (one user). Dev stays open for test users.
3. **Domain and transactional email provider before v1.1**, not round 1. Supabase's built-in sender reaches only organisation members, which is enough for the founder.

## Testing
Email-code sign-in is e2e-tested on the dev project, reading the OTP through the admin API (spike: confirm `generateLink` returns a code `verifyOtp` accepts). RLS is tested per table with two users ([[v1-data-model]]).

## Consequences
- **v1.1 triggers:** buy the domain, set up the email provider, reopen prod sign-ups.
- Every release checklist carries a manual Google sign-in.
- When iOS comes, Apple sign-in becomes mandatory; identity linking by email makes it non-breaking, except "Hide my email" addresses.

Related: [[v1-stack]], [[phase-0-decisions]] (D3, D4).
