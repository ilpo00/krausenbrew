# Account

Account page (#234): `/account` (`app/account/page.tsx`) is a server page for signed-in users. A signed-out visitor, or one without Supabase configured, is redirected to `/sign-in?next=/account` ([Auth](auth.md)).

It shows the email and how the current session signed in: "Google" when the session's `amr` claim has an `oauth` method, "Email code" otherwise. `app_metadata.provider` is not used, because it records how the account was first created.

- **Sign out** (`scope: "local"`) and **Sign out everywhere** (`scope: "global"`) are `app/account/sign-out-button.tsx` over `signOut` (`lib/auth/sign-out.ts`). Both land on `/sign-in`; a returned error leaves the page in place with an alert. Local drafts stay on the device. There is no Sign out button elsewhere.
- **Display name** (#235, `app/account/display-name-form.tsx`): optional, at most 40 characters, see [Display name](#display-name).
- Links to Equipment and Water.
- **Appearance**: the same device, light or dark, see [Theme](theme.md).
- **New look**: a checkbox (`app/ui-switch.tsx`), directly after Appearance in the old view and at rest in the [new look view](#new-look-view), that writes the `ui` cookie (`1` or `2`), which the root layout turns into `data-ui` on `<html>`; with no valid cookie it is `DEFAULT_UI` (`lib/ui-version.ts`). See [New look switch](navigation.md#new-look-switch). Tests: `app/account/page.test.tsx`, `app/ui-switch.test.tsx`, and `e2e/account.spec.ts` (switch, reload, 390 px).
- **Download my data** (`app/account/download-button.tsx`) builds `krausenbrew-data-YYYY-MM-DD.json` in the browser (the date is UTC) through the user's own session and RLS, with `buildExport` (`lib/account/export.ts`).
- **Delete account** (#235) is the last section, see [Delete account](#delete-account).

## New look view

With `ui` = `2` the page is the v2 shell (`app/v2-page.module.css` and `app/account/account-v2.module.css`); the old view is unchanged otherwise. At rest it shows, in order: Email, the display name form, Sign out, Download my data, New look, a closed native `<details>` labelled "Details", then Delete account. Details holds "Signed in with", Sign out everywhere, the Equipment and Water links and Appearance. New look is outside Details so the way back to the old look is one step away. The components are the same as in the old view. Alerts and the Delete account confirm button use the v2 ink colours, not red.

Toggling New look replaces one view with the other, so the checkbox is a new element. `UiSwitch` remembers the toggle and, when a switch with the chosen value appears, focuses it (and first opens a `<details>` around it, if there is one). A normal page load does neither. The footer switch on public pages stays mounted and takes focus after the refresh, which also clears the request.

## Display name

Stored in the user's own metadata key `display_name` through `supabase.auth.updateUser`, not `name` or `full_name`, which the Google provider writes. No migration. Save trims the value; an empty value clears it. "Saved" appears only after the server accepts the change and goes away when the field is edited; a failure shows an alert and keeps the typed text.

`displayName` (`lib/account/display-name.ts`) reads it for the field and the home greeting ([Home](home.md)). The user can write metadata directly, so a non-string is ignored and the value is trimmed and cut to 40 characters. It is display only, never used for permissions, and not part of Download my data.

## Delete account

`app/account/delete-account.tsx`: a modal dialog whose confirm button is disabled until the field holds exactly `delete`. Removed: the account, the sign-in and every user-owned row (recipes, batches, readings, taps, equipment profiles, water profiles, own ingredients and styles, recipe history, events and recipe creator prompts). It cannot be undone, and there is no recent-sign-in check.

`public.delete_account()` (`supabase/migrations/20261217120000_delete_account.sql`) is `security definer` with an empty `search_path`, takes no arguments, deletes the `auth.users` row of `auth.uid()` and raises without one. Only `authenticated` (and `service_role`, for which it raises) can execute it. Every user table cascades from `auth.users`; a new table with user data needs the same `on delete cascade`. No service-role key is used by the app.

If the call fails, the dialog stays open with an alert and nothing on the device changes. After it succeeds, in this order: delete the IndexedDB database `krausenbrew-drafts-<userId>` (`deleteDraftStore`, `lib/outbox/store.ts`, which resolves on success, error and blocked), sign out with `scope: "local"`, go to `/` and refresh. A failure in either of the first two does not stop the move to `/`.

- Drafts on other devices stay until their site data is cleared.
- An access token already issued stays valid until it expires, but it cannot create rows for the deleted user (`owner_id` references `auth.users`).
- Until the migration is applied to the hosted database, the button on the hosted app fails with the alert.

## Export

Keys and tables: `exported_at`, `recipes` (`recipe`), `batches` (`batch`), `readings` (`reading`), `equipment` (`equipment_profile`), `water_profiles` (`water_profile`), `ingredients` (`custom_ingredient`), `styles` (`style`), `recipe_generations` (`recipe_generation`: the prompts typed into the recipe creator, pending ones included). Rows carry all their stored columns; an empty table is `[]`.

- Soft-deleted rows (`deleted_at`) and readings of soft-deleted batches are left out.
- Each table is read in pages ordered by `id`, continuing after the last id until a page is empty, so a server response cap cannot truncate it.
- Any failed read means no file and an alert.
- Not exported: `tap`, `document_revision`, `client_event`, and edits still unsent on a device.

A new table that holds user data must be added here or listed as not exported.

Tests: `app/account/page.test.tsx`, `app/account/delete-account.test.tsx`, `app/account/display-name-form.test.tsx`, `lib/outbox/store.test.ts`, `lib/auth/sign-out.test.ts` and `lib/account/export.test.ts` run in `npm test`; `supabase/tests/database/18-delete-account.test.sql` and `e2e/account.spec.ts` run in the `supabase` CI job.
