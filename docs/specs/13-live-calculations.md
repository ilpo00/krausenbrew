# #13 Live calculations and style fit in the recipe editor

> Issue #13 · M3 · area:recipe · size:m · Status: **high-level**

## Summary
- The editor shows OG, pre-boil gravity, FG, ABV, IBU, colour (EBC), mash/sparge/pre-boil volumes and strike temperature, recalculated on every keystroke, in the browser.
- Values outside the selected BJCP style's ranges are marked.
- Every number comes from the calc-engine package; the UI only formats.
- FG is labelled an estimate (foundations §4.1).

## Purpose
Capability #4 and job #3 ("trust every number"). The numbers are always in view, so the brewer never needs a cross-check (S1, S4).

## Behaviour
- The engine runs **client-side** on the in-memory recipe and the profile. No server round-trip, so it works offline.
- Display precision is fixed per quantity: SG 3 dp, IBU 0 dp, EBC 0 dp, ABV 1 dp, L 1 dp, °C 1 dp (consistent with catalogue §7). EBC first, SRM optional.
- Style fit: the style's OG, FG, ABV, IBU and colour ranges (#11 / `standards.md`); each value is in range, low or high.

## Data touched
None written. Reads the recipe (#12), the profile (#10) and the style (#11).

## Dependencies
#7 (engine), #12 (editor state), #11 (styles), #10.

## Acceptance criteria
1. Every number shown comes from the calc-engine package. Verify: (a) an ESLint rule bans brewing constants and formula operations outside the package (e.g. the literals `131.25`, `1.4922`, `0.000125`, `1.65`, `4.15`) and fails CI on a hit; (b) a code search finds no import of a local `calc`/`math` helper in UI components. *(sharpened: "code search" made mechanical)*
2. Numbers update without waiting on the network. Verify: an e2e test blocks the network, changes a hop amount, and asserts the IBU changes within 200 ms.
3. Values outside the selected style's range are marked. Verify: an e2e test loads a fixture recipe with a known out-of-range value and asserts the marker's accessible name.
4. Each displayed number equals the engine output for the fixture recipe, at display precision. Verify: an e2e test for 3 fixture recipes. *(added; pilot S1 in the UI)*
5. FG is labelled as an estimate. Verify: the e2e test asserts the label text. *(added)*

## Left to M2
Where and how the numbers sit (sticky panel, header bar), how style fit is visualised (bars, badges), the units toggle, and what the 200 ms update feels like.

## Open questions
1. Is 200 ms the right "immediate"? It's a test threshold, not a design target.
2. Should pre-boil gravity and strike temperature be shown in the editor, or only on the brew-day checklist (#17)? M2 decides.
