---
type: decision
status: stable
updated: 2026-11-17
sources: [foundations-md, phase-2-research]
tags: [calc-engine, ai, architecture]
---

# The calc engine owns every number

Every brewing number the app shows (OG, FG, ABV, IBU, colour, water volumes, strike temperature, carbonation) is computed by a deterministic, tested calc engine. An LLM never produces one.

## Why
- Brewers notice a wrong number on their first brew. A wrong IBU makes the app worse than Grainfather, whatever the UX.
- liesi showed that LLM output in a filled schema is mostly arithmetic, and code checks arithmetic with certainty, instantly, for free.

## Consequences
- The engine is a pure TypeScript package: no I/O, explicit units (metric first), testable offline in a fresh clone.
- AI recipe generation (roadmap) works as: the LLM proposes ingredients and process → the engine computes the numbers → a validator checks them against style ranges → at most one regeneration.
- Every formula has a named source and a test oracle. See [[grainfather-as-oracle]] and the formula catalogue in [[phase-2-research]].

Status: settled 2026-11-17 (foundations §4.3). Packaging was decided in phase 3: [[calc-engine-package]] (2026-11-23). The v2 AI pipeline keeps this invariant: [[ai-pipeline-deferred]].
