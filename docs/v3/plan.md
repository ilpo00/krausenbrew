# v3 plan (updated 2026-12-16)

Built from [simulated user testing](../v2/user-testing/findings.md) (three personas, public pages, Aino's full lifecycle, Mikko's and Laura's editor and creator paths), then revised after waves A to C, the security audit and the performance baseline landed. A draft for the user to cut, not a commitment.

## Where v2 ended

Done and merged since the testing:

| Finding | Fix | PR |
|---|---|---|
| New recipe shows no numbers until Equipment is visited | Default equipment profile created on first load | #191 |
| Batch size changes the beer | Ask to scale ingredients (scale or keep) | #192 |
| Picker dead-ends on a missing ingredient | "Add it as your own ingredient" | #193 |
| Creator rationale lost on save | Kept as a recipe note | #194 |
| Batch can't be finished | Finish and archive; Archived list with Restore | #195, #208 |
| Creator failures say nothing | Notice where the prompt goes, specific failure messages | #196 |
| Public starter pages undersell the product | Numbers, mash/boil rows, one wording for whirlpool | #197 |
| (new) a display for the taps | Now serving: taps 1 and 2, `/serving` iPad view, taste scales | #207 |
| Security audit (#171) | Atomic daily slot, global monthly counter, token cap, size and row caps | #203, #204, #206 |
| Performance (#172, #173) | Lighthouse baseline, editor LCP 2.9 s to 0.9 s, 25-35% less JS on public pages, cost and headroom doc | #209, #212, #213, #214 |
| Theme | Light and dark switch in the bar and on `/account`; Serving follows the theme | #240 |
| Targets in the editor | Fit to target for IBU, OG and colour in the recipe editor | #242 |
| Factory | Gate rule for `e2e/verify/`, duplicate review-later numbers fail the gate, UX sweep (axe, 390 px), flaky e2e waits | #215, #216, #219, #220 |

## What is still open

1. **Open-beta blockers (need you).** Sign-in abuse limits and the email sender are not pinned (#201). The global monthly generation limit is unset (row 190). No sign-up gating decision. The model notice wording is mine, not yours. Hosted production has never been driven signed in by anyone but you.
2. **Catalogue reach (wave D).** Still 58 ingredients, 20 hops, no search on `/ingredients`, crystal malts in °L. More hops and malts need licence entries first (invariant 3); no agent can shortcut that.
3. **Targets in the editor.** Done (#242).
4. **Now serving, second slice.** Tags, a batch-level taste override, keg number and public URLs (the light theme is done, #240) were left out of slice 1.
5. **Brew day.** No timers (review-later row 49), no fermentation plan on starters, one hop line per addition in the shopping list.
6. **Recipe history (#105)** and the **water probe research (#24)** are unscheduled.
7. **Performance follow-ups.** Brew-day on a slow device, API latency including the real model, `/ingredients` stuck at 143 KB of shared JavaScript, the signed-in dashboard grew 238 to 256 KB, budgets are not enforced anywhere.
8. **Factory.** Verifier stage, preview run and planted-defect test (rest of #116); signed-in checks in the UX sweep (ledger 002); the gate surviving a corrupted worktree (#218); agent reviews are still paused.

## Proposed order

| Wave | Work | Needs |
|---|---|---|
| F: open beta | #201 limits pinned, global limit chosen, sign-up gating, notice wording, production signed-in check | You |
| D: reach | Licence entries, then more hops and malts; `/ingredients` search and °L to EBC | Licence work first |
| G: serving and brew day | Now serving slice 2; fermentation plan on starters; per-addition shopping list | One migration at most |
| E: only if asked | Timers; recipe history (#105) | Your call |
| H: factory | Verifier stage; signed-in UX sweep; un-pause reviews at ship | Your call on un-pausing |

## Decisions made (user, 2026-12-10)

- **Open beta (wave F) is parked.** The working hypothesis is that the owner is the only user. Sign-in limits (#201), the global monthly generation limit and sign-up gating are skipped until there are more users. The DeepSeek spend cap covers malicious use.
- **No timers in the app,** and not on the roadmap. The owner uses a separate brewing-controller timer. Maybe later.
- **Recipe history (#105) and the gate install fix (#218) are done** (PRs #223, #222).
- **Reviews:** un-pause only as a learning cycle, after a factory retrospective (#225). The retrospective recommends; the owner decides.
- **Production test data deleted** (recipe, two batches). The test water profile and custom malt were already gone.
- **Catalogue reach (wave D):** blocked on data licences, see `docs/phase-2/ingredient-data-sources.md` section 6.

## Decisions still open for the user

- Is the next goal open beta (wave F) or catalogue reach (wave D)?
- Global monthly generation limit, sign-up gating, and who writes the model notice.
- Timers in v3 or not; recipe history or not.
- Does "typical values, not yet checked against a cited source" stay on every public page?
- Delete the production "(delete me)" test data (recipe, batches, water profile, custom malt)?
- When to un-pause agent reviews.

## Not covered

Hosted production signed in (stays with you), the real model's output quality (the benchmark session owns it), the second device for the outbox, hop substitution and water salts by hand.
