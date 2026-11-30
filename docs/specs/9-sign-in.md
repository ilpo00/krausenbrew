# #9 Sign-in with Google and 6-digit email code

> Issue #9 · M3 · area:auth · size:m · Status: **high-level** · Approver: **always escalates** (auth, RLS)

## Summary
- Supabase Auth with two methods: Google OAuth and a 6-digit email OTP. A signed-in brewer lands on their own recipes.
- Row Level Security on every user-owned table from the first migration: recipes, equipment, ingredients, water profiles, batches.
- No Sign in with Apple in v1 ([[v1-desktop-first]]).
- The Google e2e criterion **can't be verified by an agent** as written. Real Google OAuth needs a human and a browser. See criterion 1.

## Purpose
Capability #1. Keeps every recipe private to its owner (liesi carry-over: private by default). This is the trust boundary for everything else in v1.

## Behaviour
- **Signed out:** one entry point offering "Continue with Google" and "Email me a code".
- **Email code:** the brewer enters an email, receives a 6-digit code, and enters it. No magic link (D3: links open outside an installed app).
- **Session:** long-lived, with silent refresh. An expired session must **never** discard unsaved work (#12 owns that behaviour; this issue must not redirect away from a dirty editor).
- **First sign-in:** creates the user's equipment profile from the preset (#10).
- **Sign out:** ends the session on this device.

## Data touched
`auth.users` (Supabase). An RLS policy pattern `owner_id = auth.uid()`, written once as a convention and reused by every later table. Possibly a `profiles` table, if the phase 3 data-model ADR wants one.

## Dependencies
- **S0:** app scaffold, hosted dev Supabase project (D4), Vercel preview.
- Phase 3 ADRs: auth, data model.
- Google OAuth client credentials. **A human creates these** in Google Cloud Console.

## Acceptance criteria
1. Email-code sign-in creates a session. Verify: an e2e test against Supabase local or the dev project, reading the code from the test inbox (Inbucket/Mailpit). *(sharpened: split from Google)* **Google sign-in** is verified by: (a) a unit/integration test that the OAuth callback route exchanges a code and creates a session, using a mocked provider; and (b) **one manual check by the user** on the Vercel preview, recorded in the PR. *(sharpened: the original "e2e test" is not agent-verifiable)*
2. A second test user cannot read or write the first user's recipes, equipment, ingredients, water profiles or batches. Verify: an RLS test suite (pgTAP or SQL tests) that runs in CI against Supabase local. *(sharpened: names every v1 table)*
3. No Sign in with Apple button exists in v1. Verify: the e2e test asserts no element with that accessible name.
4. Every table created in v1 has RLS enabled. Verify: a CI query on `pg_tables` / `pg_class.relrowsecurity` fails if any public table lacks it. *(added)*
5. No service-role key reaches the client bundle. Verify: a build-output grep for the key's env-var name and `service_role`. *(added)*

## Left to M2
The sign-in screen's layout, copy and branding; where sign-out lives; first-run experience after sign-in.

## Open questions
1. Does CI run Supabase local (needs Docker in GitHub Actions: fine) while cloud agent sessions use the hosted dev project? The two must hold the same migrations.
2. Email delivery for the dev project: Supabase's built-in mailer has low rate limits. Is it enough for the pilot (one user)? Probably yes.
