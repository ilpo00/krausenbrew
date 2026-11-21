---
type: decision
status: stable
updated: 2026-11-21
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
- Open: the per-acid normality and anion constants still need sourcing. This is a phase 2 follow-up.
