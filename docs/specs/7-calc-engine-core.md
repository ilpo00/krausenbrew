# #7 Calc engine: gravity, ABV, colour, IBU, volumes and strike temperature

> Issue #7 · M3 · area:calc · size:l · Status: **high-level+** (no design dependency)

## Summary
- A pure TypeScript package (`packages/brew-calc`, final name per phase 3 ADR) that turns a recipe + equipment profile into every core number.
- Parity target is Grainfather's **live web engine**: 43/43 user recipes, plus 5 probe recipes. Expected values are the stored values, or `live-engine-overrides.json` for six recipes.
- v1 scope is **Tinseth** IBU only. The issue's criterion "all probe fixtures pass" pulls in Rager, Garetz, Daniel and mIBU; this spec narrows it (see Open questions).
- Strike temperature has **no Grainfather oracle**. It is tested against Palmer's formula instead.

## Purpose
Capability #4 of `docs/m1/v1-scope-and-roadmap.md` and pilot metric **S1** (calculation parity). The single place numbers come from ([[calc-engine-owns-the-numbers]]). Every other v1 issue that shows a number calls this package.

## Behaviour
Input: a recipe (fermentables with usage, hops with usage/form/time/temperature, yeasts, mash steps, boil time, batch size) and an equipment profile (losses, boil-off L/h, efficiency, mash ratio, dead space, absorption, kettle data). Units are metric internally (`formula-catalogue.md` §0). Output: a result object with every number plus per-hop IBU.

| Output | Formula (catalogue §) | Notes |
|---|---|---|
| OG | §1.1–1.2: extract potential × mass × efficiency ÷ volume | Volume basis = **batch size + losses** (catalogue update note). Late/boil sugars bypass mash efficiency |
| Pre-boil gravity | §1.3 sugar mass balance | Feeds Tinseth bigness |
| FG | §1.5: `OG − (OG−1)·A`; `A = A_yeast − 0.0225·(T_mash − 67.5)` | Mash temperature = **lowest** step inside the window (README; probe 03). Multiple yeasts → average attenuation. No yeast → 75 %. Not clamped at 1.000 (602430 → 0.9953) |
| ABV | §1.6 standard `(OG − FG) × 131.25` | |
| Calories, BU:GU | Stored in fixtures, so tested; formula to be added to the catalogue (see Open questions) | |
| IBU | §2.1 Tinseth, per addition, summed | Hop stand: §2.6 temperature factor; **no temperature → 90 °C default** (probe 02, README). Dry hop 0 |
| Colour | §3.1 Morey; `SRM = 1.3546·°L − 0.76` for malt input; EBC = SRM × 1.97 | 0 °L sugars display as −1.5 EBC (probe 01) |
| Pre-boil volume | §4.1 | Boil-off in L/h, no shrinkage (§4.4) |
| Mash / sparge volume | §4.2–4.3 | |
| Strike temperature | §4.5 Palmer metric, constant 0.41 | Krausenbrew-only number (catalogue Q6) |

Every exported function carries a doc comment naming its formula, the catalogue section and the primary source.

## Data touched
None. The package is pure: no I/O, no database, no network, no framework. Fixtures are read only by its tests.

## Dependencies
- **S0, package part only:** a workspace with `npm test` and TypeScript. The app, Supabase and Vercel are not needed. This issue can be built before the rest of S0.
- Phase 3 ADR "calc-engine packaging" (package name, monorepo or not). If it isn't accepted yet, use `packages/brew-calc` and let the ADR rename it.

## Tests and fixtures

| Suite | Fixture | Expected | Tolerance |
|---|---|---|---|
| Golden user recipes | `gf-user-recipes.json` (43) | Stored `og`, `fg`, `srm`, `ibu`, `abv`, `bggu`, `calories`, per-hop `ibu`; for 425636, 473040, 473044, 505881, 602430, 970328 use `live-engine-overrides.json` | 1e-9 absolute, calories equal (fixtures README). Report `43/43` |
| Probes, Tinseth | `gf-probe-recipes.json` (01–05) | Stored values | 5e-13 (README) |
| Volumes, doc oracle | `GF-DOC-VOL-01` (5 kg → 17 L mash), `GF-DOC-VOL-02` (sparge 15 L) in catalogue §4.2–4.3 | As stated | ±0.1 L |
| Volumes, indirect | Mash/sparge volumes of the 8 water snapshots (see #8) | Used as #8 inputs | Rounded to 2 dp |
| IBU doc oracle | `GF-DOC-IBU-01` (catalogue §2.1) | 46.4 | ±0.5 |
| Strike temperature | Palmer worked cases, computed by hand in the test | Formula value | ±0.5 °C (§7) |
| Unit conversions | lb/oz/gal/°L ↔ metric, SG ↔ °P | Round trip | catalogue §0, ±0.05 °P |

The §7 tolerance table is the **display** tolerance used in the pilot (S1). The fixture suite is stricter (1e-9), because the README shows the formulas reproduce Grainfather exactly.

## Acceptance criteria
1. The package has no UI, network or database dependency. Verify: `package.json` has no runtime `dependencies`, and a lint rule (or `grep`) finds no import from the app, `react`, `next` or `@supabase/*`.
2. All 43 user recipes match. Verify: `npm test` prints `golden: 43/43`, with the six overrides applied. *(sharpened: tolerance per fixtures README, 1e-9, which is inside §7)*
3. Probe recipes 01–05 match under Tinseth. Verify: the same run prints `probes: 5/5`. *(sharpened: only the Tinseth probe file; see Open questions for the other `gf-probe-*` files)*
4. Every exported function names its formula, catalogue section and source in a doc comment. Verify: a test or script that lists exports without a `@formula` tag fails.
5. Pre-boil, mash and sparge volumes match `GF-DOC-VOL-01/02` within ±0.1 L. Verify: unit test. *(added)*
6. Strike temperature matches Palmer's metric formula within ±0.5 °C for at least three hand-computed cases, and the doc comment says Grainfather is not the oracle. Verify: unit test. *(added)*
7. `npm test` runs offline without secrets in a fresh clone. Verify: CI job with no secrets configured. *(added; CLAUDE.md agent-ready rule 2)*

## Left to M2
Nothing. Display precision and rounding in the UI belong to #13.

## Open questions
1. **Other IBU methods.** The issue says "probe fixtures (`gf-probe-*.json`, excluding water) pass". That includes `gf-probe-ibu-methods.json` (Rager, Garetz, Daniel, mIBU), `gf-probe-mibu*.json` and `gf-probe-chillers.json`. v1 scope names **Tinseth only**. Recommendation: v1 ships Tinseth; mIBU and the others become a v1.x issue (the probes are ready for it). Needs the user's call, and the issue text changed to match.
2. **Calories and BU:GU** are not in the formula catalogue but are stored in every fixture. Add a catalogue entry with a published source, or drop them from the v1 result.
3. **Efficiency.** The user's recipes store an `efficiency` value; the catalogue's Q1 (brewhouse vs mash) is answered implicitly by 43/43. Record which one the engine applies in the catalogue.
