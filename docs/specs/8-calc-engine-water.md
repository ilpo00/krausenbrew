# #8 Calc engine: water salt additions and ion balance

> Issue #8 · M3 · area:calc · size:m · Status: **high-level+** (no design dependency)

## Summary
- Extends the calc engine with an ion mass balance: source profile + salts → mash and sparge ions, residual alkalinity (Kolbach), SO₄:Cl.
- Oracle: 8 of the 9 stored water-calculator snapshots in the user's recipes, exact to 0.01 ppm. 1285904 is excluded as stale.
- No acids, no RO dilution and no mash pH in v1. The API has no input for them.
- Two of the six v1 salts (canning salt, slaked lime) and baking soda's alkalinity effect have **no oracle yet**. That's an open M2 item.

## Purpose
Capability #6 (`v1-scope-and-roadmap.md`). The user builds water toward a target profile with salts, and these numbers have to be as trustworthy as gravity and IBU.

## Behaviour
Input: source water profile (Ca, Mg, Na, Cl, SO₄, HCO₃ or alkalinity), salt additions in grams per target (mash, sparge), and mash and sparge water volumes **from #7**.

1. Round mash and sparge volumes to **2 decimals** before any ion arithmetic (fixtures README: "the only subtlety").
2. For each target: `ion_ppm = source_ppm + Σ(salt_g × ion_fraction_salt × 1000 / volume_L)`.
3. Residual alkalinity, Kolbach, with Ca and Mg as ion ppm and alkalinity and RA as ppm as CaCO₃: `RA = alkalinity − Ca/1.4 − Mg/1.7` (catalogue §6; this is the hardness-unit form `− Ca/3.5 − Mg/7` converted to ion ppm). Alkalinity ↔ HCO₃ conversion ×1.22 (mg/L as CaCO₃), as Brewfather documents (catalogue §6).
4. SO₄:Cl ratio.

Salts: gypsum (CaSO₄·2H₂O), calcium chloride (state the hydrate: dihydrate vs anhydrous is a Grainfather setting, catalogue §6), Epsom (MgSO₄·7H₂O), canning salt (NaCl), baking soda (NaHCO₃), slaked lime (Ca(OH)₂). Ion fractions come from molar masses, with a **published citation** added to `formula-catalogue.md`.

## Data touched
None. Pure functions in the same package as #7.

## Dependencies
- #7: package, types and the mash/sparge volume functions.
- M2 item (roadmap §4): the baking-soda-only probe, and a probe for canning salt and slaked lime.

## Tests and fixtures

| Suite | Fixture | Expected | Tolerance |
|---|---|---|---|
| Water snapshots | The 9 `gf-user-recipes.json` recipes with `water_calculator.rangeMeter` | Mash and sparge ions, RA, SO₄:Cl, balance | 0.01 (stored precision) |
| Excluded | 1285904 | Skipped, with the reason in the test name | — |
| Rounding | Any snapshot | The test fails if volumes aren't rounded to 2 dp | — |
| Salt constants | Molar-mass derivation | Each fraction equals the cited stoichiometry | 1e-6 |

`gf-probe-water.json` is acid/dilution evidence. Its `lactic88_*` rounds are **not** v1 tests. The `sulfuric10`/`hydrochloric10`/`phosphoric10` rounds are evidence only, per [[water-acid-constants]].

## Acceptance criteria
1. 8 of the 9 stored snapshots match to 0.01 on every mash and sparge value; 1285904 is excluded with a reason in the test. Verify: `npm test` prints `water: 8/8 (1 excluded)`.
2. No acid or dilution input exists. Verify: the exported types have no field for acid, dilution or pH; a type-level test (`@ts-expect-error`) fails to compile if one is added. *(sharpened)*
3. Volumes are rounded to 2 decimals before the ion calculation. Verify: a unit test that fails when rounding is removed.
4. Salt stoichiometry constants are listed with a public citation in `formula-catalogue.md`. Verify: the catalogue has a "Salt constants" table with a source URL per salt. *(this is a docs change in the same PR)*
5. Every v1 salt has at least one test. Canning salt and slaked lime are tested against stoichiometry until an oracle probe exists, and are marked so in the test name. Verify: test list. *(added)*

## Left to M2
- The **baking-soda alkalinity** probe and a canning-salt/slaked-lime probe (roadmap §4 M2 work). When they land, they replace criterion 5's stoichiometry-only tests.
- The **recommended-salt solver** decision. If the user wants it, it is a separate issue, not this one.

## Open questions
1. The only snapshot with baking soda and slaked lime (`lactic88_2_1`) stores alkalinity and RA as 0, which is unexplained (README). Should v1 show RA at all when baking soda or slaked lime is present before a probe confirms it? Recommendation: show it, with an "unverified" marker until the probe lands. **Decided 2026-12-03: as recommended.**
2. CaCl₂ hydrate: which form does the user's salt inventory use? This sets the default. **Decided 2026-12-03: dihydrate default, anhydrous selectable.**
