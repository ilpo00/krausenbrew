---
type: decision
status: stable
updated: 2026-11-23
sources: [phase-2-research, foundations-md]
tags: [calc-engine, packaging, testing, golden-fixtures, v1]
---

# Calc engine packaging: `packages/brew-calc`, zero dependencies, runs in the browser

The engine is an npm workspace package, `packages/brew-calc`, with no runtime dependencies, compiled by Next (`transpilePackages`) with no build step, and run synchronously in the browser on every edit. Full record: `docs/phase-3/adr/0004-calc-engine-packaging.md`. This settles the packaging question left open in [[calc-engine-owns-the-numbers]].

## Decision (accepted 2026-11-23)
- **Workspace package, TS source.** Rejected: a separate build to `dist/` (no benefit with one consumer), a published package in its own repo (release overhead), server-side calculation (breaks "numbers update without waiting on the network", #13).
- **Zero runtime dependencies**, no DOM, Node or `fetch`. Enforced by a test on `package.json` and lint rules scoped to the package.
- **The engine's own types.** The recipe document body in [[v1-data-model]] is the engine's input type. The Grainfather fixture adapter lives under `test/` and never ships ([[grainfather-as-oracle]]).
- Canonical metric units internally; conversions in `units.ts`, tested like formulas.
- Every export's doc comment names its formula and published source (#7).
- `ENGINE_VERSION` is exported; any output change bumps it; batches store it.
- API outline: `calculateRecipe`, `calculateWater`, `compareRecipes`, `matchHopIbu`, `brewDaySteps`, `shoppingList`. Final names in #7's spec.

## Golden fixtures
- Vitest reads fixtures **in place** from `docs/phase-2/fixtures/`, using the tolerance table in formula catalogue §7.
- Suites: 43/43 user recipes, the probe files, water (8/9, the stale one excluded with a reason).
- Recorded deviations ([[water-acid-constants]]) are asserted as deviations, so an accidental "fix" towards Grainfather's bug fails.
- Runs in `npm test`, no secrets. A pilot number out of tolerance becomes a fixture and a failing test before the fix.

## Runtime
- Budget: `calculateRecipe` under **5 ms** on the largest fixture recipe. A Web Worker only if broken; the API stays synchronous and pure so the move is mechanical.
- Results are derived state, never stored on the recipe.
- **No brewing arithmetic outside the package** (#13): a lint rule on known brewing constants plus review. No tool can prove the absence of arithmetic.

## Consequences
- Tests reach outside the package into `docs/phase-2/fixtures/` to keep one copy.
- The repo becomes a small npm-workspaces monorepo, the foundations §5 condition met.
- Any future server use (the v2 AI validator, [[ai-pipeline-deferred]]) imports the same package.

Related: [[v1-stack]], [[phase-2-research]].
