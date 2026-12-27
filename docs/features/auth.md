# Auth

Auth (#9): Supabase Auth with Google and a 6-digit email code, cookie sessions through `@supabase/ssr` (`lib/supabase/`, `/sign-in`, `/auth/callback`, `/recipes`). Env vars are listed in `.env.example`: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (without them the app builds and `/sign-in` shows "not connected"), plus the Google client id and secret read by `supabase/config.toml`. App code never reads a service-role key (`scripts/check-client-bundle.mjs` checks the build). RLS tests are pgTAP in `supabase/tests/database/` (`17-tap.test.sql` covers the `tap` table: another user cannot read or change taps, anon has no access); they and the Supabase Playwright specs (`e2e/sign-in-supabase.spec.ts`, skipped without env vars) run only in the `supabase` CI job (`supabase start` needs Docker), not in `npm test`.

## Email sign-in switch (#270)

Email codes are offered only when `NEXT_PUBLIC_EMAIL_SIGN_IN` is exactly `1` (`emailSignInEnabled`, `lib/auth/email-sign-in.ts`). By default `/sign-in` and the re-auth dialog offer only Google.

- Next inlines the variable at build time: set it before `npm run build`, and rebuild after a change.
- `sendEmailCode` (`app/sign-in/sign-in-methods.tsx`) is the only caller of `signInWithOtp`, for the first send and "Send a new code". It runs in the browser; there is no server action. When the switch is off it returns `otp_disabled` and does not call Supabase.
- This is an app-level switch, not a security boundary. Anyone with the public anon key can still call Supabase's OTP endpoint directly; only the email provider and sign-up settings in the Supabase dashboard close that.
- CI sets it to `1` for the whole `supabase` job, whose e2e tests sign in by code. The `checks` job leaves it unset and tests the default.
- Tests: `app/sign-in/sign-in-form.test.tsx`, `app/sign-in/sign-in-methods.test.ts`, `app/recipes/[id]/reauth-dialog.test.tsx`, `e2e/sign-in.spec.ts` (default), `e2e/sign-in-supabase.spec.ts` (code sign-in).

## Sign-in abuse limits (#201)

`supabase/config.toml` pins the limits for the local and CI stacks. The three rate limits are Supabase's documented defaults (https://supabase.com/docs/guides/auth/rate-limits, read 2026-12-27).

### Pinned values

| Key | Value | Meaning |
|---|---|---|
| `[auth.rate_limit] token_verifications` | `30` | `/verify` requests per 5 minutes per IP address |
| `[auth.rate_limit] sign_in_sign_ups` | `30` | sign-up and code requests per 5 minutes per IP address |
| `[auth.rate_limit] email_sent` | `2` | emails per hour, project-wide, with the built-in sender |
| `[auth.email] max_frequency` | `"1s"` | minimum time between emails to one user, local and CI only |

`max_frequency` is `1s` on purpose. The recommended hosted value is 60 seconds, which is also the documented default, but four e2e tests ask for a second code for the same address within seconds and would each wait about a minute.

### What the local stack enforces

- Per-address limits: not enforced on the stock stack. The Supabase CLI passes `token_verifications` and `sign_in_sign_ups` to the auth server (GoTrue) but never sets `GOTRUE_RATE_LIMIT_HEADER`, and without that header GoTrue skips every per-address limit.
- With the header set, each address starts with 30 requests whatever the pinned value is. The value sets only the refill rate: 30 per 5 minutes is one every 10 seconds.
- `email_sent` applies only with custom SMTP (`[auth.email.smtp]`). The local stack sends to Mailpit with a fixed limit of 360000.
- `max_frequency` is enforced.

### The 429 check

`scripts/auth-rate-limit.test.ts` runs in the `supabase` CI job, in its own step. It copies the image, environment and network of the auth container named in `SUPABASE_AUTH_CONTAINER` into a second, temporary container, adds `GOTRUE_RATE_LIMIT_HEADER=X-Forwarded-For`, and posts wrong codes to it: 403 for the first 30, then 429, while another address still gets 403. It sends requests only to the container it started and removes it afterwards. Without the variable it is skipped, so `npm test` needs no Docker. `scripts/auth-limits.test.ts` runs in `npm test` and fails when the table above and `config.toml` differ.

### Hosted settings

`config.toml` does not reach the hosted project by itself. Do not apply it with `supabase config push`: the file also holds localhost redirect URLs. The owner sets the hosted values in the Supabase dashboard, under Authentication > Rate Limits and in the email provider settings.

| Setting | Current value | Recommended |
|---|---|---|
| Token verifications | owner to confirm in dashboard (2026-12-27) | 30 per 5 minutes per IP address |
| Sign-ups and sign-ins | owner to confirm in dashboard (2026-12-27) | 30 per 5 minutes per IP address |
| Emails per hour | owner to confirm in dashboard (2026-12-27) | 2 with the built-in sender; raise it with custom SMTP |
| Minimum interval per user | owner to confirm in dashboard (2026-12-27) | 60 seconds; Supabase lets you change it only with custom SMTP |
| SMTP sender | owner to confirm in dashboard (2026-12-27) | custom SMTP before public launch |
| Sign-ups allowed | owner to confirm in dashboard (2026-12-27) | |
| CAPTCHA | owner to confirm in dashboard (2026-12-27) | |

The app's own email switch does not replace these limits: see [Email sign-in switch (#270)](#email-sign-in-switch-270).

## Sign-in `next` (#159)

- `safeNext(value)` in `lib/auth/next.ts` returns `value` only when it is a string that starts with one `/` and has no `//`, `\`, `:` or control or whitespace character (U+0000 to U+0020, U+007F); anything else, including a non-string, an array or `""`, gives `/recipes`. Every reader and writer of `next` goes through it.
- `/sign-in` passes `safeNext(searchParams.next)` to `SignInForm`. The email-code path signs in on the page, then `router.push(next)` and `router.refresh()`. A visitor who is already signed in is still sent to `/recipes`, so Back from a new recipe cannot replay a `?start=1` copy.
- Google: `startGoogle` keeps `redirectTo` exactly `${origin}/auth/callback`, so the Supabase redirect allow-lists need no query string. Before `signInWithOAuth` it always writes the first-party cookie `nextCookie(next, secure)`: `kb_next=<encoded safeNext(next)>; Path=/auth/callback; Max-Age=600; SameSite=Lax`, plus `Secure` on https. Without a `next` (the re-auth dialog) it writes `/recipes`, which overwrites a value left by an abandoned attempt.
- `/auth/callback` reads `kb_next` from the `Cookie` header, decodes it, runs it through `safeNext` again and redirects there after a successful exchange, or to `/recipes` when the resolved URL's origin is not the request's. Every response, success or failure, clears it with `kb_next=; Path=/auth/callback; Max-Age=0`; failure redirects are unchanged.
- Tests: `lib/auth/next.test.ts` (every reject, kept paths, cookie string), `app/sign-in/sign-in-methods.test.ts` (cookie written before `signInWithOAuth`, `redirectTo` unchanged), `app/auth/callback/route.test.ts` (follows `kb_next`, open-redirect attempts, clearing on failure), `e2e/sign-in-supabase.spec.ts` (Google `redirect_to` and the `kb_next` cookie; email code with `next=//example.com` and `next=https%3A%2F%2Fexample.com` lands on `/recipes`).

## Limits (#200)

`supabase/migrations/20261216120000_body_size_and_row_caps.sql`, pgTAP `supabase/tests/database/17-body-size-and-row-caps.test.sql`.

- Body size: `equipment_profile`, `custom_ingredient`, `style` and `water_profile` each have a `<table>_body_size` check, `octet_length(body::text) <= 65536`. `recipe` and `batch` already had theirs.
- Row caps per `owner_id`, enforced by `public.enforce_row_cap()` (a `before insert` trigger per table, the cap as the trigger argument, SQLSTATE 23514): `client_event` 20,000; `document_revision` 50,000; `recipe_generation` 1,000; `recipe` 5,000; `batch` 1,000; `reading` 50,000; `custom_ingredient` 2,000; `style` 2,000; `water_profile` 500. Rows are counted by `NEW.owner_id`, so the security definer functions are capped too: `save_document` returns `rejected` (`invalid_body`) when a recipe or revision would pass its cap, and `reserve_generation` raises. Soft-deleted rows count. Two concurrent inserts can pass the cap together by a row or so; the trigger takes no lock.
- `sendEvents` (`lib/outbox/supabase-transport.ts`) resolves without throwing on 23514: a `client_event` batch refused at the cap is dropped and not retried. Any other error still throws as before.

New look (#307, `ui=2` cookie only): `/sign-in` passes `v2` to `SignInForm`, which shows the same h1, notices and methods on v2 foam (`app/public-v2.module.css`). The re-auth dialog is unchanged.
