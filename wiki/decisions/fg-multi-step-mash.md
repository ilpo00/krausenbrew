---
type: decision
status: draft
updated: 2026-12-27
sources: [phase-2-research]
tags: [calc-engine, final-gravity, mash, grainfather]
---

# FG for multi-step mashes: keep the lowest-step rule

**Status: proposed (2026-12-27), waiting for the user.** Recommendation: keep Grainfather's lowest-step rule. Brewing sources agree that the length of each rest matters. None found gives a duration rule that also leaves our single-step results unchanged. No engine code changes with this page.

## The question
`apparentAttenuation` in `packages/brew-calc/src/gravity.ts` adjusts the yeast's attenuation by 2.25 points per °C from 67.5 °C, using the **lowest** mash step in 59 to 72.5 °C and ignoring its length. For 63 °C / 25 min, 67 °C / 45 min, 76 °C / 10 min and a 75 % yeast it gives 85.1 %, the same as a full hour at 63 °C. The user asked for best practice.

## What the sources say
**Documented**
- **Rest length matters.** [Palmer](http://howtobrew.com/section-3/chapter-16/): 20 min at 60 °C plus 40 min at 70 °C gives a sweeter beer, and swapping the times a drier one. [Braukaiser](http://braukaiser.com/wiki/index.php/Understanding_Attenuation): the longer the 63 °C rest, the more fermentable sugar. [BYO](https://byo.com/articles/fermentability-advanced-brewing/): the same, but temperature matters much more than time. None gives a formula for multi-step mashes.
- **A low rest does much of its work early.** [Parés Viader et al. 2021](https://www.mdpi.com/2306-5710/7/1/13/htm) cite over 85 % of peak fermentable sugar after 20 min at 62 °C. Their own lab mashes with 20 to 35 min at 63 °C, with or without a 72 °C rest, gave similar sugars.
- **Kinetic models use the whole temperature history.** Brandam et al. 2003 (DOI 10.1016/S1369-703X(02)00100-6) is one; we have not read the paper itself. [Brewtarget](https://github.com/Brewtarget/brewtarget/blob/abf295a95d9f57e16e5053340cfad17e3fe1e9ac/src/calculations/MashFermentability.h) implements it as a per-recipe option. Its tests quote the paper's model: 103 g/kg of fermentable sugar after 15 min at 63 °C, 114 after 60 min and 123 after 180 min.
- **Grainfather** uses the lowest step in its window (`docs/phase-2/formula-catalogue.md` §1.5, `docs/phase-2/fixtures/README.md`).

**Not documented**
- **Brewfather** says FG uses [mash temperature](https://docs.brewfather.app/settings), with a configurable slope. The pages we read do not say which step counts, or whether time does.
- **BeerSmith** documents a [linear adjustment](https://beersmith.com/help2/advanced.htm), not which step it uses. [Users testing it](https://beersmith.com/forum/index.php?threads/step-mashing-final-gravity.12825/) report that one rest, usually the second or hotter, sets the result and that its length has no effect.
- **Brewer's Friend**: nothing readable on which step counts.
- **A time-weighted mean temperature**: no source found that proposes or tests it for attenuation.

So "over-credits a short low rest" is plausible but not proven for 25 min. The 20-minute sugar data support a large credit; Palmer and the kinetic model support a smaller one than for 60 min.

## Candidates
Each rule ran in a scratch copy of the engine against the 43 user recipes and 5 probes (48), tolerance 1e-9. Only three have more than one step in the window: 602430, 970328 and probe 1326555. FG is for OG 1.050.

| Rule | Fixtures changed | User's case | FG | Source for the rule |
|---|---|---|---|---|
| **Lowest step (today)** | 0 / 48 | 85.1 % | 1.0074 | Grainfather |
| Time-weighted mean, steps in window | 3 / 48 | 79.3 % (65.6 °C) | 1.0103 | None found |
| Hottest step in window | 3 / 48 | 76.1 % | 1.0119 | BeerSmith, user reports only |
| Last step in window | 3 / 48 | 76.1 % | 1.0119 | Older or other Grainfather client |
| Longest step, lowest on a tie | 0 / 48 | 76.1 % | 1.0119 | None found |
| Lowest step of at least 20 min | 0 / 48 | 85.1 % | 1.0074 | Threshold is our reading of the sugar data |
| Lowest step of at least 30 min | 0 / 48 | 76.1 % | 1.0119 | None as a threshold |
| Kinetic model (Brandam, as in Brewtarget) | at least 42 / 48, inferred | not computed | not computed | Published and peer-reviewed |

Every rule except the kinetic model leaves single-step results unchanged. FG changes in the three recipes:

| Recipe | Lowest | Mean | Hottest or last |
|---|---|---|---|
| 602430 (62 °C / 40, 71 °C / 20) | 0.9953 | 0.9991 | 1.0067 |
| 970328 (62 °C / 30, 68 °C / 30) | 1.0059 | 1.0091 | 1.0122 |
| 1326555 (63 °C / 30, 69 °C / 20) | 1.0078 | 1.0106 | 1.0148 |

- The kinetic model was **not run**. The count is inferred from the values in Brewtarget's tests at its default malt and mash thickness: its neutral mash is 66 °C, ours is 67.5 °C, so all 42 single-step recipes with a yeast would move.
- The fixtures cannot choose between the four rules that change 0 / 48. In all three recipes the low rest is at least as long as the later one, so none tests a short low rest.
- The minimum-time and longest-step rules jump: one more minute on a step can move attenuation by 9 points.

## Recommendation
**Keep the lowest-step rule**, and keep explaining it next to FG as the editor does today (#255).

- No sourced rule meets the constraint. The one sourced method that uses time replaces the whole FG model and gives up parity ([[grainfather-as-oracle]]).
- The mean looks reasonable, but it would be our own invention presented as best practice, and it breaks three exact fixtures.
- The cost is real: about 3 gravity points between the lowest step and the mean in the user's case, more than the ±0.002 FG tolerance. Treat the FG of a step mash with a short low rest as probably on the low side.

## When to reopen
- Measured FG from the user's own step mashes keeps landing above the estimate. Those readings are the best evidence available, because they include the malt, yeast and equipment.
- The user prefers a time-aware estimate over parity. Then evaluate the Brandam model from the paper, as a separate labelled option. Brewtarget's code is GPL, so do not copy it.
