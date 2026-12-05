# v1 status (paused 2026-12-04)

Work paused on 2026-12-04 so that the free Vercel deploy quota and GitHub Actions minutes can recover. This page says what is done, what is open, and how to resume.

## Built and merged (factory jobs 001–021)

| Area | Issues | Merged in |
|---|---|---|
| Calc engine: gravity, ABV, IBU, colour, volumes, water and salts | #7, #8 | PR #35, #38 |
| Sign-in: Google and email code | #9 | PR #40 |
| Equipment profile | #10 | PR #42 |
| Ingredient catalogue, custom ingredients, styles | #11 | PR #44 |
| Recipe editor with outbox autosave, live numbers, water, substitution | #12, #13, #15, #14, #46 | PR #47, #49, #51, #61, #70 |
| Batch log, brew-day checklist, shopping list | #18, #17, #16 | PR #54, #56, #58 |
| Editor hardening: two tabs, conflict compare, edit session, keyboard e2e, save status | #64, #65, #66, #67, #69 | PR #82, #85, #87, #89, #73 |
| Misc additions, fermentation schedule, misc on brew day and shopping list | #68, #76, #78 | PR #77, #91, #93 |

## Hosted environment

- Supabase project `ovncxduagqfhubrdnkak` has all 7 migrations. They were applied through the MCP, so run `supabase migration repair` before any `db push` (review-later 107).
- Vercel project `krausenbrew` has the Supabase URL and the publishable key. On 2026-12-04 it had **no production deployment**, only branch previews.
- The user has set up Google OAuth and the Supabase URL configuration.
- Email sign-in codes are **not** set up on hosted Supabase (review-later 119). Google is the only hosted sign-in for now.

## Open

1. **#81 (PR #95)**, batch and brew-day two-tab hand-over:
   - Approved, then fixed by the coordinator on head 9b8d05d.
   - Its CI never ran (GitHub billing block).
   - Rerun CI, then merge only if all six jobs pass (review-later 118).
2. **#83**, inline re-auth dialog: not started.
3. **Deployed end-to-end check, never done.** Sign in with Google, create a recipe, start a batch, run brew day, log OG/FG, all on the production URL. v1 is not "working" until this passes.
4. **Known gaps:**
   - #12 criterion 4: Grainfather fixture parity through the UI.
   - 58 catalogue rows are `verified: false`.
   - No Safari or VoiceOver pass.
   - The "Saved" timing has not been checked against real Supabase.
   - No hop-stand temperature field.
   - No live screenshots of the #81 read-only state.
5. **#24** water probe (research, needs the user in Grainfather).

## Resume order

1. Done 2026-12-05: the repository is public, so Actions minutes are free.
2. Rerun CI on PR #95, then merge it if it is green.
3. Confirm Vercel has a production deployment, and that its domain matches the Google and Supabase redirect settings.
4. Run the deployed end-to-end check in item 3 of "Open".
5. Run the factory on #83.

Factory cost so far: $74.86 API-equivalent for 22 jobs. The factory quality review is in [factory-qc-2026-12-04.md](factory-qc-2026-12-04.md).
