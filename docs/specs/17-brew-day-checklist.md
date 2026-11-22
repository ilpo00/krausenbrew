# #17 Brew-day checklist

> Issue #17 · M3 · area:brewday · size:m · Status: **high-level**

## Summary
- A separate surface (not the recipe page) that turns the recipe + equipment profile into ordered steps with this batch's engine-computed amounts. The brewer ticks steps off on a laptop.
- No timers. The Brew Monk controller owns them ([[v1-desktop-first]]).
- The screen stays awake; the wake lock is re-acquired on `visibilitychange`.
- It shares no components with the recipe page (liesi carry-over, CLAUDE.md).

## Purpose
Capability #8 and job #2 ("tell me exactly what to do, in order, with the amounts for my batch"). Pilot S4: brew day without Grainfather.

## Behaviour
- **Generation:** a pure function `recipe + profile + engine results → steps[]`, placed in the calc package or a sibling package (the ADR decides). For example:
  - fill strike water: mash volume, strike temperature
  - mash-in, then each mash step: temperature, time
  - heat sparge water, and sparge: sparge volume
  - pre-boil gravity check: expected pre-boil SG, pre-boil volume
  - boil: time, then each hop and late addition at its time
  - hop stand
  - chill, then transfer: post-boil volume
  - pitch yeast
  - record OG, with a link to the batch log (#18)
- Salts (#15) appear in the mash and sparge water steps.
- Steps are ticked off; tick state persists per batch (or per brew session), across reloads.

## Data touched
`brew_sessions` / checklist state (ticked step ids, started at). It probably belongs to the batch (#18). The data-model ADR decides.

## Dependencies
#7, #10, #12; #15 for salts; #18 if tick state lives on the batch.

## Acceptance criteria
1. Steps are generated from the recipe and profile with engine-computed amounts. Verify: a unit test of the generator for 3 fixture recipes (expected step list as a snapshot whose amounts equal the engine output), plus one e2e smoke test.
2. Ticked steps persist across reloads. Verify: an e2e test.
3. The screen stays awake while the checklist is open, and the wake lock is re-acquired on `visibilitychange`. Verify: a unit test of the wake-lock hook with a mocked `navigator.wakeLock`.
4. The brew-day surface shares no components with the recipe page. Verify: a dependency-cruiser (or equivalent) rule in CI that forbids imports between the two route folders except an allowed shared list (design tokens, engine). *(sharpened: names the tool and the exception)*
5. No timer UI exists. Verify: the e2e test asserts no countdown element. *(added)*

## Left to M2
The whole surface: one step at a time vs a full list, typography for reading from a distance, what "done" looks like, and how the batch log hands off.

## Open questions
1. Does the user mash in at strike temperature or heat in the vessel (all-in-one)? This decides whether the strike-temperature step exists (see #7 Q, catalogue §4.5 Q6).
2. Does a checklist belong to a batch (start brew → batch created), or is it stateless until the brewer logs a batch?
