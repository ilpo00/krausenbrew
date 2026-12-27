# ADR 0007: Recipe creator (prompts and references), model not yet chosen

- Status: accepted except the model and provider, which are open (user, 2026-12-07)
- Supersedes: nothing. Builds on ADR 0006 (AI pipeline deferred, five commitments)
- Decided by: the coordinator from the user's brief; the model choice is the user's

## Context

The user wants a recipe creator: a brewer writes a prompt ("a Guinness clone", "a pale ale for the hops I have left") and may add references, and Krausenbrew proposes a recipe that opens in the normal editor. Cloning a commercial beer must carry a warning, because the brewery's recipe is not public. The model that runs it is not chosen yet; everything that does not depend on that choice is built now.

ADR 0006 holds: an LLM proposes ingredients and process, never a number the app shows; the output target is the v1 recipe document; the engine is the validator; calls run server-side under a cost ceiling; ingredient data rules apply.

## Decision

### 1. The model proposes intent, the engine computes the recipe

The model returns a **draft intent**, not a recipe:

- name, short description, rationale (prose shown to the user);
- the style it aims at, by the user's own style id or free text;
- **targets**: OG, IBU, colour (EBC) and batch size, as aims;
- fermentables as catalogue or custom-ingredient ids with a share of the grist (percent), and a use;
- hops as ids with a role (bittering, flavour, aroma, whirlpool, dry hop), time and a share of the bitterness;
- yeast as an id, mash steps, fermentation steps, misc lines (informational, as today);
- `clone_of`: the commercial beer the draft imitates, or null.

The server turns intent into a recipe body with the engine: grist shares and the OG target go through `scaleFermentablesForOg`, hop roles and the IBU target through `scaleHopsForIbu` (both from H3, `packages/brew-calc`), then `calculateRecipe` computes every number shown. Targets are inputs, labelled "aimed at"; the numbers shown as results always come from the engine. Amounts in kg or g are never taken from the model.

If the computed recipe misses a target by more than the tolerance (OG 0.003, IBU 3, EBC 4), or an id does not resolve, the server asks the model once more with the engine's findings. After one retry the draft is shown with the misses listed; it is never silently corrected.

### 2. References

v2 accepts three kinds of reference, all stored with the request:

1. **Pasted text** (up to 4,000 characters): a brewery description, tasting notes, the brewer's own notes.
2. **The brewer's own recipes** (by id, read through RLS).
3. **Ingredients on hand**: catalogue or custom ingredient ids, with an optional amount the solver treats as an upper bound.

Not in v2: fetching URLs (server-side request forgery risk and copyright of fetched pages), images and video. A pasted URL is treated as plain text and not fetched.

### 3. Cloning warning

A draft is a clone when the model sets `clone_of`, or when a deterministic check finds clone wording ("clone", "copycat", "like <brand>", "taste like") in the prompt. Then:

- before generating, the form shows: "Clone recipes are estimates. Breweries don't publish their recipes, so this is our interpretation from public descriptions and brewing knowledge. Brand names belong to their owners; use the recipe for your own homebrewing.";
- the draft carries the same note and a "Clone of" line, and the saved recipe keeps `clone_of` in its body so the note follows it to the editor and any batch;
- a clone draft can never be published (when publishing exists) without the brewer removing the brand name;
- the brand name is never used in public pages, the home page or starters.

### 4. Provider boundary and the "not chosen" state

- One interface, `RecipeModel.generate(request) -> intent JSON`, behind a server route `POST /api/recipes/generate`. No model SDK is imported anywhere else, and no key reaches the browser (`scripts/check-client-bundle.mjs` covers it).
- Until the user chooses a model, the provider is unset: the route answers `not_configured`, and the UI shows the creator form disabled with "The recipe creator is not switched on yet." A `FakeModel` that returns fixture intents is used in tests and in the e2e suite.
- The model id, provider, token counts and cost of every call are stored. A per-user daily limit (default 20 requests) and a monthly cost ceiling (environment variable, required before the provider is switched on) stop runaway spend.

### 5. Evaluation harness, so the model can be chosen on evidence

A fixed prompt set (at least 12: classic styles, two clones including a stout clone, leftover-hops, a low-alcohol beer, an impossible request) is scored without an LLM judge:

- intent validates against the schema; every id resolves;
- the engine lands within tolerance of each target, before and after the one retry;
- clone prompts set `clone_of`; the impossible request is refused cleanly;
- tokens, cost and latency per request.

`npm run eval:recipes -- --model <id>` writes a report under `docs/v2/recipe-creator/eval/`. CI runs it against `FakeModel` only. The user picks the model from the reports.

### 6. Data

- Table `recipe_generation` (owner RLS, insert-only from the server route): prompt, references, model, provider, tokens, cost, intent, validation result, retry count, resulting recipe id.
- `client_event` kinds `generation_requested`, `generation_saved`, `generation_discarded`, so we can see whether drafts are kept.

## Consequences

- The creator depends on H3 (result solvers) and the catalogue; generated recipes can only use ingredients we have. A model naming an unknown ingredient gets one retry with the list of close catalogue matches.
- Clone quality is bounded by public knowledge and our catalogue; the warning says so.
- Switching models is a configuration change plus an evaluation report, not a code change.

## Open

- Model and provider: **decided 2026-12-08.** The user chose DeepSeek Flash (`deepseek-flash`) through DeepSeek's own API, from the benchmark findings (`research/recipe-benchmark-r2/findings.md` on branch `claude/recipe-benchmark-r2-1e389b`, commit 9383bdc). Adapter: `lib/recipe-gen/deepseek.ts` (#167).
- The monthly cost ceiling value (D8, the user).

## Amendment (2026-12-08, #155)

§1 above is the original decision. #155 changes the intent and the assembler as follows.

- **Hop roles match the editor's uses.** The intent's hop roles are `firstWort`, `boil`, `hopStand` and `dryHop`. A `boil` line runs 1 min up to the boil time; a `hopStand` line carries its own `temperatureC` (60 to 100 °C). A flameout addition left in hot wort is a hop stand at about boil temperature until chilled, so the creator writes it as a `hopStand` near 100 °C. The old roles `bittering`, `flavour`, `aroma` and `whirlpool` are rejected with the role to use instead; none is mapped silently.
- **Boil time is part of the intent.** `boilTimeMin` (whole minutes, 30 to 90) is required; the body uses it and boil hops are capped at it. A mostly pilsner grist boiled under 60 min gets a `dms` note.
- **The dry-hop rate is the brewer's option, not part of the intent.** `assembleRecipe(intent, equipment, { dryHopGPerL }, own)` takes the rate (0.5 to 20 g/L) from the caller; the fixed 3 g/L is gone. The model never gives it (invariant 1).
- **Dry-hop guidance is unproven.** `lib/recipe-gen/dry-hop.ts` holds a table of ranges and defaults per style family, labelled "General guidance, not an engine result". The values are an unsourced rule of thumb, not checked against a reference; the engine does not read or prove them, and the user is to confirm or replace them (`docs/review-later.md`).

## Amendment (2026-12-27, #269)

The dry-hop rate is no longer the brewer's option. The creator has no dry-hop style or rate field; the handler passes the default of the named beer's family to `assembleRecipe`, whose `dryHopGPerL` option stays. A `dryHopGPerL` key in a request is accepted and ignored. The recipe editor shows the dry-hop total in grams with a typical gram range for the style (`docs/features/recipes.md`). The guidance values are unchanged and still unproven.
