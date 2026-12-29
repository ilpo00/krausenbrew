# Phase 2 · Formula catalogue

> **Update 2026-11-17:** these formulas were verified against Grainfather's stored values for the user's 43 recipes (see `fixtures/README.md`). Where this catalogue marks Grainfather behaviour [unverified], the fixtures are the reference. Findings: the user's account uses **Tinseth**, not mIBU. Gravity, colour and IBU are calculated on batch size + losses. Grainfather's water calculator has no mash-pH model. Each formula's source remains the published reference cited in its section.

> **Update 2026-12-03:** the calc engine (#7, PR #35) reproduces all 43 recipes and 5 probes. Where the engine and this catalogue disagreed, the fixtures decided. §2.1 and §3.1 now carry what was settled; the 2026-11-17 note above had claimed the Lovibond-to-SRM coefficient 1.3546, which the fixtures do not use (§3.1).

> Status: **research draft** · 2026-11-17 · Owner: phase-2 research session
> Scope: every number Krausenbrew shows. For each: formula, inputs and units, primary source, how Grainfather / Brewfather / BeerSmith differ, and a suggested test tolerance.
> Labels: **[verified]** = read on the cited page on 2026-11-17. **[secondary]** = read on a secondary page because the primary page was not reachable. **[unverified]** = not confirmed, treat as a hypothesis until a golden fixture confirms it.

---

## 0. Conventions for the engine

**Canonical internal units (metric first).** Mass kg, volume L, temperature °C, time min, gravity as SG (dimensionless, 1.0xx) with °P derived, colour EBC (with SRM derived), bitterness IBU (mg/L iso-α-acid equivalent), pressure kPa, CO₂ in volumes. BeerXML 1.0 itself mandates kg, L, °C, minutes and kPa, so metric-first matches the import format ([BeerXML 1.0 spec](https://beerxml.com/beerxml.htm) [verified]).

**Unit trap that matters most:** the classic formulas (PPG, MCU, Morey, Tinseth's mg/L derivation) are defined in US units or in mixed units. The engine should convert to the formula's native units at the boundary of each formula, keep the native-unit form in the code next to its citation, and test the conversion separately.

**Gravity ↔ Plato.** Use the cubic `°P = −616.868 + 1111.14·SG − 630.272·SG² + 135.997·SG³` and its inverse `SG = 1 + °P / (258.6 − 0.879551·°P)` (the second form is a common approximation). [unverified: these are the conversions most calculators use, but no primary source was opened in this session; ASBC tables are the authority.] Tolerance ±0.05 °P.

---

## 1. Gravity, efficiency and extract

### 1.1 Extract potential of an ingredient
| | |
|---|---|
| Formula | `PPG = FGDB% × 46.0` (sucrose = 46 PPG reference). Metric equivalent: extract contributed (kg sugar) = mass × FGDB% × (1 − moisture%) when the spec sheet gives dry-basis extract. |
| Inputs | Malt extract % (fine grind, dry basis or "as is"), moisture %, mass |
| Source | Grainfather "Calculation – OG & FG" ([help.grainfather.com](https://help.grainfather.com/hc/en-us/articles/360014617198-Calculation-Original-Gravity-OG-Final-Gravity-FG) [verified]): "0.807 x 46 = 37 PPG", citing Palmer, *How to Brew* 4th ed. (2017) |
| App variants | Grainfather's worked example multiplies FGDB by 46 and does **not** show a moisture correction [verified]. Whether the app deducts moisture is **[unverified]**. Maltster sheets give extract as "fine grind, dry basis" or "as is"; picking the wrong one shifts OG by roughly 3–5 % of the gravity points. |
| Tolerance | Not shown in UI on its own; covered by OG tests. |

### 1.2 Original gravity (OG) and post-boil gravity
| | |
|---|---|
| Formula | `GU_potential = Σ(PPG_i × mass_lb_i) / V_gal`; `OG = 1 + (GU_potential × efficiency) / 1000`. Grainfather divides by **post-boil volume**, not fermenter volume. |
| Inputs | Fermentable masses, PPG, efficiency (equipment profile), post-boil volume |
| Source | Grainfather OG/FG article [verified]: "The reason post-boil gravity is used is that when transferring to the fermenter their maybe loss of wort but there is no change in gravity"; worked example 201.5 GU / 5 gal → 1.040 → ×79.4 % → 1.032. Original method: Daniels, *Designing Great Beers* (1996), cited there. |
| App variants | Grainfather: post-boil volume [verified]. Brewfather/BeerSmith: both let you choose brewhouse vs mash efficiency and include a cooling-shrinkage factor (see §4.4), so their "batch volume" basis differs [unverified for the exact basis; check with a fixture]. Sugars/extract that are added to the boil (not mashed) normally bypass mash efficiency (100 %) in all three apps [unverified]. |
| Tolerance | **±0.001 SG** (±1 GU). Tighten to ±0.0005 once fixtures show we match. |

### 1.3 Pre-boil gravity
| | |
|---|---|
| Formula | Conservation of sugar: `(PreBoilSG − 1) × V_preboil = (OG − 1) × V_postboil` |
| Inputs | OG, pre-boil volume, post-boil volume (from §4) |
| Source | Same mass balance as Daniels (1996) via the Grainfather OG article [verified for the principle]. |
| App variants | Late sugar additions must be excluded from pre-boil gravity. Grainfather's Tinseth "bigness" uses the **average of OG and pre-boil gravity** (see §2.1), so pre-boil gravity feeds IBU too. |
| Tolerance | ±0.001 SG |

### 1.4 Efficiency (mash and brewhouse)
| | |
|---|---|
| Formula | `Efficiency = actual GU × volume / potential GU` measured at the point the definition names: mash efficiency after sparge (pre-boil), brewhouse efficiency into the fermenter. |
| Source | Grainfather: "Mash efficiency only takes into account how much of this sugar was extracted during the mash ... Brewhouse efficiency takes into account losses such as; boil off, trub and transfer losses" ([article](https://help.grainfather.com/hc/en-us/articles/360012502758-What-is-the-difference-between-Brewhouse-Efficiency-and-Mash-Efficiency) [verified]). The OG worked example uses "mash efficiency" with post-boil volume, which is internally inconsistent with that definition. |
| App variants | Which efficiency number Grainfather's recipe editor applies to OG is **[unverified]**: decide from fixtures (open question Q1). |
| Tolerance | ±0.5 percentage points when displayed |

### 1.5 Final gravity (estimate)
| | |
|---|---|
| Formula | `FG = OG − (OG − 1) × A`, where `A` is apparent attenuation. Grainfather adjusts for mash temperature: `A = A_yeast − 0.0225 × (T_mash − 67.5)`, with `T_mash` the **lowest** mash step inside the 59–72.5 °C window (lower bound inclusive, upper bound exclusive: a 72.5 °C step is outside, probe 04). The engine uses 59–72.5 °C per the fixtures, see `fixtures/README.md`. With no yeast the attenuation is a flat 75 % with no adjustment. |
| Inputs | OG, yeast attenuation (midpoint of lab range), mash steps |
| Source | Grainfather OG/FG article [verified]: default 75 % with no yeast; midpoint of the lab's range; **average** of attenuations if several yeasts; "Brewers window" 62.5–72.5 °C centred on 67.5 °C; cites Lewis & Young, *Brewing* 2nd ed. (2002) and Palmer (2017). |
| App variants | Units of the 0.0225 coefficient are not stated (fraction per °C → 2.25 percentage points per °C is the plausible reading) **[unverified]**. Brewfather and BeerSmith use their own attenuation models; Grainfather's own app lists "Advanced configuration for Final Gravity estimation" ([app showcase](https://eu.grainfather.com/pages/app-showcase) [verified]), so there may be a second, configurable model. Non-fermentables (lactose, maltodextrin) are added separately per the Grainfather article [verified]. |
| Tolerance | **±0.002 SG** (FG is an estimate everywhere; foundations §4.1 asks the UI to say so). |

### 1.6 ABV
| | |
|---|---|
| Formula | Standard: `ABV = (OG − FG) × 131.25`. Alternative ("advanced", common in Brewer's Friend and others): `ABV = 76.08 × (OG − FG) / (1.775 − OG) × FG / 0.794` [unverified source; attributed to Hall, *Zymurgy* 1995 by the Grainfather article, which could not access it]. Cutaia, Reid & Speers (2009) give a research-grade equation in °P. |
| Source | Grainfather ABV article ([help.grainfather.com](https://help.grainfather.com/hc/en-us/articles/360014534317-Calculation-ABV) [verified]): "Here at Grainfather we use the standard option"; derivation 1.05 / 0.80 × 100; cites Papazian, *The Complete Joy of Homebrewing*; Cutaia et al., *J. Inst. Brew.* 2009, 318–327. |
| App variants | The three formulas agree to ~1.050 OG and diverge by up to ~1.5 % ABV at the high end (same article [verified]). Krausenbrew should default to the standard formula for parity and offer the alternative as a labelled option. |
| Tolerance | **±0.05 % ABV** given identical OG/FG (pure arithmetic); end-to-end ±0.2 % ABV. |

---

## 2. Bitterness (IBU)

### 2.1 Tinseth (boil additions)
| | |
|---|---|
| Formula | `IBU = U × (AA × m_g × 1000 / V_L)`; `U = bigness × boilTime × factors`; `bigness = 1.65 × 0.000125^(G − 1)`; `boilTime = (1 − e^(−0.04 × t)) / 4.15`. The engine uses Tinseth's US form `AA × oz × 7490 / gal`, equal to the metric form within 0.01 % |
| Settled by the fixtures (2026-12-03) | **Gravity G:** wort gravity at post-boil volume counting every fermentable except late additions. Not OG, and not `(OG + pre-boil)/2`. **Volume:** post-boil volume (batch size + losses). **Factors:** pellets ×1.1; first-wort ×1.1 and timed for the whole boil; mash hops ×0.2; hop stand × §2.6 `f(T)`, 90 °C when no temperature is given; dry hops 0. Code: `packages/brew-calc/src/bitterness.ts`, `boilGravity` in `gravity.ts` |
| Inputs | Alpha acid (fraction), hop mass (g), time (min), volume (L), gravity |
| Source | Tinseth, "Glenn's Hop Utilization Numbers" (1997), originally at realbeer.com/hops/research.html. **That page is gone:** it now 301-redirects to probrewer.com (checked 2026-11-17). The formula is reproduced with a worked example in Grainfather's IBU article ([help.grainfather.com](https://help.grainfather.com/hc/en-us/articles/360014527537-Calculation-IBU) [verified]). Archive copy not fetchable from this session [unverified]. |
| App variants | **Gravity:** Grainfather's table defines bigness on `(OG + predicted pre-boil G)/2` but its worked example uses OG 1.061 alone [verified]: the two disagree. **Neither matches the fixtures; see the settled row above.** **Volume:** Grainfather uses final kettle volume [verified]; others may use post-boil or fermenter volume. **Pellets:** Brewer's Friend adds +10 % utilisation for pellets with Tinseth only ([docs](https://docs.brewersfriend.com/recipe-builder/hops) [verified]); Grainfather's article mentions pellets being ~10–15 % more efficient but does not say the app applies it [verified text; app behaviour unverified]. **Default:** Brewfather uses Tinseth by default ([Brewfather ingredients doc](https://docs.brewfather.app/brewing-knowledge/ingredients), seen in search excerpt only [unverified]). |
| Worked oracle | Grainfather article: Chinook 13.3 % AA, 60 min, 30 L, OG 1.061 → b = 0.954, f = 0.2191, D = 221.67 mg/L, IBU = 46.4. D = 221.67 implies **50 g** (inferred: 0.133 × 50 000 / 30). Recomputed: U = 0.20896, IBU = 46.32. The article prints U = 0.214, which does not match b × f; the IBU does (rounding). Use as fixture `GF-DOC-IBU-01` with expected 46.4 ± 0.5. |
| Tolerance | **±1 IBU or ±3 %, whichever is larger**, per recipe total. Per-addition ±0.5 IBU. |

### 2.2 Rager
| | |
|---|---|
| Formula | `U% = 18.11 + 13.86 × tanh((t − 31.32) / 18.27)`; `IBU = m_oz × U × AA × 7462 / (V_gal × (1 + GA))`; `GA = (G_boil − 1.050) / 0.2` if G_boil > 1.050, else 0 |
| Source | Rager, *Zymurgy* special issue 1990. **[secondary/unverified]**: the formula as given is the widely reproduced form; Michael Hall's "What's Your IBU" (Zymurgy 1997), cited by Grainfather, used to be at homebrewersassociation.org/attachments/0000/2501/IBUs.pdf and now 404s (checked 2026-11-17). |
| App variants | Offered by Grainfather [verified], Brewfather (listed as alternative, search excerpt [unverified]) and BeerSmith. Some implementations use the Tinseth-style metric constant; check against fixtures. |
| Tolerance | ±1 IBU or ±3 % |

### 2.3 Garetz
| | |
|---|---|
| Formula | Iterative. Utilisation from a time table, then correction factors: gravity (`GF = (G_boil − 1.050)/0.2 + 1`), hopping rate (`HF`, depends on the IBU itself, so iterate), temperature/elevation (`TF = elevation_ft/550 × 0.02 + 1`), yeast, pellets, filtration. |
| Source | Garetz, *Using Hops* (HopTech, 1994) **[unverified]**: book not accessible this session. Brewfather describes Garetz as "more conservative" and accounting for hop storage degradation (search excerpt [unverified]). |
| App variants | Implementations disagree on which correction factors they include. **Recommendation:** ship Garetz after the pilot unless the user's own Grainfather recipes use it. |
| Tolerance | ±2 IBU (implementation variance is larger) |

### 2.4 Daniel(s)
Grainfather offers "Daniel" ([IBU article](https://help.grainfather.com/hc/en-us/articles/360014527537-Calculation-IBU) [verified]), from Ray Daniels, *Designing Great Beers* (1996). Formula not documented by Grainfather [unverified]. **Out of pilot scope** unless a user fixture uses it.

### 2.5 mIBU (Grainfather's default)
| | |
|---|---|
| What it is | Tinseth extended with a post-boil model: wort temperature over time during hop stand and cooling, then temperature-dependent isomerisation; optional α-acid solubility limit and pH corrections. Developed by Paul-John Hosom. |
| Inputs | Kettle diameter and opening, evaporation rate, boil time, volumes, OG, hop form, hop-stand time and (optional) hold temperature, cooling method (immersion, counterflow, ice bath), linear or exponential decay, wort clarity, krausen loss ([mIBU calculator](https://jphosom.github.io/alchemyoverlord/ibu_mIBU.html) [verified]). |
| Source | Grainfather IBU article: "Our recommended method (and default going forward in the recipe creator) is the mIBU method, developed by Paul-John Hosom" [verified]. Defining post: Hosom, "A Modified IBU Calculation (Especially for Late Hopping and Whirlpool Hops)", AlchemyOverlord blog, linked from the calculator page [verified link; post date unverified]. |
| Risk | **Highest parity risk in the catalogue.** Grainfather's exact implementation (which equipment parameters it feeds, which options it enables) is not documented. Parity requires either many fixtures or an mIBU reference implementation. The calculator page is published code (GitHub Pages); its licence is **[unverified]** and must be checked before porting anything. |
| Tolerance | ±2 IBU or ±5 % at pilot; tighten later. |

### 2.6 Whirlpool / hop-stand utilisation (non-mIBU methods)
| | |
|---|---|
| Formula | `U_whirlpool = U_boil-equivalent(t, V, G) × f(T)`, with `f(T) = 2.39 × 10¹¹ × e^(−9773 / T_K)` (relative to a 100 °C boil). |
| Source | BeerSmith blog, "Hop Utilization in the Whirlpool for Beer Brewing" (2019-12-18 per URL) ([beersmith.com](https://beersmith.com/blog/?p=8473) [verified formula]). Grainfather publishes a table: 90 °C 49 %, 80 °C 23 %, 70 °C 10 %, 60 °C 4.3 %, 50 °C 1.75 % ([IBU article](https://help.grainfather.com/hc/en-us/articles/360014527537-Calculation-IBU) [verified]). **Finding:** that table is exactly BeerSmith's formula (recomputed: 49.1 %, 22.9 %, 10.2 %, 4.35 %, 1.75 %). The Arrhenius constants are commonly attributed to Malowicki & Shellhammer (2005) isomerisation kinetics [unverified attribution: neither page names it]. |
| App variants | **This is where apps differ most** (foundations §4.1). Grainfather: table above for Tinseth/Rager/Garetz/Daniel, mIBU for its default [verified]. BeerSmith: per-addition temperature, optional "Estimate Boil Hop Util in the Whirlpool" carry-over [verified]. Brewer's Friend: flat user-set utilisation, 10 % suggested ([docs](https://docs.brewersfriend.com/recipe-builder/hops) [verified]). Brewfather: "temperature-adjusted utilization model" with a default whirlpool temperature setting (search excerpt [unverified]). A forum report shows one recipe at 44 IBU in Brewer's Friend and 25 IBU in Grainfather ([brewersfriend forum](https://www.brewersfriend.com/forum/goto/post?id=127273), search excerpt [unverified]). |
| Also | Dry hops: 0 IBU in all three [unverified for Brewfather]. First-wort hops: Brewer's Friend treats as full-boil with 110 % multiplier [verified]. |
| Tolerance | ±1 IBU per whirlpool addition when using the table method. |

---

## 3. Colour

### 3.1 Morey (SRM) and EBC
| | |
|---|---|
| Formula | `MCU = Σ(mass_lb × colour_°L) / V_gal`; `SRM = 1.4922 × MCU^0.6859` (often rounded to `1.49 × MCU^0.69`); `EBC = SRM × 1.97`; `SRM = EBC × 0.508` |
| Settled by the fixtures (2026-12-03) | **Rounded constants:** `SRM = 1.49 × MCU^0.69`. The unrounded 1.4922 and 0.6859 do not reproduce the fixtures. **Malt colour:** the fermentable's colour in °L, used directly in MCU. The `1.3546 × °L − 0.76` conversion below is not applied. **Volume:** post-boil volume. `EBC = SRM × 1.97`. Code: `packages/brew-calc/src/colour.ts` |
| Malt colour conversion | `SRM = 1.3546 × °L − 0.76`; `°L = (SRM + 0.76) / 1.3546`. **Not used in the colour calculation** (see the settled row); kept for converting a spec sheet's malt colour when one is needed |
| Source | Morey, "Approximating SRM Beer Color of Homebrew" (2015), babblehomebrewers.files.wordpress.com/2015/06/estimating-beer-color.pdf (the URL serves a file download; contents not read this session [unverified for the unrounded constants]). Grainfather's EBC article ([help.grainfather.com](https://help.grainfather.com/hc/en-us/articles/360014533937-Calculation-Beer-EBC) [verified]) gives Morey as `1.49 × MCU^0.69`, EBC = SRM × 1.97, and prints the Lovibond conversion once as 1.3564 and once as 1.3546 (a typo in one of the two). |
| App variants | **Volume basis:** Grainfather divides by **post-boil volume** "rather than the fermenter volume like other brewing softwares" [verified]. That alone makes Grainfather colour slightly lower than Brewfather/BeerSmith for the same recipe. **Malt colour input:** spec sheets give EBC; which EBC→°L path Grainfather uses (×0.508 then Lovibond formula, or ×0.508 only) is still **[unverified]**: the fixtures store °L per fermentable, so they don't settle it. **Rounded vs full Morey constants:** up to ~1–2 % difference [computed]; the fixtures use the rounded ones. |
| Tolerance | **±1 EBC** below 40 EBC; ±3 % above. |

Other colour models (Daniels `0.2 × MCU + 8.4`, Mosher `0.2 × MCU + 4.7`) are listed by Grainfather for context only [verified]. Not needed.

**Inverse solvers (#132).** `packages/brew-calc/src/solvers.ts` inverts the existing formulas and adds no new one: `scaleHopsForIbu` scales hop masses through Tinseth (§2.1, linear in mass), `scaleFermentablesForOg` scales the grist through OG gravity points (§1.2, linear in mass), and `scaleFermentablesForColour` holds the OG points and solves the darkest line's mass with `moreyMcu`, Morey inverted with the same rounded constants: `MCU = (SRM / 1.49)^(1 / 0.69)`.

---

## 4. Water volumes and temperatures

All Grainfather volume formulas below are from "What are the calculations that are used in the Recipe Creator?" ([help.grainfather.com](https://help.grainfather.com/hc/en-us/articles/360019549794-What-are-the-calculations-that-are-used-in-the-Recipe-Creator) [verified]) and "Calculation – Mash and Sparge Water Volume" ([help.grainfather.com](https://help.grainfather.com/hc/en-us/articles/360014617158-Calculation-Mash-and-Sparge-Water-Volume) [verified]).

### 4.1 Boil-off and pre-boil volume
| | |
|---|---|
| Formula | `BoilOff = evaporation_rate_L/h × boil_min / 60`; `V_preboil = V_batch + post-boil_losses + BoilOff` |
| G30 defaults | Evaporation 3 L/h (230 V), 2 L/h (120 V); post-boil losses 2 L (trub + chiller) [verified] |
| App variants | Grainfather: boil-off as **litres per hour** [verified]. Some apps use a percentage per hour [unverified for current Brewfather/BeerSmith]. Grainfather applies **no** cooling-shrinkage; "other software use a wort shrinkage factor of 4 %" [verified]. |
| Tolerance | ±0.1 L |

### 4.2 Mash water
| | |
|---|---|
| Formula | `V_mash = grain_kg × ratio_L/kg + mashTunDeadspace` |
| G30 defaults | Ratio 2.7 L/kg; dead space 3.5 L (G70: 6.8 L); mash tun max 30 L, overflow goes to sparge [verified]. Grain weight excludes late sugar additions [verified]. |
| Worked oracle | 5 kg × 2.7 + 3.5 = 17 L [verified]. Fixture `GF-DOC-VOL-01`. |
| Tolerance | ±0.1 L |

### 4.3 Sparge water
| | |
|---|---|
| Formula | `V_sparge = V_preboil − V_mash + grain_kg × absorption_L/kg` |
| G30 defaults | Absorption 0.8 L/kg ("Based on the malt we commonly get in NZ"); others use 0.7–1.2 L/kg [verified]. Sparge heater 16.5 L; excess goes back to the mash [verified]. |
| Worked oracle | 23 L batch, 2 L losses, 60 min at 3 L/h → pre-boil 28 L; sparge 28 − 17 + 4 = 15 L [verified]. Fixture `GF-DOC-VOL-02`. |
| Tolerance | ±0.1 L |

### 4.4 Thermal expansion / shrinkage
Grainfather publishes a specific-volume table (e.g. 20 °C 1.0018, 75 °C 1.02581, 100 °C 1.04346) and states it does **not** apply it, because Grainfather vessels are filled cold [verified]. Brewfather/BeerSmith apply a cooling shrinkage (~4 %) [verified as Grainfather's claim about "other software"; not checked in those apps]. **Decision needed:** shrinkage off in the G30 preset for parity; on (configurable) for other equipment.

### 4.5 Strike temperature (single infusion)
| | |
|---|---|
| Formula | Imperial: `T_w = (0.2 / r) × (T_target − T_grain) + T_target`, r in qt/lb. Metric: `T_w = (0.41 / r) × (T_target − T_grain) + T_target`, r in L/kg. |
| Source | Palmer, *How to Brew*. The online chapter URL tried (howtobrew.com/book/section-3/...) returns 404 (2026-11-17). Formula and the 0.2 ≈ 0.41 equivalence from secondary sources ([Brewer's Friend docs](https://docs.brewersfriend.com/brew-session/strike-water), [brewing.it](https://brewing.it.com/learn/strike-temp-calculator), search excerpts [secondary]). Arithmetic check: 1 qt/lb = 2.086 L/kg, 0.2 × 2.086 = 0.417 [computed]. |
| App variants | Constant 0.41 vs 0.417 vs a configurable grain specific heat; mash-tun heat loss is ignored by Palmer [secondary]. **Grainfather all-in-one units heat water in the vessel and mash in at mash temperature**, so Grainfather may not display a strike temperature at all for G30 profiles [unverified]. |
| Tolerance | ±0.5 °C |

Step infusions and decoctions: out of pilot scope (G30 is a single-vessel, direct-heat step mash).

---

## 5. Fermentation, packaging, measurement

### 5.1 Pitch rate
| | |
|---|---|
| Formula | `cells = rate × V_mL × °P`, rate 0.75 × 10⁶ cells/mL/°P for ales, 1.5 × 10⁶ for lagers (some use 1.0 for high-gravity ales) |
| Source | Attributed to George Fix; original not found [secondary]. Grainfather blog credits Fix ([grainfather.com](https://grainfather.com/?p=2262), search excerpt), as does [Brewer's Friend](https://www.brewersfriend.com/?p=2190). |
| App variants | Viability decay of liquid yeast by age and starter growth models (White, Kai, Braukaiser) differ a lot between apps. **Recommendation:** pilot shows cells needed vs cells in pack (lab's stated count, no growth model). |
| Tolerance | ±2 % (pure arithmetic) |

### 5.2 Carbonation and priming sugar
| | |
|---|---|
| Formula | Residual CO₂: `CO₂_vol = 3.0378 − 0.050062 × T_°F + 0.00026555 × T_°F²` (T = highest temperature the beer reached after fermentation). Priming sucrose ≈ 4.0 g/L per volume CO₂ added [unverified constant; derive from stoichiometry: 1 g sucrose → ~0.51 g CO₂]. Dextrose ≈ sucrose × 1.10 (monohydrate) [unverified]. |
| Source | The residual CO₂ quadratic is used by [Brewer's Friend](https://www.brewersfriend.com/beer-priming-calculator) and others **without citing an origin** [secondary]. Attributed to Hall, *Zymurgy* 1995 "Brew by the Numbers" in community sources [unverified]. Force carbonation uses Henry's law pressure–temperature charts. |
| App variants | Sugar type factors and whether T is the fermentation or the peak temperature vary by app. |
| Tolerance | ±0.05 vol residual CO₂; ±1 g priming sugar per 20 L |

### 5.3 Refractometer correction
| | |
|---|---|
| Formula | Inputs are Brix readings divided by the wort correction factor (WCF, typically ~1.04): `RIi = Brix_i / WCF`, `RIf = Brix_f / WCF`. Terrill cubic: `FG = 1.0000 − 0.0044993·RIi + 0.011774·RIf + 0.00027581·RIi² − 0.0012717·RIf² − 0.0000072800·RIi³ + 0.000063293·RIf³`. Terrill linear: `FG = 1.0000 − 0.00085683·RIi + 0.0034941·RIf`. |
| Source | Terrill, "Refractometer FG Results", 2011-04-07 ([seanterrill.com](http://seanterrill.com/2011/04/07/refractometer-fg-results/) [verified]; the site's TLS certificate is expired, so link via http). Validity: excludes beers below 50 % RDF (61 % ADF); 68 data triplets. Terrill found the linear fit "more accurate than the cubic, albeit slightly less precise" [verified]. |
| App variants | The "original" (pre-Terrill) cubic is still in some software; Novotný linear is preferred by some above FG 1.014 ([r/Homebrewing wiki mirror](https://pol1.lr.ggtyler.dev/r/Homebrewing/wiki/refractometer), search excerpt [unverified]). Grainfather lists a refractometer calculator ([app showcase](https://eu.grainfather.com/pages/app-showcase) [verified]) but which equation it uses is **[unverified]**. |
| Tolerance | ±0.001 SG against the formula; warn in UI below 50 % RDF. |

### 5.4 Real attenuation, hydrometer temperature correction
Grainfather's calculator list includes "Hydrometer Adjustment" and "Real & Apparent Attenuation" [verified, app showcase]. Real extract via Balling: `RE = 0.1808 × OE + 0.8192 × AE` (°P) [unverified, textbook form]. Hydrometer correction by the polynomial on calibration temperature [unverified]. Both are pilot "nice to have", tolerance ±0.001 SG / ±0.1 °P.

---

## 6. Out of pilot scope: water chemistry and mash pH

> **Update 2026-11-22 (M1):** salt additions and the ion mass balance (source profile + salts → ions, residual alkalinity, SO₄:Cl) **move into v1**; the fixtures already show 8/9 exact matches. Acids, RO dilution and mash-pH prediction stay out of v1. See `docs/m1/v1-scope-and-roadmap.md`. Salt constants are in §6.2 (implemented in #8).

Listed so nothing is forgotten; foundations §4.1 already puts these after the pilot.

| Model | What it does | Note |
|---|---|---|
| Residual alkalinity (Kolbach) | With Ca and Mg as **ion ppm** (mg/L) and alkalinity and RA as ppm as CaCO₃: `RA = alkalinity − Ca/1.4 − Mg/1.7` | Kolbach's form is `alkalinity − Ca hardness/3.5 − Mg hardness/7`, with hardness as CaCO₃ (or °dH). Conversion: Ca hardness = Ca × 100.09/40.08 = 2.497 × Ca, so 2.497/3.5 = 1/1.40. Mg hardness = Mg × 100.09/24.305 = 4.118 × Mg, so 4.118/7 = 1/1.70 [computed]. The ion-ppm form matches the Grainfather water fixtures (8/9 exact, `fixtures/README.md`). Do not feed ion ppm into the /3.5, /7 form: that understates the Ca and Mg terms by 2.5× and 4.1×. Base for most predictors. Sources: Kolbach definition per [MEBAK W-030.01.900](https://www.mebak.org/en/methode/w-030-01-900/residual-alkalinity-in-brewing-liquor/2988) [title verified; text not read] |
| Palmer / *Water* book (Palmer & Kaminski, 2013) | RA-based mash pH estimate, salt additions | Book; not checked this session |
| Kai Troester (braukaiser.com) | Malt titration-based mash pH model | Most rigorous public model [unverified] |
| Bru'n Water (Martin Brungard) | Spreadsheet model, widely used | Licence/terms unchecked |
| Ion balance, salt additions, acid additions | Mass balance of Ca, Mg, Na, Cl, SO₄, HCO₃ | Brewfather notes alkalinity → HCO₃ conversion ×1.22 (mg/L as CaCO₃) or ×61 (mmol/L) ([Brewfather FAQ](https://docs.brewfather.app/faq) [verified]) |
| Grainfather water calculator | Water hardness, CaCl₂ dihydrate vs anhydrous | Help articles exist in the Calculations section [verified titles only] |

### 6.1 Acid constants (sourced 2026-12-02)

Required by `wiki/decisions/water-acid-constants.md`: each acid uses its own normality and anion weight. Acids are out of v1 (see the M1 update above). These are the constants to use when they land.

**Arithmetic.** For an acid at mass fraction `w` (%), solution density `ρ` (g/mL), acid molar mass `M` (g/mol), and effective protons `n` released between water pH and mash pH:
- `normality N (mEq/mL) = ρ × 1000 × (w / 100) / M × n`
- alkalinity removed (ppm as CaCO₃) = `50 × mL × N / L`
- anion added (ppm) = `anion mg/mEq × mL × N / L`. This is tracked only for sulfate (sulfuric) and chloride (hydrochloric).

| Acid, strength | ρ at 20 °C (g/mL) | Density source | M (g/mol) | n | N (mEq/mL) | Anion (mg/mEq) |
|---|---|---|---|---|---|---|
| Lactic 88 % | **1.206** (spec range 1.19–1.21) | Jungbunzlauer, *Product Information: L(+)-Lactic Acid Food Grade*, LAF_S02_EN v10.15, "Specific density at 20°C … 1.19 – 1.21 g/ml (88%)" ([PDF](https://ingredi.com/content/pdfs/LAC060_Lactic-Acid-88p-FCC_Specification.pdf) [verified]) | 90.08 (same sheet) | 1 | **11.78** | lactate 89.07, not tracked |
| Lactic 80 % | 1.1848 | Engineering ToolBox, *Densities of Aqueous Solutions of Organic Acids*, 20 °C table, D-lactic acid 80 wt% ([page](https://www.engineeringtoolbox.com/density-aqueous-solution-formic-lactic-oxalic-acetic-citric-acid-concentration-d_1953.html) [verified]); inside Jungbunzlauer's 1.18–1.20 range | 90.08 | 1 | **10.52** | lactate, not tracked |
| Phosphoric 10 % | 1.0531 | Engineering ToolBox, *Density of Aqueous Solutions of some Inorganic Substances*, 20 °C table, 10 mass% ([page](https://www.engineeringtoolbox.com/density-aqueous-solution-inorganic-salt-acid-concentration-d_1958.html) [verified]; its molarity table gives 1.075 mol/L) | 97.995 | 1 | **1.075** | H₂PO₄⁻, not tracked |
| Sulfuric 10 % | 1.0661 | Same page and table (molarity 1.087 mol/L) | 98.079 | 2 | **2.174** | sulfate **48.03** (96.06 / 2) |
| Hydrochloric 10 % | 1.0476 | Engineering ToolBox, *Densities of Aqueous Solutions of Inorganic Chlorides*, 20 °C table, hydrogen chloride 10 mass% ([page](https://www.engineeringtoolbox.com/density-aqueous-solution-inorganic-chlorides-salt-concentration-d_1955.html) [verified]; molarity 2.873 mol/L) | 36.461 | 1 | **2.873** | chloride **35.45** |

Each computed N agrees with the source's own molarity column × n to 3 decimals [computed 2026-12-02].

**Choices to be aware of:**
- **Lactic 88 % density 1.206.** The supplier gives a range (1.19–1.21), not a point, so the engine has to pick a value. 1.206 sits inside the range and reproduces Grainfather's stored normality (11.7818) to 2e-5 relative, under 0.001 ppm of alkalinity in the `lactic88_*` fixtures, so they stay exact at display precision. The range midpoint (1.20 → 11.72 N) would move alkalinity results by about 0.5 %. This is a chosen value inside a published range, not a copied constant.
- **Effective protons `n`.** Sulfuric (n = 2) and hydrochloric (n = 1) are strong acids, fully dissociated at mash pH. For lactic and phosphoric, n = 1 is the usual brewing simplification:
  - lactic pKa ≈ 3.86, so it is nearly fully dissociated at pH 5.2–5.6;
  - phosphoric pKa₁ ≈ 2.15 and pKa₂ ≈ 7.2, so in practice only the first proton counts between water pH and mash pH.
  - These pKa values are standard textbook values [unverified this session]. A pH-dependent `n` (Troester's approach) is more exact for phosphoric and is a possible later refinement.
- **Other strengths.** Grainfather's acid strength menus were not fully listed during the probes; only 88 % lactic and 10 % phosphoric, sulfuric and hydrochloric were exercised. Any further strength needs its own density row from a cited table, interpolated linearly between rows of the same table. Do not extrapolate.

### 6.2 Salt constants (water salt additions, #8)

Ion added (ppm, mg/L) = `salt_g × fraction × 1000 / V_L`, with V rounded to 2 decimals first. Fractions are computed from the atomic weights in `packages/brew-calc/src/water.ts` (H 1.01, C 12.011, O 15.999, Na 22.99, Mg 24.31, S 32.06, Cl 35.453, Ca 40.08). These are the rounded values that reproduce the Grainfather snapshots within 0.01; the exact IUPAC values (e.g. Ca 40.078, Mg 24.305) differ in the 4th digit [unverified: IUPAC table not opened this session, see [CIAAW standard atomic weights](https://iupac.qmul.ac.uk/AtWt/)]. Alkalinity is ppm as CaCO₃ with 50.04 g per equivalent; HCO₃ = alkalinity × 1.22.

| Salt | Formula | Molar mass (g/mol) | Stoichiometric fractions (g ion per g salt) | Engine fractions | Source |
|---|---|---|---|---|---|
| Gypsum | CaSO₄·2H₂O | 172.174 | Ca 0.23279, SO₄ 0.55790 | Ca 0.23279, **SO₄ 0.5557** (calibrated) | [PubChem: calcium sulfate dihydrate](https://pubchem.ncbi.nlm.nih.gov/compound/Calcium-sulfate-dihydrate) [unverified] |
| Calcium chloride, dihydrate (default) | CaCl₂·2H₂O | 147.024 | Ca 0.27261, Cl 0.48228 | same | [PubChem: calcium chloride dihydrate](https://pubchem.ncbi.nlm.nih.gov/compound/Calcium-chloride-dihydrate) [unverified] |
| Calcium chloride, anhydrous | CaCl₂ | 110.986 | Ca 0.36113, Cl 0.63887 | same | [PubChem: calcium chloride](https://pubchem.ncbi.nlm.nih.gov/compound/Calcium-chloride) [unverified] |
| Epsom salt | MgSO₄·7H₂O | 246.499 | Mg 0.09862, SO₄ 0.38968 | same | [PubChem: magnesium sulfate heptahydrate](https://pubchem.ncbi.nlm.nih.gov/compound/Magnesium-sulfate-heptahydrate) [unverified] |
| Canning salt | NaCl | 58.443 | Na 0.39337, Cl 0.60663 | same (stoichiometry only, no snapshot uses it) | [PubChem: sodium chloride](https://pubchem.ncbi.nlm.nih.gov/compound/Sodium-chloride) [unverified] |
| Baking soda | NaHCO₃ | 84.008 | Na 0.27366, alkalinity 0.59536 (HCO₃ ÷ 1.22) | **Na 0.2737, alkalinity 0.58917** (calibrated) | [PubChem: sodium bicarbonate](https://pubchem.ncbi.nlm.nih.gov/compound/Sodium-bicarbonate) [unverified] |
| Slaked lime | Ca(OH)₂ | 74.098 | Ca 0.54091, alkalinity 1.35064 (2 × 50.04 ÷ M) | same (stoichiometry only, only the unexplained `lactic88_2_1` round contains lime) | [PubChem: calcium hydroxide](https://pubchem.ncbi.nlm.nih.gov/compound/Calcium-hydroxide) [unverified] |

**Calibrated values.** Grainfather is the oracle (see `wiki/decisions/grainfather-as-oracle.md`). Two of its stored results differ from stoichiometry, so the engine uses fractions fitted to its stored outputs, not copied data:
- Gypsum sulfate 0.5557 (stoichiometry 0.5579, 0.4 % lower) and baking soda alkalinity 0.58917 (stoichiometry 0.59536, 1.0 % lower). Source snapshots: the `water_calculator.rangeMeter` values of recipes 1224172, 1241062, 1246211, 1253589, 1253600, 1263627, 1263645 and 1289903 (mash and sparge) in `fixtures/gf-user-recipes.json`. Per-target fits scatter within ±0.0001 for gypsum sulfate and ±0.0001 for baking soda alkalinity (rounding noise of the stored 2-decimal values).
- Baking soda sodium 0.2737 (stoichiometry 0.27366, 0.015 % lower). Source: `unsaved_readings` in `fixtures/gf-probe-water.json`, where 30 g and 20 g doses separate the two.
- The cause of the 0.4 % and 1.0 % gaps is not known. Recipe 1285904 is excluded (stale snapshot).

---

## 7. Summary tolerance table

| Quantity | Tolerance (vs Grainfather fixture) | Why |
|---|---|---|
| OG, pre-boil gravity | ±0.001 SG | Foundations §4.2 target |
| FG estimate | ±0.002 SG | Attenuation model is approximate everywhere |
| ABV | ±0.1 % (±0.05 % for pure arithmetic) | Display precision |
| IBU (Tinseth/Rager) | ±1 IBU or ±3 % | Foundations target; rounding of AA |
| IBU (mIBU, whirlpool-heavy) | ±2 IBU or ±5 % (pilot) | Implementation undocumented |
| Colour | ±1 EBC (<40 EBC), ±3 % above | Foundations target |
| Volumes | ±0.1 L | Display precision |
| Strike temperature | ±0.5 °C | Display precision |
| Priming sugar | ±1 g / 20 L | Display precision |
| Refractometer FG | ±0.001 SG | Formula arithmetic |

---

## 8. Open questions for the user

1. **Efficiency:** does your Grainfather recipe editor show "brewhouse efficiency" or "mash efficiency" as the input, and what value do you use on your system?
2. **IBU method:** which IBU method are your recipes set to: mIBU (Grainfather's default) or Tinseth? If mIBU, parity needs either an mIBU port (licence check) or a wider tolerance at pilot.
3. **Equipment:** which Grainfather unit (G30, G30³, G40, G70) and which voltage? This sets evaporation (3 vs 2 L/h) and dead space.
4. **Whirlpool habits:** do you use whirlpool/hop-stand additions often? If yes, whirlpool fixtures move to the top of the list.
5. **Shrinkage:** keep Grainfather's "no shrinkage" behaviour for the G30 preset, and default a 4 % shrinkage for other equipment? (Recommendation: yes.)
6. **Strike temperature:** does Grainfather show you a strike temperature at all for your unit? If not, it is a Krausenbrew-only number and the oracle becomes Palmer, not Grainfather.
