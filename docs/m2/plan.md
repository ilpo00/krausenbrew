# M2 · Design sprint: plan

> Started 2026-11-22. Phase 4 (IA and UX) with phase 3 (architecture) in parallel. Input: `docs/m1/` (value proposition, v1 scope, pilot). Milestone: **M2 · Design sprint**.

## Outcome

Wireframes and a clickable prototype of the v1 flows, plus accepted ADRs for the v1 critical path. **Exit gate:** the user walks through the prototype from "found a recipe" to "brew day done" and the findings are recorded (#22), and every critical-path ADR is accepted (#23).

## Workstreams

| # | Workstream | Issue | Depends on | Who |
|---|---|---|---|---|
| 1 | Information architecture and core flows | #19 | M1 | Coordinator session, started 2026-11-22 |
| 2 | Design direction and tokens | #20 | #19 (screens to style) | Coordinator, with the user picking a direction |
| 3 | Wireframes of the v1 screens | #21 | #19 | Coordinator or a design session |
| 4 | Clickable prototype, recipe → brew day | #22 | #20, #21 | Design session; user walkthrough closes it |
| 5 | Architecture ADRs (phase 3) | #23 | M1 only | Its own session, in parallel |
| 6 | Water: baking-soda probe | #24 | — | **The user** (in Grainfather), then a fixture update |
| 7 | Water: recommended-salt solver decision | #25 | — | **The user** |

In parallel, outside M2: the software-factory session writes high-level specs for #7–#18 in `docs/specs/`, proposes issue tracking and documents how the factory will work through them. Specs get refined after #19–#21 land.

## Order

1. #19 IA first: wireframes, tokens and specs all hang off its screen inventory.
2. #20 and #21 together, once the IA is agreed.
3. #22 prototype, then the walkthrough.
4. #23 ADRs run from day one, independent of the screens. The persistence ADR ("never lose an edit") is the most important one.
5. #24 and #25 whenever the user has a moment; #8 and #15 wait on them.

## Design inputs

- **Keep from Grainfather:** clarity of presentation, ease of use, the numbers.
- **Fix from Grainfather:** slowness, freezes while editing, session expiry overwriting work, substitution as an afterthought.
- **liesi carry-overs:** brew-day surface separate from the recipe page; wake lock; private by default.
- **Platform:** laptop browser first ([[v1-desktop-first]]); phone must not break.

## Not in M2

Visual polish beyond the tokens, marketing pages, anything in the "Not in v1" table of `docs/m1/v1-scope-and-roadmap.md`.
