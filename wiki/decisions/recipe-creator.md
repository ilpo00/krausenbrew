---
type: decision
status: draft
updated: 2026-12-27
sources: [foundations-md]
tags: [ai, recipe, v2]
---

# Recipe creator: the model proposes intent, the engine computes the recipe

The v2 recipe creator takes a prompt plus references (pasted text, own recipes, ingredients on hand) and returns a draft that opens in the normal editor. Full record: `docs/phase-3/adr/0007-recipe-creator.md`.

- The model returns intent: ingredient ids with grist shares and hop roles, process, and targets (OG, IBU, EBC). The server computes amounts with the engine's solvers and every shown number with `calculateRecipe`; one retry when a target is missed ([[calc-engine-owns-the-numbers]], [[ai-pipeline-deferred]]).
- Clones (model flag or clone wording) show a warning that the brewery's recipe is not public and the draft is an estimate; the brand never appears on public pages.
- No URL fetching, images or video in v2.
- Amendment (2026-12-08, #155): hop roles are the editor's uses (`firstWort`, `boil`, `hopStand` with a temperature, `dryHop`; flameout is a hop stand near 100 °C), the intent carries a required `boilTimeMin` (30 to 90), and the dry-hop rate is a brewer-set `assembleRecipe` option, never an intent field. The style guidance table for dry-hop rates is an unsourced rule of thumb, not checked against a reference, and the engine does not prove it.
- Amendment (2026-12-27, #269): the dry-hop rate is no longer a brewer's option. The server uses the named beer's family default, and the recipe editor shows the total in grams with a typical gram range for the style; no g/L figure is shown.
- The model is DeepSeek Flash (`deepseek-flash`), chosen by the user on 2026-12-08 ([[recipe-model-deepseek-flash]]). The route answers `not_configured` until the provider, the ceiling and the key are set. A `FakeModel` drives tests.

Open: the monthly cost ceiling (user).
