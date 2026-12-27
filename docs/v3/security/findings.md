# Security audit of v2: findings

Issue #171. Date 2026-12-09. Build: main at `a44eb16` plus #196. Everything ran against a **local** Supabase stack and a local `next start` (fake model provider); production was not touched, no secret value was read or written, and no service-role key was used. The real DeepSeek adapter was not called.

**Result:** 0 critical, 0 high, 4 medium, 7 low, 6 info. Nothing lets one user read or change another user's data. The weak spots are abuse limits (cost, storage, sign-in), and because the creator is switched on in production, the two generator findings are live exposure, not theory.

Fix issues (no `factory` label until triaged): #198, #199, #200, #201.

## Findings

| id | area | what | evidence | severity | fix |
|---|---|---|---|---|---|
| SEC-01 | Generator | The 20/day limit is counted before the model call but the row is written after it, so concurrent requests all pass. | 60 concurrent `POST /api/recipes/generate` from one user: 60x502 `model_failed`, 0x429; rows went 1 to 61. The next sequential request got 429 `daily_limit`. | medium | Fixed in #198: `reserve_generation` counts and inserts a pending row under a per-user advisory lock before the call. |
| SEC-02 | Generator | `RECIPE_MONTHLY_COST_CEILING_USD` is only checked for being a positive number (`lib/recipe-gen/provider.ts`); no code compares it with spend. Sign-up is open (`enable_signup = true`, no confirmations) and the DeepSeek request has no `max_tokens`. | The variable appears only in `provider.ts`, tests and docs. | medium | Partly fixed in #199: `max_tokens` (8192) is set and a server-only monthly request counter exists with no limit set (`request_limit` NULL). Open: the limit value (review-later row 190), a sign-up gate, and renaming the variable (row 204). Original advice: provider-side budget or a server-only counter (not computed from `recipe_generation`, row 158); set `max_tokens`; rename the variable if it stays a switch. #199 |
| SEC-03 | RLS / storage | No size cap on `equipment_profile`, `custom_ingredient`, `style` or `water_profile` bodies, and no per-owner row cap on any table. | `POST /rest/v1/equipment_profile` with a valid body plus a 6 MB extra key returned 201. Size checks exist only on `recipe`, `batch`, `client_event.payload`, `recipe_generation`. | medium | Fixed in #200: `*_body_size` checks (65,536 bytes) on the four tables and a `before insert` row-cap trigger on nine tables, with pgTAP tests; not applied to the hosted database until the user's OK. |
| SEC-04 | Auth | Auth rate limits are not pinned in `supabase/config.toml` (no `[auth.rate_limit]`). Locally, 45 wrong OTP codes in seconds were never throttled; 8 distinct emails were all accepted. Hosted sign-in on the default Supabase SMTP has a project-wide cap, so sign-in is a denial-of-service target. The hosted settings could not be read. | 45x `POST /auth/v1/verify` returned 403 `otp_expired`, no 429. Code is 6 digits, `otp_expiry = 600`. A same-email resend gets 429. | medium until hosted settings are read | Read the hosted settings, pin limits in config, decide on CAPTCHA and custom SMTP. #201 pins the limits in `supabase/config.toml`; the hosted values still need the owner. |
| SEC-05 | CSP / XSS | CSP allows `'unsafe-inline'` scripts and the session cookie is not HttpOnly, so any future XSS sink means token theft. No sink exists today. | Zero hits for `dangerouslySetInnerHTML`, `innerHTML`, `eval` in `app/` and `lib/`. | low | Nonce-based CSP (review-later row 141 defers it). Keep the no-sink rule in review. |
| SEC-06 | Headers | No HSTS from the app, `X-Powered-By: Next.js` is sent. Whether Vercel adds HSTS in production was not verified. | `curl -sI` on `/`, `/starters`, a 404. | low | `poweredByHeader: false`, `Strict-Transport-Security` in production, confirm with `curl -sI` after deploy. |
| SEC-07 | Auth | Session cookie: `SameSite=Lax`, no `HttpOnly`, no `Secure`, 400-day Max-Age (`@supabase/ssr` defaults). | `DEFAULT_COOKIE_OPTIONS` in `@supabase/ssr`. | low | `secure: true` in production; shorter `maxAge` if the product allows. |
| SEC-08 | RLS | Role `authenticated` holds `TRUNCATE`, `TRIGGER`, `REFERENCES` on 7 tables through default privileges. `TRUNCATE` ignores RLS but the Data API cannot reach it. | `information_schema.role_table_grants`. | low | Revoke them; add a pgTAP check over all public tables. |
| SEC-09 | Generator | The request body is parsed in full before validation; reference text allows 4,000 characters. | A 30 MB JSON body was parsed in 0.08 s and rejected 400. Vercel caps bodies at 4.5 MB. | low | Check `content-length` before `request.json()`. |
| SEC-10 | RLS | `save_document` returns `id_taken` for another user's recipe id and `ok` for a free id, so a known UUID's existence can be tested. UUIDs are random. | User B with A's id got `id_taken`; a random id got `ok`. | low | Accept, or return the same shape for both. |
| SEC-11 | pgTAP | Gaps: no generic guard that no `public` function is executable by `anon`; `batch_freeze_snapshot` (PUBLIC execute) has no test; no `TRUNCATE` test; no limit-concurrency test. | `batch_freeze_snapshot` appears in no file under `supabase/tests/database/`. | low | Add `public_functions_executable_by_anon()` next to `public_tables_without_rls()`. |
| SEC-12 | Docs | `docs/features/recipe-creator.md` says concurrent requests exceed 20 "slightly"; measured, it is unbounded. | See SEC-01. | low | Fixed in #198: the sentence is gone and the Route, Row and Data paragraphs describe reservation. |
| SEC-13 | Generator | Prompt injection cannot change a number: output must pass `validateIntent` (unknown keys rejected, bounds, ids resolved against the catalogue and the user's library) and the engine computes every number. Injected text only reaches `name` (100), `description` (500), `rationale` (2,000) as plain text. The system prompt holds no secret. | White-box: `intent.ts`, `handler.ts`, `deepseek.ts`. | info | Re-test with the real adapter. |
| SEC-14 | Data API | The PostgREST OpenAPI document is readable with the anon key. | `GET /rest/v1/` 200. | info | Accept. |
| SEC-15 | Secrets | `check-client-bundle.mjs` is a name check; a key pasted as a value under another name would pass. Source maps are off. | Read of the script. | info | Optionally add a value-pattern check. |
| SEC-16 | CSRF | The generator route does not check `Origin`, but CSRF is closed: JSON only, preflight returns no CORS headers, cookie is `SameSite=Lax`. | `OPTIONS` with a foreign Origin returned 204 with no `access-control-*`; `text/plain` and form posts got 400. | info | None. |
| SEC-17 | Privacy | Prompts and referenced recipes go to DeepSeek and `recipe_generation.prompt` is kept forever (no delete grant). The form now shows a notice (#188). | Migration `20261211120000`. | info | Add retention and deletion to the privacy decision before public launch. |

## Checked and fine

- **RLS:** all 10 public tables have RLS; all 7 UPDATE policies have `WITH CHECK`; no `auth.role()` or `user_metadata` in any migration.
- **Append-only tables** (`document_revision`, `client_event`, `recipe_generation`): select and insert only; the owner's PATCH and DELETE returned 403.
- **Functions:** none of the 4 `public` functions is `SECURITY DEFINER`; `save_document`, `delete_recipe`, `keep_revision` are `security invoker` with `search_path = public`; anonymous RPC calls returned 401 `42501`; `rls_auto_enable` execute is revoked.
- **View:** `pilot_s3` has `security_invoker = true`. **Foreign keys** include `owner_id`, so a row cannot reference another user's row.
- **Cross-user probe (B against A's recipe):** read, list, PATCH, DELETE returned `[]`; POST with `owner_id = A` returned 403; `save_document` overwrite, `delete_recipe`, `keep_revision` returned `not_found`; A's `client_event` and `document_revision` rows read `[]`; A's row was intact afterwards.
- **Signed out:** Data API 401 on every table; private routes 307 to `/sign-in`; public routes 200; `POST /api/recipes/generate` 401, GET 405.
- **Server actions** all call `auth.getUser()` before writing.
- **Service role:** absent from app code, CI and `.env.example`; a user JWT against `/auth/v1/admin/users` returned 403.
- **Secrets:** `npm run build` plus `check-client-bundle.mjs` exited 0; 0 files in `.next/static` match DEEPSEEK, `api.deepseek`, `service_role`, RECIPE_MODEL or RECIPE_MONTHLY; the only JWT-shaped string in the bundle is the public anon key; `.env` is gitignored; `origin/main` history has 0 matches for key patterns.
- **Dependencies:** `npm audit` and `npm audit --omit=dev` report 0 vulnerabilities; versions are exact-pinned.
- **Open redirect:** `safeNext` rejects `//`, backslash, colon, control characters; `/auth/callback` re-checks `kb_next` and compares origins.
- **Error bodies** are bare codes: no stack, key or provider body.
- **Headers** on every response: CSP with `frame-ancestors 'none'`, `object-src 'none'`, `connect-src` limited to self and Supabase; `nosniff`; `Referrer-Policy`; `Permissions-Policy`.
- **Timeouts:** 60 s per model call, `maxDuration = 150`, `model_timeout` with no retry after a first-call timeout.

## Not checked

Hosted Supabase settings (auth rate limits, SMTP, redirect allow-list, CAPTCHA, `jwt_expiry`, migration drift); production response headers (HSTS) and Vercel env scoping; prompt injection against the real model; the Google OAuth round trip; load beyond a 60-request burst.

## How to re-run

1. `supabase start -x logflare,vector,studio,imgproxy,edge-runtime` (local only).
2. Create two users through `/auth/v1/otp`, read the code from Mailpit, then `/auth/v1/verify`.
3. GET, PATCH, DELETE and POST (with `owner_id` set to the other user) against `/rest/v1/<table>` and the three RPCs, as user B and as anon.
4. Build with the local env and run `node scripts/check-client-bundle.mjs`.
5. `next start -p 3300` with `RECIPE_MODEL_FAKE=1 RECIPE_MODEL_PROVIDER=fake RECIPE_MONTHLY_COST_CEILING_USD=1`.
6. SEC-01: 60 parallel `POST /api/recipes/generate` as one user, count the statuses. SEC-03: POST a valid equipment body plus a 6 MB extra key.
7. `npm audit --omit=dev`.
