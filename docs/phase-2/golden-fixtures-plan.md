# Phase 2 · Golden fixtures plan

> **Update 2026-11-17:** each Grainfather recipe page embeds the stored recipe and Grainfather's computed values at full float precision (see [grainfather-engine.md](grainfather-engine.md)). So `GF-USER` fixtures can be harvested read-only from the user's 43 recipes, with tolerances of about 1e-9 instead of display rounding. Probe recipes are needed only for coverage gaps.

> Status: **research draft** · 2026-11-17 · Owner: phase-2 research session
> Goal (foundations §4.2): "parity with the incumbent, proven by tests". Grainfather is the **calibration oracle**: we record what it displays for real recipes and require `packages/brew-calc` to match within a tolerance. Every deviation we keep on purpose becomes a written decision.
> Related: [formula-catalogue.md](formula-catalogue.md) (formulas, tolerances), [standards.md](standards.md) (BeerXML export), [ingredient-data-sources.md](ingredient-data-sources.md).

---

## 1. Three kinds of fixture

| Kind | ID prefix | What it is | Why |
|---|---|---|---|
| **Documentation oracles** | `GF-DOC-` | Worked examples printed in Grainfather's help centre (e.g. Tinseth Chinook example, G30 mash/sparge example). | Free, public, available today. Proves we read the formulas right. |
| **Probe recipes** | `GF-PROBE-` | Tiny recipes the user builds in Grainfather to isolate **one** formula: one malt only, one hop at 60 min only, one whirlpool hop at 80 °C only, etc. | Separates the variables. A real recipe that is 3 IBU off can't tell you whether the gravity term, the volume or the whirlpool model is wrong; a probe can. |
| **User recipes** | `GF-USER-` | The user's own real Grainfather recipes. | End-to-end parity on what the user actually brews. |

Target for phase-2 exit: all `GF-DOC` fixtures written; probe list agreed; at least 5 `GF-USER` and the first 10 `GF-PROBE` captured.

---

## 2. Capture procedure (what the user does)

Per recipe, about 5 minutes:

1. **Settings first, once per equipment profile.** Screenshot the equipment profile in Grainfather: unit (G30 etc.), batch volume, boil time, evaporation rate, mash tun dead space, post-boil losses, grain absorption, water-to-grain ratio, efficiency (and whether it's labelled brewhouse or mash), and the **IBU method** (mIBU / Tinseth / Rager / Garetz / Daniel). For mIBU, also the hop-stand and cooling settings. Save as `equipment-<name>.png`.
2. **Export BeerXML.** Share → BeerXML (vendor-stated feature, see standards.md §4). Save as `<fixture-id>.xml`. If export is not available on the platform you're using, note that in the fixture and capture via screenshots only.
3. **Screenshot the numbers Grainfather displays**: OG, pre-boil gravity, FG, ABV, IBU, colour (EBC), BU/GU, mash water, sparge water, pre-boil volume, and any per-hop IBU breakdown. Full-page screenshots, no cropping, so units and rounding are visible. Save as `<fixture-id>-1.png`, `-2.png`, …
4. **Note the date and app version** (App Store shows 6.0.1 as of 2026-11-17). Grainfather can change its calculations; the version stamp tells us which behaviour a fixture represents.
5. Put the files in `packages/brew-calc/fixtures/grainfather/raw/<fixture-id>/` (exact path decided in phase 3). Raw files are the evidence and are never edited.

A session then transcribes the screenshot numbers into the fixture file (§3). The user reviews that transcription once; that review is the sign-off that the expected values are right.

**Privacy and licensing note:** these are the user's own recipes and the user's own screenshots of numbers Grainfather displays for them. Do not capture Grainfather's ingredient database or other users' public recipes into the repo. If the repo becomes public (foundations D5), the user decides whether personal recipes are included or kept in a private fixtures repo/submodule.

---

## 3. Fixture file format

One YAML file per fixture, human-reviewable, next to its raw evidence. Inputs are **BeerJSON-shaped** (so the same importer that will read BeerXML/BeerJSON builds the engine input); expected values carry their own tolerance and the evidence they came from.

```yaml
# packages/brew-calc/fixtures/grainfather/GF-PROBE-003.yaml
id: GF-PROBE-003
kind: probe            # doc | probe | user
title: "Single 60-min hop, Tinseth, 23 L, OG ~1.050"
oracle:
  app: grainfather
  app_version: "6.0.1"
  platform: ios        # ios | android | web
  captured_on: 2026-11-20
  captured_by: user
  evidence:
    - raw/GF-PROBE-003/GF-PROBE-003.xml
    - raw/GF-PROBE-003/GF-PROBE-003-1.png
settings:              # copied from the equipment screenshot
  equipment: G30-230V
  ibu_method: tinseth  # mibu | tinseth | rager | garetz | daniel
  efficiency: { value: 0.75, basis: brewhouse }   # basis: brewhouse | mash | unknown
  batch_volume_l: 23
  boil_time_min: 60
  evaporation_l_per_h: 3
  post_boil_loss_l: 2
  mash_tun_deadspace_l: 3.5
  grain_absorption_l_per_kg: 0.8
  water_to_grain_l_per_kg: 2.7
input:                 # BeerJSON-shaped recipe; ingredient values are the ones in the GF recipe
  fermentables:
    - { name: "Pilsner malt", amount_kg: 4.5, color_ebc: 3.5, yield_fgdb_pct: 81 }
  hops:
    - { name: "Magnum", amount_g: 20, alpha_pct: 12.0, use: boil, time_min: 60, form: pellet }
  cultures:
    - { name: "US-05", attenuation_pct_range: [78, 82] }
  mash_steps:
    - { temp_c: 66, time_min: 60 }
expected:              # what Grainfather displayed, as displayed
  og:          { value: 1.050, tol: 0.001 }
  preboil_sg:  { value: 1.041, tol: 0.001 }
  fg:          { value: 1.010, tol: 0.002 }
  abv_pct:     { value: 5.3,   tol: 0.1 }
  ibu:         { value: 25,    tol: { abs: 1, rel: 0.03 } }   # pass if within either
  color_ebc:   { value: 6,     tol: 1 }
  mash_water_l:   { value: 15.65, tol: 0.1 }
  sparge_water_l: { value: 15.95, tol: 0.1 }
  preboil_volume_l: { value: 28, tol: 0.1 }
display_rounding:      # how many decimals GF showed; a display-rounding miss is not a formula miss
  og: 3
  ibu: 0
  color_ebc: 0
deviations: []         # filled when a mismatch is accepted on purpose, see §5
notes: ""
```

(The numbers above are illustrative placeholders, not Grainfather output.)

Rules:
- `expected` is copied **as displayed**, including Grainfather's rounding. The test compares the engine's value rounded the same way when the tolerance is smaller than the display step.
- If a value is not shown by Grainfather, omit it; do not compute it ourselves into `expected`.
- `GF-DOC` fixtures cite the help-centre URL in `evidence` and the retrieval date.

### Seed `GF-DOC` fixtures available today

| ID | Source | Expected |
|---|---|---|
| `GF-DOC-IBU-01` | [Calculation – IBU](https://help.grainfather.com/hc/en-us/articles/360014527537-Calculation-IBU): Chinook 13.3 % AA, 60 min, 30 L, OG 1.061, (50 g inferred from D = 221.67 mg/L) | IBU 46.4 ±0.5; intermediate b = 0.954, f(t) = 0.2191. Note: the article's U = 0.214 is inconsistent with b × f = 0.209; assert IBU and b, f only. |
| `GF-DOC-WP-01` | Same article, whirlpool table | f(90 °C) = 0.49, f(80) = 0.23, f(70) = 0.10, f(60) = 0.043, f(50) = 0.0175, each ±2 % relative |
| `GF-DOC-VOL-01` | [Mash and Sparge Water Volume](https://help.grainfather.com/hc/en-us/articles/360014617158-Calculation-Mash-and-Sparge-Water-Volume): 5 kg, 2.7 L/kg, 3.5 L dead space | Mash water 17 L |
| `GF-DOC-VOL-02` | Same: 23 L batch, 2 L losses, 60 min × 3 L/h, 0.8 L/kg | Pre-boil 28 L, sparge 15 L |
| `GF-DOC-OG-01` | [OG & FG](https://help.grainfather.com/hc/en-us/articles/360014617198-Calculation-Original-Gravity-OG-Final-Gravity-FG): 3.5 lb @ 37 PPG + 2 lb @ 36 PPG, 5 gal | Potential 1.040 (40.3 GU); at 79.4 % → 1.032 |
| `GF-DOC-FG-01` | Same article | OG 1.032, attenuation 75 % → FG 1.008 |
| `GF-DOC-ABV-01` | [Calculation – ABV](https://help.grainfather.com/hc/en-us/articles/360014534317-Calculation-ABV): 1.050 → 1.010 | ABV 5.25 % |

### Probe recipe list (first 10)

Each changes one thing against a baseline (single pale malt, 23 L, G30, 60-min boil, Tinseth unless stated):

| ID | Isolates | Variation |
|---|---|---|
| `GF-PROBE-001` | OG basics, volumes | Baseline, no hops, no yeast |
| `GF-PROBE-002` | Extract basis / moisture | Same malt mass, change only the malt (different extract %) |
| `GF-PROBE-003` | Tinseth boil term | Add one 60-min hop |
| `GF-PROBE-004` | Tinseth gravity term (OG vs average of OG and pre-boil) | Double the malt, same hop |
| `GF-PROBE-005` | Whirlpool table | Replace hop with one whirlpool addition at 80 °C, 20 min |
| `GF-PROBE-006` | mIBU vs Tinseth | Probe 005 with IBU method switched to mIBU |
| `GF-PROBE-007` | Colour, EBC→°L path | Add 5 % of a dark crystal malt (~150 EBC) |
| `GF-PROBE-008` | Colour volume basis | Probe 007 with post-boil loss changed 2 → 5 L |
| `GF-PROBE-009` | FG mash-temp adjustment | Add yeast; mash at 64 °C, then repeat at 70 °C |
| `GF-PROBE-010` | Late sugar handling | Add 0.5 kg dextrose at 10 min |

---

## 4. Tolerance table

Default tolerances, from [formula-catalogue.md §7](formula-catalogue.md). A fixture may tighten but not loosen a default without a decision record.

| Quantity | Default tolerance | Notes |
|---|---|---|
| OG, pre-boil gravity | ±0.001 SG | Foundations §4.2 |
| FG | ±0.002 SG | Estimate everywhere |
| ABV | ±0.1 % | |
| IBU (Tinseth, Rager, Daniel) | ±1 IBU or ±3 %, whichever is larger | Foundations: ±1 |
| IBU (mIBU, whirlpool-heavy) | ±2 IBU or ±5 % at pilot | Tighten after mIBU work |
| Colour | ±1 EBC below 40 EBC; ±3 % above | Foundations: ±1 |
| Volumes (mash, sparge, pre-boil) | ±0.1 L | |
| Strike temperature | ±0.5 °C | Only if Grainfather shows one |
| BU/GU | ±0.02 | Derived |

A test **passes** when `|engine − expected| ≤ tol`, after rounding the engine value to `display_rounding` when `tol` is smaller than the display step.

---

## 5. Recording deviations as decisions

When a fixture fails, there are only three outcomes:

1. **Our bug** → fix the engine; no record beyond the commit.
2. **Transcription error** (wrong number copied from a screenshot) → fix the fixture, note it in the fixture's `notes`, user re-confirms.
3. **Deliberate deviation** (we believe Grainfather is wrong, or we choose a different model) → write a decision record and reference it from the fixture.

Deliberate deviation flow:

1. Write `wiki/decisions/NNNN-<slug>.md` (location per foundations §3.4), with: the formula and fixture IDs affected, Grainfather's value vs ours, the cause (with a source), why we deviate, the user-visible effect (e.g. "our IBU is 2–4 higher for whirlpool-heavy recipes"), and whether a "Grainfather-compatible" setting is offered.
2. In the fixture, add:
   ```yaml
   deviations:
     - field: ibu
       decision: wiki/decisions/0007-whirlpool-carry-over.md
       expected_engine: { value: 27.8, tol: 1 }   # what OUR engine must now produce
   ```
   The test then checks `expected_engine`, so the deviation stays pinned and can't drift.
3. The user approves the decision record (it is a `type:decision` issue per foundations §3.3).
4. A generated report lists every fixture, pass/fail, and every active deviation with its decision link. That report is the portfolio artefact: "parity with the incumbent, proven by tests, with every difference explained".

Candidate deviations already visible from the research: the Grainfather IBU article's U value inconsistency (§3), the 1.3546 vs 1.3564 Lovibond typo, and Grainfather's choice of post-boil volume for colour.

---

## 6. Open questions for the user

1. How many Grainfather recipes do you have that you'd call "trusted" (brewed, numbers matched reality)? Five is the minimum for phase 2 exit.
2. Are you willing to build the 10 probe recipes in Grainfather (about an hour), given that they find bugs much faster than real recipes?
3. Which platform do you use for Grainfather: iOS, Android or web? Export and display may differ.
4. If a fixture shows Grainfather is demonstrably wrong (e.g. an arithmetic slip), should Krausenbrew match Grainfather by default and offer the corrected model as an option, or the other way round?
5. Can your personal recipes live in the repo once it becomes public, or do fixtures need a private home?
