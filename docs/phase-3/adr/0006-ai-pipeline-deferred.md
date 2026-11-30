# ADR 0006: The AI pipeline is deferred to v2

- **Status:** accepted (2026-11-23)
- **Date:** 2026-11-22
- **Issue:** #23 (M2 · Design sprint)

## Context

Foundations lists an "AI pipeline" ADR in phase 3 and describes the pattern in §4.3: the LLM proposes ingredients and process, the calc engine computes every number, a validator checks style ranges, one retry. M1 then moved both AI features out of v1 (`docs/m1/v1-scope-and-roadmap.md` §3): **import from YouTube/web** (needs v1's recipe model first) and **recipe from leftover hops** (needs inventory). Phase 3's exit gate is "no TBD on the critical path"; the AI pipeline is not on v1's critical path.

## Options considered

| Option | For | Against |
|---|---|---|
| **A. Defer the AI pipeline ADR to v2; fix only the commitments that keep v2 cheap** | No speculative design, no model choice that would be stale by v2, no AI keys or cost in v1 | v2 starts with an ADR to write |
| B. Write the full AI ADR now | Complete phase 3 list | Model, provider, cost ceiling (D8) and prompt design would be decided without a recipe model in production or a pilot to learn from |

## Recommendation

**Option A.** v1 has no LLM calls, no AI SDK or provider keys, and no AI UI.

Commitments that hold now and shape v2:

1. **Invariant 1 stands:** an LLM may propose ingredients and process, never a number ([[calc-engine-owns-the-numbers]]).
2. **The AI's output target is the v1 recipe document** ([ADR 0002](0002-data-model.md)) minus computed values, so an imported or generated recipe enters the same editor, the same outbox and the same engine.
3. **The validator is the engine** ([ADR 0004](0004-calc-engine-packaging.md)): `calculateRecipe` plus style ranges, server-side by importing the same package.
4. **AI calls run server-side** (a Vercel function), never with a key in the browser, and under a cost ceiling to be set with D8.
5. **Ingredient data rules still apply** to generated recipes: generic ingredients from textbook ranges (ingredient-data-sources §6.7), never supplier data the licence forbids.

The v2 ADR is written when the first AI feature is scheduled.

## Consequences

- v1 ships with no AI dependency, cost or failure mode.
- Phase 3's "AI pipeline" row is closed as "deferred, with commitments" rather than left as TBD.

## Related

`docs/00-foundations.md` §4.3 · `docs/m1/v1-scope-and-roadmap.md` §3 · [ADR 0002](0002-data-model.md) · [ADR 0004](0004-calc-engine-packaging.md) · [[calc-engine-owns-the-numbers]] · [[phase-0-decisions]] (D8)
