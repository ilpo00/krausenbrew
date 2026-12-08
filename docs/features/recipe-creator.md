# Recipe creator

Recipe creator, model-free core (#140, ADR 0007 §1 and §4, amended by #155): `lib/recipe-gen/` turns a model's draft **intent** into a `RecipeBody` with the engine. There is no model, SDK, route, table or UI yet.

**Intent** (`intent.ts`, `RecipeIntent`). Every key is required: `name` (trimmed, 1 to 100), `description` (≤ 500), `rationale` (≤ 2000), `style` (`{ kind: "own", id }` or `{ kind: "text", text }`), `targets` `{ og (above 1.000, ≤ 1.150), ibu (0 to 150), ebc (null or above 0, ≤ 300), batchSizeL (above 0, ≤ 100) }`, `boilTimeMin` (whole minutes, 30 to 90), `fermentables` (1 to 20 `{ id, sharePercent, use }`, shares summing to 100 ± 1), `hops` (0 to 20 `{ id, role, timeMin, bitternessPercent }`, plus `temperatureC` on a `hopStand` line), `yeast` (an id), `mashSteps`, `fermentationSteps` and `misc` (body lines without `id`, checked by the body's own `validMashStep`, `validFermentationStep` and `validMiscLine`), and `clone_of` (null or 1 to 100). Hop roles are the editor's hop uses except `mash`:

- `boil`: whole minutes from 1 to the intent's `boilTimeMin`. A 0-min `boil` line is rejected with a message to use `hopStand` for a flameout addition; a time above the boil is rejected with the boil time named.
- `hopStand`: whole minutes 1 to 120 and a required `temperatureC` from 60 to 100 °C. A flameout addition left in hot wort is a hop stand at about boil temperature until chilled, and the creator writes flameout that way: a `hopStand` near 100 °C.
- `firstWort`: time 0 (the engine counts it for the whole boil).
- `dryHop`: time 0 and bitterness share 0.

Every non-dry line has a bitterness share above 0, and those shares sum to 100 ± 1. `temperatureC` is a key only on a `hopStand` line; anywhere else it is an unknown key. The old roles `bittering`, `flavour`, `aroma` and `whirlpool` are rejected at `hops[i].role` with the role to use (`boil`; `boil`; `boil`, or `hopStand` for a flameout; `hopStand`); none is mapped. The intent carries no amounts and no dry-hop rate: a `dryHopGPerL` key is an unknown key.

**Validator.** `validateIntent(input: unknown)` returns `{ ok: true, intent }` or `{ ok: false, problems }`, each problem `{ path, message }` with paths like `fermentables[1].massKg`, and never throws. Unknown keys are problems at every level; `massKg`, `massG`, `kg`, `g`, `grams`, `ml`, `amountKg` and `amountG` get "Amounts are computed by the engine". Misc `amount` is allowed, as in the body.

**Resolution** (`resolve.ts`). `resolveIngredient(type, id, own)` looks in the owner's ingredients of that kind, then the catalogue of that type. `closeMatches(type, id)` gives up to 3 catalogue ids of that type ranked by Levenshtein distance (unknown id in lower case with hyphens as spaces, against each item's id with hyphens as spaces and its lower-case name, the smaller counting), ties by id.

**Assembly** (`assemble.ts`). `assembleRecipe(intent, equipment, { dryHopGPerL }, own = empty)` returns `{ body, numbers, findings }`. `dryHopGPerL` is the brewer's dry-hop rate and is required; a value that is not a finite number from 0.5 to 20 g/L throws a `RangeError` (it comes from the caller, not the model, so it is never clamped).

1. `newRecipeBody(name)` with the target batch size, the intent's `boilTimeMin` and `equipmentProfileId: null`; an `own` style present in `own.styles` sets `styleId`.
2. Resolved fermentables become `f-<n>` lines with the intent's `use`, starting at 0.2 kg per litre split by share (the OG solver rescales it).
3. Resolved hops become `h-<n>` lines with the same use: `boil` with its time, `hopStand` with its time and the intent's `temperatureC`, `firstWort` at 0 min, and `dryHop` at 0 min with `dryHopGPerL × batchSizeL` grams split equally between the dry-hop lines.
4. A resolved yeast is `y-1`; steps and misc get `mash-step-<n>`, `ferm-<n>`, `misc-<n>`.
5. Solvers on `toEngineInputs`, masses written back by index at full precision: `scaleFermentablesForOg`, then `scaleFermentablesForColour` when `ebc` is set, then each non-dry hop starts at `bitternessPercent / ibuPerGram` (its `hopIbu` at 1 g from `calculateRecipe`) and `scaleHopsForIbu` runs when there is a hop line. A null solver leaves the masses as they were. No solver runs when no fermentable resolved.
6. `numbers` is `computeNumbers(body, equipment)`.

**Findings.** `unresolved` (`line`, `id`, `matches`; the line is left out), `unresolved-style`, `solver-null` (`og`, `colour`, `ibu`), `not-computed` (no numbers, target checks skipped), `target-miss` (`target`, `aimed`, `computed`) beyond OG 0.003, IBU 3 or EBC 4, and `dms` (`pilsPercent`, `boilTimeMin`) when the boil is under 60 min and resolved fermentables whose name contains "pils" (case-insensitive) make up more than 50 % of the intent's grist shares (unresolved lines count toward the total only). `dms` is a note: the body and numbers are produced as usual. Nothing is thrown or silently corrected, and the body always passes `validateRecipeBody`.

**Dry-hop guidance** (`dry-hop.ts`). `DRY_HOP_GUIDANCE` lists four style families with a range and a default in g/L: `light-lager` 0.5 to 2 (1), `pale-ipa` 2 to 8 (4), `dark-stout` 0.5 to 2 (1) and `hazy-ipa` 8 to 20 (12). `defaultDryHopGPerL(familyId)` returns the default or null. The table is labelled `DRY_HOP_GUIDANCE_LABEL` ("General guidance, not an engine result"). It was written by the factory as an unsourced rule of thumb, not checked against a reference and not a sourced dataset; the engine neither reads nor proves it. The user is to confirm or replace the values (`docs/review-later.md`). A creator page will offer the default and let the brewer change it.

**Model.** `RecipeModel` is `{ generate({ prompt }): Promise<unknown> }`. `FakeModel` maps prompts to fixture intents (`fixtures.ts`), returns a deep copy and rejects an unknown prompt.

Tests: `lib/recipe-gen/intent.test.ts` (every fixture, boil time bounds, the boil-time cap, the hop-role rules and the old-role messages), `resolve.test.ts`, `assemble.test.ts` (the stout lands at OG 1.045, IBU 38, EBC 70 on the Brew Monk 30 L preset; every fixture gives a valid body; the pale ale's uses and temperatures; the light lager's 30-min boil, first-wort and flameout hop stand; the dry-hop rate and its `RangeError`; the `dms` note), `dry-hop.test.ts` (the guidance table) and `model.test.ts`.
