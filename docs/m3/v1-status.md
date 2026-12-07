# v1 status (2026-12-05)

Work paused on 2026-12-04 and resumed on 2026-12-05. This page says what is done, what is open, and what comes next.

## Built and merged (factory jobs 001–023)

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
| Batch and brew-day two-tab hand-over | #81 | PR #95 |
| Inline re-auth dialog in the recipe editor | #83 | PR #97 |

## Hosted environment

- Supabase project `ovncxduagqfhubrdnkak` has all 7 migrations. They were applied through the MCP, so run `supabase migration repair` before any `db push` (review-later 107).
- Vercel project `krausenbrew` has the Supabase URL and the publishable key. Production is deployed.
- The user has set up Google OAuth and the Supabase URL configuration.
- Email sign-in codes are **not** set up on hosted Supabase (review-later 119). Google is the only hosted sign-in for now.

## Production check (2026-12-05)

Reported by the author in issue #98: a check on production passed from sign-in through recipe, batch, shopping list, brew day and OG/FG readings.

Not checked on production: offline, two tabs, water, custom ingredients and phone layout.

## Focus until v1 ships (user, 2026-12-05)

1. Finish the v1 features.
2. Make it a proper runnable app.
3. Security testing.
4. Performance testing.
5. UI polish.

Agent reviews (code, UX, security) are paused until v1 is ready to ship. The factory gate and the two required CI jobs still run on every PR. To restore the reviews, revert the `routing` and `surface_reviewers` change in `factory/config.json`.

## Wrap status (2026-12-06)

- Merged since the 2026-12-04 pause: batch status and measured ABV (#99, status later removed in #103), date fields (#103), recipe delete (#104), security headers (#109), gate free port (#110), `rls_auto_enable` revoke (#111, migration not yet applied to the hosted database).
- Checked in production: sign-in, recipe edit and save under the CSP, two-tab read-only, batch readings with the FG-above-OG note, calendar fields, water profiles and salts, custom ingredient, 500 px layouts (no overflow) on recipe, batch, brew-day and shopping list.
- Not checked: offline mode, Safari, VoiceOver, true 390 px, the email-code sign-in (SMTP deferred).
- Performance: recipe page first paint about 1.1 to 1.9 s, 318 KB gzipped JavaScript in total; no load or Lighthouse run.
- Retrospective and v2 proposals: [v1-retrospective.md](v1-retrospective.md).
- CI minutes, recorded weekly: run [`factory/bin/ci-minutes`](../../factory/bin/ci-minutes) from the repo root (needs a signed-in `gh`). It prints the last 7 days of runs by event and a billed-minute estimate per workflow job.

## Open

1. **Known gaps:**
   - #12 criterion 4: Grainfather fixture parity through the UI.
   - 58 catalogue rows are `verified: false`.
   - No Safari or VoiceOver pass.
   - The "Saved" timing has not been checked against real Supabase.
   - No hop-stand temperature field.
   - No live screenshots of the #81 read-only state.
2. **#24** water probe (research, needs the user in Grainfather).

## Resume order

The steps listed at the 2026-12-04 pause are done. What is left is under "Open" and in the unchecked production areas above.

Factory cost as of 2026-12-04: $74.86 API-equivalent for 22 jobs. The factory quality review is in [factory-qc-2026-12-04.md](factory-qc-2026-12-04.md).

Proof run for #113 (docs-only CI mode).
