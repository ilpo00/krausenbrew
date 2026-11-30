# #11 Ingredient and style data: licensed fermentables, hops, yeasts, BJCP styles, custom ingredients

> Issue #11 · M3 · area:recipe · size:m · Status: **high-level** · **Human-gated:** the data curation can't be done by the factory alone

## Summary
- A small, hand-curated catalogue with per-field provenance, plus private custom ingredients. That is the seeding strategy in `ingredient-data-sources.md` §6.
- **No supplier publishes open data** (§1 of that doc), so the factory can build the tables, search and custom ingredients, but **cannot produce the dataset**. Licence decisions and permission emails belong to the user.
- BJCP style ranges come from `docs/phase-2/standards.md`, used within BJCP's terms (apps that use them must be free; D8).

## Purpose
The recipe editor (#12) needs searchable ingredients with the values the calc engine uses (extract %, colour, alpha acid, attenuation), and a way to add anything missing without waiting for the catalogue.

## Behaviour
- **Search** fermentables, hops, yeasts and styles by name, with prefix and fuzzy matching. It is local, so it doesn't wait on the network (fits #13's "no network wait").
- **Catalogue items are read-only.** A recipe line copies the values it needs (lot values: a hop's alpha acid, a malt's colour from the bag) and the brewer can edit them on the line.
- **Custom ingredients:** the brewer creates one with the same fields. It is private to its creator (RLS) and searchable alongside the catalogue.
- **Provenance** on every catalogue item: `source_name`, `source_url`, `retrieved_at`, `basis`, `licence_status`.

## Data touched
Tables `fermentables`, `hops`, `yeasts`, `styles` (catalogue, seeded by migration or a seed file) and `custom_ingredients` (or an `owner_id` nullable on each, per the data-model ADR). Seed data files under a path the ADR names, each listed in `ingredient-data-sources.md`.

## Dependencies
- #9 (owner, RLS).
- **Human, before Ready:** the pilot catalogue (the user's own recipe ingredients + staples, §6.2), and the licence status of every source in it. Permission emails (§7 Q2) are the user's.
- `standards.md` for BJCP ranges.

## Acceptance criteria
1. Every bundled dataset has a licence/terms entry in `docs/phase-2/ingredient-data-sources.md`. Verify: a test that lists data files and fails when one has no matching row with status `verified`. *(sharpened: mechanical check)*
2. No data originates from Grainfather's ingredient database. Verify: every row has a non-empty `source_url`, and none matches `grainfather.com`. *(sharpened)* This is necessary but not sufficient: a human signs off provenance at escalation.
3. A custom ingredient is private to its creator and usable in recipes. Verify: an e2e test creates one as user A, uses it in a recipe, and a second user can't find it (also covered by #9's RLS suite).
4. Each catalogue item carries the fields #7 needs for its type, and the engine accepts it. Verify: a unit test runs every seed item through the engine's input validator. *(added)*

## Left to M2
The search UI: inline in the editor or a picker, result layout, how custom ingredients are distinguished, and the add-custom flow.

## Open questions
1. Catalogue size for the pilot (`ingredient-data-sources.md` §7 Q3): the user's own recipes plus about 100 staples?
2. Should the user's own Grainfather recipe ingredients seed the catalogue? They're the user's own data (fixtures README: uploaded recipes are public domain under Grainfather's terms §12), but the *values* in them may originate from Grainfather's database. Recommendation: seed them as the user's **private custom ingredients**, not as the public catalogue.
3. Risk rating: this touches licence compliance (CLAUDE.md invariant 3). Recommend intake rates it `high`, so it always escalates.
