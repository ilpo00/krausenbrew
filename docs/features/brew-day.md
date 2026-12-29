# Brew day

Brew day (#17): `/batches/<id>/brew-day` (signed in) is a separate surface in `app/batches/[id]/brew-day/`, linked once from the batch page. `generateSteps` in `lib/batch/brew-day.ts` turns the frozen `recipe_snapshot` and `calc_snapshot` into ordered steps with stable ids (`mash-water`, `grain`, `grain-extract`, `late-<lineId>`, `pitch`, `ferm-<stepId>`, `hop-<lineId>`, `misc-<lineId>`); it states no gravity but the expected OG. Its one calculation is the strike temperature, from `brew-calc`. Ticked step ids are the optional `ticked` array in the batch body (no migration; ids no longer in the list are ignored) and save through the outbox like other batch edits, so they work offline. `useWakeLock` keeps the screen on and re-acquires on `visibilitychange` (the `/serving` display, [Serving](serving.md), imports it from here); timers are optional (below). Core ESLint `no-restricted-imports` blocks (`eslint.config.mjs`) stop the folder importing `app/recipes/`, `batch-view` or `batch-editor` and stop `app/recipes/` importing the folder; `lib/isolation-rule.test.ts` proves it. It takes the same `doc:batch:<id>` lock as the batch page (#81): a read-only tab shows the notice and disabled tick boxes (`app/batches/[id]/brew-day/brew-day-lock.test.tsx`, `e2e/brew-day-two-tabs.spec.ts`, which also checks that a batch tab and a brew-day tab exclude each other). `e2e/brew-day.spec.ts` skips its signed-in tests without Supabase env vars and runs in the `supabase` CI job.

The hop-stand step title reads `Whirlpool: <hop> for <n> min at <temp>` (the hop line's use id stays `hopStand`; recipe view, creator preview, starter page and workbench label it "Whirlpool" too).

Step order (#250): `mash-water`; `grain` (mash and steep fermentables with kg, omitted when none); mash steps (a first mash step with no time reads "for 60 min", the default, without changing the stored snapshot; later steps with no time show none) and mash misc; `sparge`; `pre-boil`; first wort hops; `grain-extract` (extract fermentables, only when present); `boil`; boil hops and misc by time; `late-<lineId>` ("Add <name> <amount> at flameout", every late fermentable, because the body stores no fermentable time); whirlpool; `chill`; `record-og`; `pitch` (yeast names; its id is unchanged, it now follows the OG reading); the first `ferm-<stepId>` (the primary); dry hops (`hop-<lineId>`, detail "At the end of primary", because the body has no dry-hop day; straight after `pitch` when the recipe has no fermentation steps); the other `ferm-<stepId>` ("<name>: <temp> °C for <n> days", recipe order); fermentation and packaging misc. Fermentable masses use `kgAmount` (2 decimals, #249; a small mass never reads 0). Old ticks on ids still in the list stay ticked.

Step copy (#280): `lib/batch/brew-day-copy.ts` holds `STEP_COPY`, a plain title, one help sentence and "Show me how" lines per kind of step. `stepCopy(id, recipe)` looks it up; it needs the recipe because `hop-` and `misc-` ids do not say which use or stage they are. The copy holds no numbers (amounts, temperatures and times stay in the step titles and details); the v2 view below shows it, v1 does not. A new step kind in `generateSteps` needs a copy entry. Tests: `lib/batch/brew-day-copy.test.ts`.

## Temperatures

Every step that heats, cools or pitches shows a temperature in its title and, in v2, under the big figure (`Step.temperature`; `caption` replaces the title line there when the line would only repeat the figure). Constants are in `packages/brew-calc/src/temperatures.ts`.

| Step | Temperature |
|---|---|
| Mash water | Strike temperature: Palmer's formula with mash water (dead space included) over mashed grain. No mashed grain, no temperature |
| Sparge | 75 °C |
| Mash steps, fermentation steps | The recipe's |
| Boil | 100 °C |
| Whirlpool | The line's, else 90 °C, which is what the IBU calculation assumes |
| Chill, pitch, dry hop | The first fermentation step's, else 19 °C |
| Gravity samples | Cool to 20 °C |

The brewer can set the grain temperature (0 to 40 °C, default 20) on the mash water step; it is the optional `grainTemperatureC` in the batch body (no migration) and only changes the strike temperature. The formula does not model heat lost to the kettle.

## Changing hops during a brew

A batch keeps a frozen copy of the recipe: later recipe edits do not reach it, and a batch never writes to the recipe. What was actually brewed is the optional `brewedHops` list in the batch body (absent means as planned; no migration). Decision: `wiki/decisions/batch-changes.md`.

- Hop steps have "Change this hop" (hop, grams, alpha acid, minutes) and "Back to the plan"; the boil step (and in v2 each hop step) has "Add a hop". "Work out the grams" fills the amount that restores the planned IBU (`gramsToPlan`). A hop at 0 g reads "Leave out <name>".
- After a change the brew day shows brewed and planned IBU and, for gaps of at least 1 IBU, suggestions: another amount, or an earlier time, for an addition that is not ticked and still fits the minutes of boil left, which the brewer types in (default: the whole boil). Nothing changes until "Use this".
- Brew day steps and the shopping list read the brewed hops; the batch page lists the differences under "Changed on brew day". Its Numbers table stays the plan.
- Solvers: `hopMassForTotalIbu`, `hopMinutesForTotalIbu` in `brew-calc`; logic in `lib/batch/changes.ts` (tests beside it); controls in `brew-day/hop-changes.tsx`.
- Not covered: malt, yeast and volume changes, extending the boil.

## Optional timers

Mash steps, timed mash additions, the boil and a whirlpool stand offer "Start N min timer"; nothing starts by itself. `timers` in the batch body (optional, no migration) maps a step id to the wall-clock end time, so a reload or another device shows the same remaining time and nothing counts intervals. A tick does not stop a timer. Running timers show above the steps (v2 also while you are on another step), the boil timer names the next unticked addition, and its remaining time fills "Minutes of boil left". At zero it reads "Time is up", and beeps and vibrates once if the page is open and was tapped; there are no notifications. Finished timers older than 12 hours are not shown. Logic: `lib/batch/timers.ts`; UI: `brew-day/timers.tsx`.

## v2: one step at a time (#281)

With the `ui` cookie at `2` ([New look switch](navigation.md#new-look-switch)), `page.tsx` passes `ui` to `BrewDayEditor`, which branches only where it renders the ready view: v1 is the header and `Checklist`, v2 is `StepByStep`. Loading, ticks, the outbox, the lock and the wake lock are the same code for both, so a tick made in one shows in the other.

- `step-by-step.tsx` holds the view state: the current step, the steps marked Done since the view opened (for Undo) and whether the list is open. A new visit starts at the first unticked step with nothing to undo. `step-selection.ts` has the rules as pure functions.
- `step-view.tsx` and `step-view.module.css` draw it: the `stepCopy` title as the `<h1>`, the step's `amount` as the biggest figure, the `generateSteps` title, details and help on foam; the save status, Done and Undo on the beer's colour. The step position ("4 of 14") opens the list of all steps. A ticked step offers "Mark as not done" instead of Done.
- The beer area's level follows the share of listed steps ticked (`--level`, 0 to 1, on `.beer`): the height eases over 300 ms, and changes at once under reduced motion.
- `amount` on `Step` is the formatted string already in the title: volume, gravity, boil time, mash or fermentation temperature, or the weight of a hop, misc or late fermentable. `grain`, `grain-extract` and `pitch` have none; their details are shown larger instead. A new step kind needs an `amount` if its title has one.
- The top row (Leave, Shopping list, step position) is marked `data-v2-row`, so the site bar adds no row and only its Menu button shows at the right end ([v2 bar](navigation.md#v2-bar)). Below 400 px the row's padding narrows and below 380 px its text is 1rem, so it stays one row down to 360 px with a two-digit step position; narrower than about 330 px it wraps.
- Focus moves to the `<h1>` on open and after Done, Undo or choosing a step. In a read-only tab only Done, "Mark as not done" and Undo are disabled.

Tests: `page.test.tsx`, `step-selection.test.ts` and `step-view.test.tsx` in the folder; `e2e/brew-day.spec.ts` (switching versions, Done, Undo, 390 px, and offline and wake lock on both versions) and `e2e/brew-day-two-tabs.spec.ts` (both versions).
