# Pilot definition (phase 6)

> M1 deliverable. Source: [interview.md](interview.md), round 3. Exit gate for phase 6: the metrics are measurable from day one. §3 says how each one is measured.

## 1. Who and what

- **Who:** the founder alone, on the Brew Monk 30 L. Friends join with v1.1 (sharing), as a second round.
- **What:** take a recipe found online, enter and adapt it in Krausenbrew (equipment, substitutions, water), buy from the shopping list, and run brew day from the checklist.
- **Rounds, not a fixed length.** Round 1 is the first brew done with Krausenbrew. Each later brew is another round; scope adjusts between rounds. A pilot end date is decided later.

## 2. Round 1 runs in shadow

Miscalculation is the top risk the user named, so round 1 does not trust Krausenbrew blind:

1. Enter the recipe in Krausenbrew.
2. Enter the same recipe, same equipment and water, in Grainfather.
3. **Compare every displayed number before buying ingredients.**
4. Brew from Krausenbrew only. Grainfather stays closed on brew day.

From round 2 on, the shadow entry is dropped if round 1 matched.

## 3. Success metrics

| # | Metric | Target | Measured how, from day one |
|---|---|---|---|
| S1 | **Calculation parity** | Every number within the tolerance table (`docs/phase-2/formula-catalogue.md` §7), except recorded deviations (e.g. [[water-acid-constants]]) | Golden-fixture test suite in CI on every PR; plus the round 1 shadow comparison, written into the round's retro issue |
| S2 | **Time to enter and adapt a recipe** | Under 10 minutes (Grainfather today: 15–30) | The app records a recipe's first-edit and last-edit timestamps of the entry session. The user also notes the time in the retro |
| S3 | **No lost edits** | Zero | Every autosave failure that isn't later recovered is logged as an error event. Count must be 0; the user confirms in the retro |
| S4 | **Brew day without Grainfather** | Yes for the round | Retro question: did you open Grainfather on brew day? |

Measured OG/FG in the batch log are recorded but are **not** a parity metric: they measure the brewer's efficiency and fermentation, not the calculator.

## 4. Stop conditions

- **Any number outside tolerance that isn't a recorded deviation stops the round.** It becomes a bug issue with the recipe as a new golden fixture, and the round repeats after the fix.
- Any lost edit (S3 > 0) stops the round until the cause is fixed.

## 5. Feedback loop

1. After each brew day, open a GitHub issue **"Pilot round N retro"** (area: docs, type: research) with S1–S4 and free notes.
2. Each finding becomes its own issue in the backlog, or is closed with a reason.
3. Scope changes between rounds go through the roadmap doc ([v1-scope-and-roadmap.md](v1-scope-and-roadmap.md)); decision-level changes go to `wiki/decisions/`.

## 6. Round 1 passes when

S1–S4 all hit target. Then v1.1 (friends and sharing) gets its milestone.
