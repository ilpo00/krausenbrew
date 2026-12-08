# Recipe creator

Recipe creator, model-free core (#140, ADR 0007 §1 and §4): `lib/recipe-gen/` turns a model's draft **intent** into a `RecipeBody` with the engine. There is no model, SDK, route or UI yet.

**Intent** (`intent.ts`, `RecipeIntent`). Every key is required: `name` (trimmed, 1 to 100), `description` (≤ 500), `rationale` (≤ 2000), `style` (`{ kind: "own", id }` or `{ kind: "text", text }`), `targets` `{ og (above 1.000, ≤ 1.150), ibu (0 to 150), ebc (null or above 0, ≤ 300), batchSizeL (above 0, ≤ 100) }`, `fermentables` (1 to 20 `{ id, sharePercent, use }`, shares summing to 100 ± 1), `hops` (0 to 20 `{ id, role, timeMin, bitternessPercent }`), `yeast` (an id), `mashSteps`, `fermentationSteps` and `misc` (body lines without `id`, checked by the body's own `validMashStep`, `validFermentationStep` and `validMiscLine`), and `clone_of` (null or 1 to 100). Hop roles: `bittering`, `flavour` and `aroma` (whole minutes 1 to 60), `whirlpool` (1 to 120), each with a bitterness share above 0 and the non-dry shares summing to 100 ± 1; `dryHop` has time 0 and share 0. Flameout aroma is a `whirlpool` line. The intent carries no amounts.

**Validator.** `validateIntent(input: unknown)` returns `{ ok: true, intent }` or `{ ok: false, problems }`, each problem `{ path, message }` with paths like `fermentables[1].massKg`, and never throws. Unknown keys are problems at every level; `massKg`, `massG`, `kg`, `g`, `grams`, `ml`, `amountKg` and `amountG` get "Amounts are computed by the engine". Misc `amount` is allowed, as in the body.

**Resolution** (`resolve.ts`). `resolveIngredient(type, id, own)` looks in the owner's ingredients of that kind, then the catalogue of that type. `closeMatches(type, id)` gives up to 3 catalogue ids of that type ranked by Levenshtein distance (unknown id in lower case with hyphens as spaces, against each item's id with hyphens as spaces and its lower-case name, the smaller counting), ties by id.

**Assembly** (`assemble.ts`). `assembleRecipe(intent, equipment, own = empty)` returns `{ body, numbers, findings }`:

1. `newRecipeBody(name)` with the target batch size, a 60-min boil and `equipmentProfileId: null`; an `own` style present in `own.styles` sets `styleId`.
2. Resolved fermentables become `f-<n>` lines with the intent's `use`, starting at 0.2 kg per litre split by share (the OG solver rescales it).
3. Resolved hops become `h-<n>` lines: `bittering`, `flavour`, `aroma` → `boil`; `whirlpool` → `hopStand` (temperature null); `dryHop` → `dryHop` at 0 min with a fixed 3 g per litre split equally between the dry-hop lines.
4. A resolved yeast is `y-1`; steps and misc get `mash-step-<n>`, `ferm-<n>`, `misc-<n>`.
5. Solvers on `toEngineInputs`, masses written back by index at full precision: `scaleFermentablesForOg`, then `scaleFermentablesForColour` when `ebc` is set, then each non-dry hop starts at `bitternessPercent / ibuPerGram` (its `hopIbu` at 1 g from `calculateRecipe`) and `scaleHopsForIbu` runs when there is a hop line. A null solver leaves the masses as they were. No solver runs when no fermentable resolved.
6. `numbers` is `computeNumbers(body, equipment)`.

**Findings.** `unresolved` (`line`, `id`, `matches`; the line is left out), `unresolved-style`, `solver-null` (`og`, `colour`, `ibu`), `not-computed` (no numbers, target checks skipped), and `target-miss` (`target`, `aimed`, `computed`) beyond OG 0.003, IBU 3 or EBC 4. Nothing is thrown or silently corrected, and the body always passes `validateRecipeBody`.

**Model.** `RecipeModel` is `{ generate({ prompt }): Promise<unknown> }`. `FakeModel` maps prompts to fixture intents (`fixtures.ts`), returns a deep copy and rejects an unknown prompt.

**Data** (#142, ADR 0007 §6, `supabase/migrations/20261211120000_recipe_generation.sql`). `public.recipe_generation` holds one row per generation: `prompt` (1 to 4,000 characters), `reference_inputs` (JSON object or array, default `[]`, at most 16,384 bytes), `model` and `provider` (null or at most 100 characters), `input_tokens`, `output_tokens` and `cost_usd` (default 0, never negative), `intent` (null or an object) and `validation` (null, an object or an array), each at most 65,536 bytes, `retry_count` (0 or 1) and `recipe_id` (null or the owner's own recipe, by the composite key `(recipe_id, owner_id)`). Owners can select and insert their own rows only; nobody can update or delete one, and rows go only when the account is deleted. `client_event` also accepts `generation_requested`, `generation_saved` and `generation_discarded`; no client emits them yet.

Rows are inserted with the user's own session, so a user can write any token and cost values through the Data API. The per-user daily limit may count the user's own rows: a user can only hurt themselves, and rows cannot be deleted, so the count only grows. Nothing in this table may be summed across users to enforce the global monthly cost ceiling, because one user could block everyone; that ceiling must come from the provider's own budget or limit, or from a server-only store. Applying the migration to the hosted database needs the user's OK. pgTAP: `supabase/tests/database/12-recipe-generation.test.sql`.

Tests: `lib/recipe-gen/intent.test.ts`, `resolve.test.ts`, `assemble.test.ts` (the stout lands at OG 1.045, IBU 38, EBC 70 on the Brew Monk 30 L preset; every fixture gives a valid body) and `model.test.ts`.
