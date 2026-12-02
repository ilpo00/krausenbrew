---
type: decision
status: stable
updated: 2026-12-02
sources: [phase-2-research]
tags: [calc-engine, water-chemistry, deviation]
---

# Water acids use correct per-acid constants, not Grainfather's

Krausenbrew calculates each acid addition with that acid's own normality and anion weight. It does **not** reproduce a Grainfather behaviour where changing the acid type keeps the previous acid's constants. This is a deliberate, recorded deviation under [[grainfather-as-oracle]].

## What Grainfather does
Seen in golden-fixture probes on 2026-11-21 (`docs/phase-2/fixtures/README.md`, "Water acids and dilution"):
- In the water calculator, switching the acid type (for example lactic → sulfuric) and its strength keeps the **previous acid's normality and anion weight**. These were lactic 88 % values: 11.78 N and 89 mg/mEq.
- Results are then calculated with those values. A 10 % sulfuric addition therefore removes alkalinity as if it were 11.78 N. It also adds sulfate at 89 mg per mEq (lactate) instead of about 48 (sulfate). The same happens with hydrochloric (chloride) and phosphoric.

## Decision
The user decided on 2026-11-21: **use chemically correct constants per acid and strength.**
- Alkalinity removed = 50 × mL × N / L, and the anion added (sulfate or chloride) = anion mg/mEq × mL × N / L. This is the same arithmetic Grainfather uses; only the constants differ.
- Normality and anion weight come from a published, citable source for each acid at each offered strength. Each must be listed with its source in `docs/phase-2/formula-catalogue.md` before the engine uses it.

## Why
- The calc engine has to be trustworthy (see [[calc-engine-owns-the-numbers]]). Copying a known bug would show wrong sulfate and chloride figures, overstating sulfate by about 85 %, just to agree with Grainfather.
- The bug depends on the order of UI actions, so it isn't even a stable target to match.

## Consequences
- Fixtures `sulfuric10`, `hydrochloric10` and `phosphoric10` in `gf-probe-water.json` are **expected to differ** from Krausenbrew. Tests assert Krausenbrew's own values for these; Grainfather's stored values are kept only as evidence.
- Lactic acid at 88 %, the case where Grainfather's constants are consistent, stays an exact-parity fixture.
- The UI may want a note when importing a Grainfather recipe whose water snapshot used an acid other than lactic: the numbers will differ, and this is why.
- The constants are sourced (2026-12-02) in `docs/phase-2/formula-catalogue.md` §6.1, from published density tables and a supplier specification:
  - lactic 88 %: 11.78 N;
  - lactic 80 %: 10.52 N;
  - phosphoric 10 %: 1.075 N;
  - sulfuric 10 %: 2.174 N, sulfate 48.03 mg/mEq;
  - hydrochloric 10 %: 2.873 N, chloride 35.45 mg/mEq.
- Lactic 88 % uses a density of 1.206, a point inside the supplier's 1.19–1.21 range that matches Grainfather's stored normality to 2e-5 relative. Other acid strengths need their own cited density row.
