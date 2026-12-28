# Persona run on the new look (2026-12-27)

Three personas, `docs/v2/user-testing/personas.md`, on `7ab15df`, local build, new look on, at 393 px, 360 px, dark mode and 1280 px. No blockers: all three finished their task. The run was not repeated after the fixes below; CI now runs the e2e journeys on both looks.

| # | Finding | State |
|---|---|---|
| 1 | Batch page hides Brew day and Shopping list | Fixed, #328 |
| 2 | Brew this right after an edit fails and the message stays | Fixed, #330 |
| 3 | Edit opens far from the ingredients (new look) | Fixed, #331 |
| 4 | Changing a hop's use keeps the old time | Fixed, #329 |
| 5 | Half the pages still look old | Fixed, #336 to #340 |
| 6 | Only OG and FG readings; no readings during fermentation | Open |
| 7 | A finished brew day leaves the batch "Planned" | Open |
| 8 | Recipe creator has no leftover-ingredient or maximum-amount field | Open |
| 9 | "Add equipment, a fermentable and a yeast" names things already there | Open |
| 10 | Home workbench cannot keep what you tuned | Open |
| 11 | Home Sign in button touches the workbench card | Open |
| 12 | Yeast attenuation is larger than the yeast name in Edit | Open |
| 13 | Scaling leaves amounts like 15.7 g | Open |
| 14 | A new user has no styles | Open |
| 15 | Conflict notice uses developer wording | Open |
| 16 | Custom malt asks for PPG; crystal malts are in °L | Open |
| 17 | Way back to the old look is hidden under Account "Details" | Fixed, #336 |

Not tested: the real recipe model, Google sign-in, real phones, Safari, Linux fonts, a screen reader, full keyboard-only journeys, wake lock, offline recovery, session expiry, the tap display, print, library edit and delete, data download, account deletion, performance.
