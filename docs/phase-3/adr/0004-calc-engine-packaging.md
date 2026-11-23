# ADR 0004: Calc-engine packaging: a pure TypeScript workspace package, run in the browser

- **Status:** accepted (2026-11-23)
- **Date:** 2026-11-22
- **Issue:** #23 (M2 · Design sprint); consumers #7, #8, #13, #14, #15, #16, #17
- **Builds on:** invariant 1 ([[calc-engine-owns-the-numbers]]), foundations §4.3, platform analysis N1

## Context

Every number Krausenbrew shows comes from deterministic, tested code. Phase 2 proved the formulas against Grainfather: 43/43 user recipes and all probe fixtures match (formula catalogue, fixtures README). What remains is packaging: where the engine lives, what its API looks like, how the app imports it, how the golden fixtures test it, and where it runs.

Requirements from the issues:
- #7: no UI, network or database dependency; 43/43 golden fixtures; every export names its formula and source.
- #13: numbers update **without waiting on the network**; no brewing arithmetic outside the package.
- #14: substitution shows before/after, and hop swaps can preserve the IBU contribution.
- Clean-room rule ([[grainfather-as-oracle]]): formulas come from the formula catalogue's published sources. The local `docs/phase-2/grainfather-engine.md` is never read or copied into code.

## Options considered

| Option | For | Against |
|---|---|---|
| **A. Workspace package `packages/brew-calc`, TypeScript source, consumed by the app via `transpilePackages`, run in the browser** | One repo, one PR for engine + UI changes; no publish step; zero latency; works with the network down; reusable unchanged by a server function, a Capacitor bundle or React Native later (N1) | Engine code ships to the client (it's public anyway: the formulas are published); a heavy calculation would block the main thread |
| B. Same package, but compiled to `dist/` with its own build | Clean consumer contract | A build step to keep in sync for no benefit while there is one consumer |
| C. Published npm package in its own repo | Hard boundary | Versioning and release overhead for one developer; cross-repo PRs for every formula fix |
| D. Server-side calculation (API route) | One place to compute | Violates #13 (network wait); the whole UX premise is instant recalculation |

## Recommendation

**Option A.**

### Package shape

```
packages/brew-calc/
  package.json        # "dependencies": {} — must stay empty (#7 AC)
  src/
    index.ts          # the public API, nothing else is importable
    types.ts          # engine input/output types (recipe, equipment, water, results)
    units.ts          # all unit conversions (SG↔°P, EBC↔SRM↔°L, kg↔lb, L↔gal, °C↔°F)
    gravity.ts, bitterness.ts, colour.ts, volumes.ts, water.ts, substitution.ts, …
  test/
    golden/           # golden-fixture suites
    adapters/         # Grainfather fixture JSON → engine input types (test-only)
    unit/
```

- **Zero runtime dependencies**, no DOM, Node or `fetch` APIs. Enforced by a test that reads `package.json` and an ESLint `no-restricted-globals`/`no-restricted-imports` rule scoped to the package.
- **Types are the engine's own**, not database rows and not Grainfather's JSON. The recipe document `body` in [ADR 0002](0002-data-model.md) **is** the engine's input type (plus ids and metadata), so the editor passes it straight in. The Grainfather fixture adapter lives under `test/` and never ships.
- **Units:** canonical metric internally (formula catalogue §0); conversions live in `units.ts` and are tested like any formula. Display formatting (how many decimals) is UI; rounding that changes a result (for example volumes rounded to 2 decimals before the ion calculation, #8) is engine.
- **Every exported function** has a doc comment naming the formula and its published source, with a link to the formula catalogue section (#7 AC).
- **Version:** the package's semver is exported as `ENGINE_VERSION`. Any change to any output bumps it; batches store it with their snapshot ([ADR 0002](0002-data-model.md)).

### Public API (outline, final names in #7's spec)

| Function | Returns |
|---|---|
| `calculateRecipe(recipe, equipment, options)` | OG, pre-boil gravity, FG, ABV, IBU (total and per hop), colour EBC/SRM, BU:GU, all volumes (strike, mash, sparge, pre-boil, post-boil, into fermenter), strike temperature, style fit against given ranges. Full precision, plus a list of warnings (for example "no yeast: FG not estimated") |
| `calculateWater(source, salts, volumes)` | Mash and sparge ion profiles, residual alkalinity, SO₄:Cl. No acid input in v1 (#8) |
| `compareRecipes(before, after, equipment)` | The deltas used by substitution (#14) |
| `matchHopIbu(original, replacement, context)` | The replacement amount that keeps the original addition's IBU (#14) |
| `brewDaySteps(snapshot)` | Ordered checklist steps with engine-computed amounts (#17) |
| `shoppingList(recipe, equipment)` | Amounts per ingredient and salt for this batch (#16) |

`options` carries the calculation preferences (IBU method, FG mash-temperature adjustment) with the fixture account's settings as defaults (Tinseth, FG adjustment on).

### Golden-fixture tests

- Vitest suites read the fixtures **in place** from `docs/phase-2/fixtures/` (one copy, already documented there), convert them with the test adapter, and compare against the stored values using the tolerance table in formula catalogue §7, encoded once in `test/golden/tolerances.ts`.
- Suites: `gf-user-recipes` (43/43, against the live-engine values where `live-engine-overrides.json` applies), the probe files (IBU methods, mIBU, chillers, options), and water (8/9 snapshots, the stale one excluded with a reason in the test, #8).
- Recorded deviations ([[water-acid-constants]]) are asserted as deviations: the test checks that we differ from the fixture in the documented way, so an accidental "fix" towards Grainfather's bug fails.
- The suite prints a summary line per file (`43/43 within tolerance`) for #7's AC and for pilot metric S1. It runs in `npm test`, with no secrets.
- A new pilot stop condition (pilot §4: a number out of tolerance) becomes a new fixture plus a failing test before the fix.

### How the app uses it

- The app imports only from `@krausenbrew/brew-calc` (the package's `exports` map exposes `index.ts`); Next.js compiles it via `transpilePackages`; Vitest runs the source directly. No build step, no `dist/`.
- **Runs in the browser, synchronously, on every committed edit**, from the same in-memory recipe document the outbox persists ([ADR 0005](0005-persistence-never-lose-an-edit.md)). Results are derived state, never stored on the recipe.
- **Performance budget:** `calculateRecipe` on the largest fixture recipe under **5 ms** on a mid-range laptop (median of 100 runs, checked by a benchmark test with a generous CI margin). mIBU's numerical integration is the heaviest path. A Web Worker is added only if the budget is broken; the API stays synchronous-pure so moving it is mechanical.
- **No brewing arithmetic outside the package** (#13 AC). Mechanical enforcement is partial: code review plus a lint rule that flags numeric literals known to be brewing constants (e.g. `131.25`, `1.4922`, `1.3546`) outside the package. Honest limit: no grep can prove the absence of arithmetic; the review checklist carries the rest.
- Server-side use in v1: none. If a server ever needs numbers (v2 AI validator, [ADR 0006](0006-ai-pipeline-deferred.md)), it imports the same package.

### Determinism

The engine returns full-precision doubles. `+ − × ÷` and `sqrt` are deterministic across JS engines; `Math.exp`, `Math.pow` and `Math.log` may differ in the last bit between browsers. Every tolerance in §7 is many orders of magnitude above that, and the batch snapshot stores the computed values so a past batch never changes on re-render.

## Consequences

- Positive: the engine is the most tested and most portable code in the repo; recalculation is instant and offline; one PR changes a formula, its fixture and its UI together.
- Negative: tests reach outside the package root into `docs/phase-2/fixtures/`. Accepted to keep one copy of the fixtures; if the package ever leaves the repo, the fixtures move with it.
- Negative: the "no arithmetic outside the engine" rule depends partly on review. The lint rule catches the common slips.
- The repo becomes a small npm-workspaces monorepo (app at root, `packages/brew-calc`, `packages/catalog`). That is the "monorepo only if brew-calc earns it" condition in foundations §5, met.

## Related

[ADR 0001](0001-stack.md) · [ADR 0002](0002-data-model.md) · [ADR 0005](0005-persistence-never-lose-an-edit.md) · `docs/phase-2/formula-catalogue.md` §0, §7 · `docs/phase-2/fixtures/README.md` · [[calc-engine-owns-the-numbers]] · [[grainfather-as-oracle]] · [[water-acid-constants]]
