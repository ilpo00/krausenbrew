# #15 Water chemistry in the recipe: source profile, target profile, salts

> Issue #15 · M3 · area:recipe · size:m · Status: **high-level**

## Summary
- In the recipe, the brewer picks a saved source water profile and a saved target profile, enters salt grams for mash and sparge, and sees the resulting ions, RA and SO₄:Cl against the target.
- Every number comes from #8. Mash and sparge volumes come from #7 via the equipment profile.
- No acids, dilution or mash pH in v1.

## Purpose
Capability #6, a supporting job in the value proposition ("build the water salt additions toward a target profile").

## Behaviour
- **Water profiles:** create, edit and reuse named source and target profiles (ions in ppm). They are private (RLS).
- **In a recipe:** select a source and a target; enter grams per salt for mash and for sparge; see the result vs target per ion, plus RA and SO₄:Cl.
- Results update live, offline (as #13).
- If the recipe's volumes change, the ppm result changes and the grams stay.

## Data touched
New table `water_profiles` (owner, name, kind source/target, six ions). Recipe fields for selected profiles and salt additions (`recipe_salt_additions`: salt, target mash/sparge, grams), per the data-model ADR.

## Dependencies
#8 (ion engine), #12 (recipe), #10 (volumes). M2: the salt-solver decision.

## Acceptance criteria
1. Source and target profiles can be saved and reused. Verify: an e2e test creates both, uses them in two recipes, and edits one with the change visible in both.
2. Resulting ions, residual alkalinity and SO₄:Cl come from the calc engine. Verify: the #13 lint rule, plus an e2e test where a fixture recipe with a stored water snapshot shows the engine's values (0.01 ppm, displayed at 0 dp).
3. No acid, dilution or mash-pH input exists in v1. Verify: the e2e test asserts no inputs with those accessible names, and #8's types have no such fields.
4. The salt list is exactly gypsum, calcium chloride, Epsom, canning salt, baking soda and slaked lime. Verify: e2e. *(added: matches v1 scope §2)*

## Left to M2
- The layout of profiles vs result, and how "against the target" is visualised.
- Where water profiles are managed (their own page or inside the recipe).
- **Recommended-salt solver:** not in v1 (decided 2026-12-03, `docs/m1/interview.md`). Show each ion's difference to the target so grams can be tuned by hand.

## Open questions
1. Should water profiles be per brewer only, or also bundled (well-known city profiles)? Bundled profiles need a licensed source. Recommendation: per brewer only in v1.
2. Show the "unverified" marker for RA when baking soda or slaked lime is used (see #8 Q1)?
