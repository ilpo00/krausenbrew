---
type: decision
status: stable
updated: 2026-12-02
sources: [foundations-md, m1-plan]
tags: [ai, scope, v2]
---

# The AI pipeline is deferred to v2, with five commitments

v1 has no LLM calls, no AI SDK, no provider keys and no AI UI. Both AI features (import from YouTube/web, recipe from leftover hops) moved to v2 in M1. Full record: `docs/phase-3/adr/0006-ai-pipeline-deferred.md`.

## Why not decide now
Model, provider, cost ceiling (D8) and prompt design would be chosen without a recipe model in production or a pilot to learn from, and would be stale by v2. Phase 3's "AI pipeline" item is closed as "deferred, with commitments", not left TBD.

## Commitments that hold now (accepted 2026-11-23)
1. **Invariant 1 stands:** an LLM proposes ingredients and process, never a number ([[calc-engine-owns-the-numbers]]).
2. **Output target is the v1 recipe document** ([[v1-data-model]]) minus computed values, so imported or generated recipes enter the same editor, outbox and engine.
3. **The validator is the engine** ([[calc-engine-package]]): `calculateRecipe` plus style ranges, run server-side from the same package.
4. **AI calls run server-side** (a Vercel function), never with a key in the browser, under a cost ceiling set with D8.
5. **Ingredient data rules still apply:** generic ingredients from textbook ranges, never supplier data a licence forbids.

The v2 ADR is written when the first AI feature is scheduled.

**Reconfirmed 2026-12-02.** The user wants an AI-generated recipe as the baseline that is then adjusted by hand; this stays in v2. v1's recipe editor is designed as "baseline + manual adjustment" so a v2 AI draft enters the same flow (`docs/m2/information-architecture.md` §7). The round-2 recipe-generation benchmark informs whether the generator is worth building.

Related: [[phase-0-decisions]] (D8), [[m1-plan]].
