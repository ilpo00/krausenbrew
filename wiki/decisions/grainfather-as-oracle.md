---
type: decision
status: stable
updated: 2026-11-17
sources: [foundations-md, phase-2-research]
tags: [calc-engine, testing, data]
---

# Grainfather is the calibration oracle, not a data source

The calc engine is proven correct by **golden fixtures**: the user's own Grainfather recipes plus the numbers Grainfather displays for them, and the engine must match within tolerance. Grainfather's ingredient database is never copied.

## Why
- The user trusts Grainfather's calculations. "Parity with the incumbent, proven by tests" is both the quality bar and the strongest portfolio evidence.
- Copying a vendor's database is a licence and ethics problem. Ingredient data comes from maltster, hop and yeast-lab sources with verified terms.

## Consequences
- Deviations from Grainfather are allowed only as recorded decisions (e.g. a Grainfather arithmetic slip the engine deliberately doesn't reproduce). First one: [[water-acid-constants]].
- Known risk: Grainfather may default to an mIBU method, not Tinseth. That affects IBU tolerance. See [[phase-2-research]].
- Fixture format, tolerances and the probe-recipe plan: `docs/phase-2/golden-fixtures-plan.md`.

## Clean-room rule (settled 2026-11-17)
In phase 2 a research session read Grainfather's public JS bundle and reproduced their stored values to ~1e-13. The user decided that this reconstruction (`docs/phase-2/grainfather-engine.md`) **stays local only and never enters the repo**.
- It may be used to learn *which* published formulas and settings Grainfather applies (e.g. the user's account uses Tinseth, not mIBU).
- Krausenbrew's engine is written from public sources (Palmer, Tinseth, Morey, ...). No code, constants or structure is copied from Grainfather's bundle.
- Parity is proven only by golden fixtures from the user's own recipes.

Why: Grainfather's terms may forbid reverse engineering, and a public portfolio repo has to be clean-room by construction.

Related: [[calc-engine-owns-the-numbers]].
