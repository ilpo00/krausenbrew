---
type: decision
status: draft
updated: 2026-12-07
sources: [foundations-md]
tags: [ai, recipe, v2]
---

# Recipe creator: the model proposes intent, the engine computes the recipe

The v2 recipe creator takes a prompt plus references (pasted text, own recipes, ingredients on hand) and returns a draft that opens in the normal editor. Full record: `docs/phase-3/adr/0007-recipe-creator.md`.

- The model returns intent: ingredient ids with grist shares and hop roles, process, and targets (OG, IBU, EBC). The server computes amounts with the engine's solvers and every shown number with `calculateRecipe`; one retry when a target is missed ([[calc-engine-owns-the-numbers]], [[ai-pipeline-deferred]]).
- Clones (model flag or clone wording) show a warning that the brewery's recipe is not public and the draft is an estimate; the brand never appears on public pages.
- No URL fetching, images or video in v2.
- The model is not chosen: the route answers `not_configured` until the user picks one from evaluation reports (`npm run eval:recipes`). A `FakeModel` drives tests.

Open: model, provider and the monthly cost ceiling (user).
