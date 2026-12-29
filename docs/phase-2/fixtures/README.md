# Grainfather user-recipe fixtures (GF-USER)

`gf-user-recipes.json` holds all 43 of the user's Grainfather recipes, harvested **read-only** on 2026-11-17 from community.grainfather.com recipe pages (`data-page` → `props.recipe`).

**Contents:**
- `preferences`: the account's calculation settings (Tinseth, FG mash-temperature adjustment on, slope −0.0225, centre 67.5 °C).
- `enums`: Grainfather's ID tables for hop usage, hop form, fermentable usage, cooling method, recipe type and unit type.
- `recipes[]`: the full recipe as Grainfather stores it. That covers fermentables, hops, yeasts, mash and fermentation steps, the equipment profile and water-calculator state. It also includes Grainfather's **stored computed values at full float precision**: `og`, `fg`, `srm`, `ibu`, `abv`, `calories`, `bggu`, and per-hop `ibu`.
- Stripped: user IDs, email, API token, images, likes, view and ranking counters, and the store SKU fields.

No Grainfather code is in this folder. These are the user's own recipes, and Grainfather's terms (§12) make uploaded recipes public domain.

## Verification result (2026-11-17)
| Comparison | Exact (≤ 1e-9) |
|---|---|
| Our re-implementation vs Grainfather's **current web-app results** (the same recipes recomputed by Grainfather's web app on 2026-11-17) | **43 / 43**: OG, FG, SRM, IBU, ABV, BU:GU, calories, per-hop IBU. The difference is 0.0 on the six recipes listed below. |
| Our re-implementation vs Grainfather's **stored** values | 37 / 43 |
| Grainfather's current web-app results vs its own stored values | 37 / 43: the **same six** disagree |

The six stored-value mismatches are **Grainfather's own inconsistencies**, not ours:

| Recipe | Field | Cause |
|---|---|---|
| 425636, 473040, 473044, 505881 | IBU | Hop stand with **no temperature**. The stored value uses a flat 0.5 factor (one recipe used about 1.0). The live engine defaults to 90 °C (factor 0.4907). All four were last saved 2023-02-14, under an older engine. |
| 602430, 970328 | FG, ABV, calories | Multi-step mash. The stored FG used the **last** mash step in 59–72.5 °C; the live web engine uses the **lowest**. 970328 was saved 2026-08-06, so a different Grainfather client (probably the mobile app) still computes FG differently. |

Note: for 602430 (96% attenuation, step mash), the live engine computes FG **0.9953**, below 1.000. Grainfather doesn't clamp it.

## How to use these
- **Exact parity tests:** expected value = **Grainfather's live web engine** output. For 37 recipes that equals the stored value. For the six above, the expected values are in `live-engine-overrides.json`.
- The tolerance is 1e-9 absolute, and calories must be equal.
- Each of the six becomes a decision record: "Krausenbrew follows the live web engine; the stored value is legacy or another client's."

## Probe recipes (KB-PROBE, 2026-11-17)
`gf-probe-recipes.json` holds 5 recipes created in the user's account through BeerXML import and then read back read-only. They are named "KB-PROBE-…" and are safe to delete in Grainfather.

| Probe | Grainfather id | Covers |
|---|---|---|
| 01 | 1326553 | All four fermentable usages: mash, extract, steep, late addition. Also lactose (as extract), maltodextrin and sugar (late), and 0 °L sugars, which Grainfather displays as −1.5 EBC. |
| 02 | 1326554 | First-wort and mash hops; leaf, pellet and plug; a hop stand at 70 °C and one with no temperature; dry hop. |
| 03 | 1326555 | Two yeasts (averaged attenuation). Step mash 52/63/69/72.5/76: lowest in-range step 63, last 69. |
| 04 | 1326556 | No mash step in the 59–72.5 °C window (58 / 72.5 / 78). |
| 05 | 1326558 | No yeast, 90-minute boil, OG about 1.099, a dark malt. |

**Result: 5 / 5 exact against stored values (≤ 5e-13) on every field.**

- Probe 03 was saved through the web editor today. Its stored FG follows the **lowest** in-range mash step, which confirms the rule from stored values alone.
- Probe 02 confirms that a hop stand with no temperature now uses the 90 °C default.

## Water calculator (stored `rangeMeter`)
Nine user recipes carry a saved water-calculator result. That is the ion ppm, residual alkalinity, SO₄:Cl and balance for mash and sparge.

- **8 / 9 match to the stored 0.01** on every value, for both mash and sparge. The salt-ion arithmetic and Kolbach residual alkalinity are recomputed from the source profile, the salt grams and the computed mash and sparge volumes.
- **Water volumes are rounded to 2 decimals before the ion calculation.** That is the only subtlety.
- **1285904 is a stale snapshot.** Its volumes and acid entry don't match the current recipe (acid amounts are present with acid type "unassigned"). Re-saving the water calculator in Grainfather would refresh it.
- **Not yet covered:** acid additions (lactic, phosphoric, sulfuric, hydrochloric), RO dilution, slaked lime and canning salt. These need a probe made with the water calculator.
- The salt constants (molar-mass fractions, plus the two Grainfather-calibrated values) are tabulated with sources in `formula-catalogue.md` §6.2.

## IBU methods (account setting switched temporarily, 2026-11-17)
`gf-probe-ibu-methods.json` holds probes 01, 02 and 05, re-saved under each account bitterness method. With the user's approval, the setting was switched Tinseth → Rager → Garetz → Daniel → mIBU, then **restored to Tinseth**. The restore was confirmed from the server, and the probes were re-saved so their stored values are Tinseth again. Grainfather's other mIBU options were unchanged: alpha-acid solubility correction on, hold hop-stand temperature off, advanced pellet handling off. The equipment was Brew Monk 30L: 45 cm kettle, immersion chiller (0.13), 3.6 L/h boil-off.

| Method | Probe 01 (boil only) | Probe 02 (all hop usages, two hop stands) | Probe 05 (boil only, heavy hopping) |
|---|---|---|---|
| Rager | exact | exact | exact |
| Garetz | exact | exact | exact |
| Daniel | exact | exact | exact |
| mIBU | exact (5e-14) | exact (7e-14), after a port fix; see below | exact (6e-14) |

"Exact" means ≤ 5e-13 on the total and on every hop.

**mIBU with hop stands: resolved 2026-11-21.** Five isolating probes were created and saved with the account temporarily on mIBU, then restored to Tinseth (confirmed server-side; probe 02 re-saved under Tinseth). The results are in `gf-probe-mibu.json`.

| Probe | Grainfather id | Covers |
|---|---|---|
| M1 | 1327408 | 60-min boil hop plus a 20-min stand at 80 °C |
| M2 | 1327409 | 20-min stand at 80 °C only |
| M3 | 1327411 | 20-min stand with no temperature, only |
| M4 | 1327412 | 60-min plus 0-min boil hops, no stand |
| M5 | 1327413 | Two stands, 20 and 10 min, at 80 °C |

- Only stands **with a set temperature** were off. One parameter, the post-boil natural-cooling constant, fitted every probe to about 1e-14.
- The cause was a **transcription error in our scratch port**: the area/volume coefficient in Hosom's cooling equation was 1000 times too small. Hosom's published coefficient is 0.0002925.
- With an immersion chiller, that constant only matters while a hop stand is held at a set temperature. That is why every other probe already matched.
- After the fix: **all 8 mIBU saves match exactly** (M1–M5, 01, 02, 05; total and every hop ≤ 5e-13).
- Lesson for the TypeScript engine: test this coefficient directly against the published equation, not only through end-to-end fixtures.

## mIBU chiller types (2026-11-21)
`gf-probe-chillers.json` holds three probes saved on a separate equipment profile, **"KB-PROBE equipment"** (Grainfather id 149443). It is a copy of Brew Monk 30L with a **40 cm** kettle; the user's own Brew Monk 30L profile was not changed. Each probe was saved with the account temporarily on mIBU, once per chiller type, then the account was restored to Tinseth (confirmed server-side).

| Probe | Grainfather id | Covers |
|---|---|---|
| C1 | 1327418 | 60-min boil hop plus a 20-min stand at 80 °C |
| C2 | 1327419 | 60-min plus 0-min boil hops |
| C3 | 1327420 | 20-min stand with no temperature |

| Chiller | Setting | Result |
|---|---|---|
| None | cooling id 0 | 3 / 3 exact |
| Counterflow | id 20, flow 5 L/min (not the default 2) | 3 / 3 exact |
| Ice bath | id 30, decay factor 0.08 (not the default) | 3 / 3 exact |
| Immersion | id 10, 0.13 (earlier rounds, 45 cm kettle) | 8 / 8 exact |

"Exact" means ≤ 4.3e-13 on the total and on every hop. Two small observations:
- The equipment form pre-fills the ice-bath decay factor as **0.061**, while the calculation falls back to 0.0618 only when the field is empty.
- The probe profile was left set to ice bath. It is safe to delete in Grainfather, along with all KB-PROBE recipes.

## mIBU options (2026-11-21)
`gf-probe-mibu-options.json` holds five probes, saved under mIBU with one account option changed per round. They are 1327408 (M1), 1327409 (M2), 1326558 (05) and 1326554 (02) on Brew Monk 30L with immersion, and 1327418 (C1) on KB-PROBE equipment with an ice bath. The settings read from the server before each round are recorded in the file. Afterwards every setting was restored to the user's original (Tinseth, solubility on, hold off, advanced pellet off, verified) and probes 02 and 05 were re-saved under Tinseth.

| Round | Change | Result |
|---|---|---|
| sol_off | Alpha-acid solubility correction **off** | 5 / 5 exact |
| hold_on | Maintain constant hop-stand temperature **on** | 5 / 5 exact |
| adv_on | Advanced pellet handling **on** | 5 / 5 exact |

"Exact" means ≤ 4.5e-13 on the total and every hop. **Correction to an earlier note:** the solubility limit is not reached in probe 05, because switching it off leaves 05 unchanged. It is reached in probe 02 (67.38 → 69.30 IBU when off), and that case also matches.

## Water, baking soda without acid (2026-12-29)
`unsaved_readings` in `gf-probe-water.json` holds two readings from the range meter of an unsaved recipe (issue #24): 3 g / 1 g and 30 g / 20 g of baking soda in mash and sparge, with gypsum and calcium chloride, no acid and no dilution. Nothing was saved, so the values have the display's 1 decimal. All 32 values match; sodium needed the fraction 0.2737. Baking soda is no longer marked unverified. Slaked lime still is.

## Water acids and dilution (2026-11-21)
`gf-probe-water.json` holds KB-PROBE-M4 (1327412), given style 1A and the user's "Hanavesi" source water. It contains the water-calculator snapshot stored after each round: Calculate → Add Water Additions → Confirm → Save. Mash and sparge water are 19.15 L and 9.34 L.

| Round | Covers | Result |
|---|---|---|
| lactic88_03_02 | Lactic 88 %, 25 % RO dilution, recommended salts (gypsum, CaCl₂, canning salt) | mash + sparge exact (0.01) |
| phosphoric10 | Phosphoric 10 %, 1 / 0.5 mL | exact |
| sulfuric10 | Sulfuric 10 %; adds sulfate | exact |
| hydrochloric10 | Hydrochloric 10 %; adds chloride | exact |
| lactic88_2_1 | Manually entered salts incl. slaked lime and baking soda; lactic 2 / 1 mL | **unexplained**: all ions match except alkalinity and RA, stored as 0 (ours 66.5 / 15.7 ppm). That snapshot's acid entry has no normality field. |

How the stored results are formed:
- Dilution scales the **undiluted** source profile by (1 − dilution %).
- Acid alkalinity removed = 50 × mL × normality / water L. Sulfuric adds `anionPer_mEq × mL × N / L` to sulfate; hydrochloric adds the same to chloride.
- Alkalinity **can go negative**; it is not clamped.

**Grainfather inconsistency (needs a decision record).** Phosphoric, sulfuric and hydrochloric were all stored with **lactic acid's constants**: normality 11.78 and anion 89 mg/mEq. When only the acid type and strength are changed in the UI, Grainfather keeps the previous acid's constants and computes with them. So a 10 % sulfuric addition adds sulfate as if each mEq weighed 89 mg (lactate); sulfate is 48. Krausenbrew has to decide between two options:
1. Use chemically correct constants per acid. This is correct, but differs from Grainfather for these cases.
2. Reproduce Grainfather.

**Decided 2026-11-21: option 1, correct constants** (see `wiki/decisions/water-acid-constants.md`). The `sulfuric10`, `hydrochloric10` and `phosphoric10` rounds are kept as evidence, not as parity targets. The correct constants are in `docs/phase-2/formula-catalogue.md` §6.1.

## Still not covered
- The alkalinity contribution of baking soda and slaked lime. It only occurs in the unexplained snapshot; their Ca and Na contributions do match.
- Grainfather's recommended-salt and recommended-acid solver (how it picks gram amounts). That is a recommendation, not a displayed calculation, so it is out of scope unless Krausenbrew wants the same feature.
