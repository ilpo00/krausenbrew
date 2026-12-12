# Account

Account page (#234): `/account` (`app/account/page.tsx`) is a server page for signed-in users. A signed-out visitor, or one without Supabase configured, is redirected to `/sign-in?next=/account` ([Auth](auth.md)).

It shows the email and how the current session signed in: "Google" when the session's `amr` claim has an `oauth` method, "Email code" otherwise. `app_metadata.provider` is not used, because it records how the account was first created.

- **Sign out** (`scope: "local"`) and **Sign out everywhere** (`scope: "global"`) are `app/account/sign-out-button.tsx` over `signOut` (`lib/auth/sign-out.ts`). Both land on `/sign-in`; a returned error leaves the page in place with an alert. Local drafts stay on the device. There is no Sign out button elsewhere.
- Links to Equipment and Water.
- **Download my data** (`app/account/download-button.tsx`) builds `krausenbrew-data-YYYY-MM-DD.json` in the browser (the date is UTC) through the user's own session and RLS, with `buildExport` (`lib/account/export.ts`).

## Export

Keys and tables: `exported_at`, `recipes` (`recipe`), `batches` (`batch`), `readings` (`reading`), `equipment` (`equipment_profile`), `water_profiles` (`water_profile`), `ingredients` (`custom_ingredient`), `styles` (`style`). Rows carry all their stored columns; an empty table is `[]`.

- Soft-deleted rows (`deleted_at`) and readings of soft-deleted batches are left out.
- Each table is read in pages ordered by `id`, continuing after the last id until a page is empty, so a server response cap cannot truncate it.
- Any failed read means no file and an alert.
- Not exported: `tap`, `document_revision`, `client_event`, `recipe_generation`, and edits still unsent on a device.

A new table that holds user data must be added here or listed as not exported.

Tests: `app/account/page.test.tsx`, `lib/auth/sign-out.test.ts` and `lib/account/export.test.ts` run in `npm test`; `e2e/account.spec.ts` runs in the `supabase` CI job.
