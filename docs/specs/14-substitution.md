# #14 Ingredient substitution with before/after numbers

> Issue #14 · M3 · area:recipe · size:m · Status: **high-level**

## Summary
- Replace a recipe line with another ingredient and preview the change in OG, IBU, colour and style fit before accepting.
- For hops, an option keeps the original line's IBU contribution by adjusting the amount for alpha acid.
- The amount adjustment is a new **calc-engine function**: the UI doesn't compute it.
- Accept and cancel both leave the recipe consistent and autosaved (#12).

## Purpose
Capability #5 and job #1 ("adapted to what my shop actually has"). It's one of the main reasons to leave Grainfather.

## Behaviour
1. The brewer chooses "substitute" on a line and searches for the replacement (#11).
2. Preview: the engine computes the recipe as it is and with the swap; the UI shows before → after for OG, IBU, colour and style fit.
3. **Hop options:** "keep amount" or "keep IBU". With "keep IBU", the engine solves for the new mass that gives the same per-addition IBU at the same time, temperature and gravity. Tinseth is linear in mass, so `m_new = m_old × AA_old / AA_new` for a boil addition.
4. **Fermentable options (proposed):** "keep amount" or "keep gravity points" (`m_new = m_old × PPG_old / PPG_new`).
5. Accept replaces the line, which is autosaved as one change. Cancel changes nothing.

## Data touched
The recipe lines (#12). The swap is a single edit in the autosave log, so undo is possible if #12 supports undo.

## Dependencies
#7 (engine, plus the new function), #13 (before/after display), #11 (search), #12 (autosave).

## Acceptance criteria
1. Replacing an ingredient shows before/after for OG, IBU, colour and style fit. Verify: an e2e test on a fixture recipe asserts both values for each, matching the engine output.
2. A hop swap can keep the original IBU contribution. Verify: a calc-engine unit test: for a boil, a whirlpool and a first-wort addition, the new line's IBU equals the old line's within 0.01 IBU.
3. Accepting or cancelling a swap leaves the recipe consistent and autosaved. Verify: an e2e test accepts, reloads and asserts; then cancels, reloads and asserts nothing changed.
4. The "keep IBU" amount is computed in the calc engine, not in the UI. Verify: the #13 lint rule, plus the function is exported from the package with a `@formula` tag. *(added)*

## Left to M2
How substitution is invoked (line menu, drag), how before/after is presented, whether swaps can be previewed in bulk, and the wording of the keep-amount vs keep-IBU choice.

## Open questions
1. Should fermentables get "keep gravity points" in v1 (behaviour 4)? The issue only asks for hops. Recommendation: yes, it's the same pattern and cheap.
2. Suggested substitutes (a hop-substitution table): out of v1, since it needs a licensed data source.
