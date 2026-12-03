---
type: decision
status: stable
updated: 2026-12-02
sources: [m1-plan]
tags: [design, tokens, voice, accessibility, v1]
---

# Design direction: Malt & hop, refined; friendly and easygoing

v1 looks and sounds friendly and easygoing: warm cream ground, hop-green accent, malt-gold style ranges, a humanist sans with tabular numbers, and **toned-down rounding with almost-square input fields**. Full record and alternatives: `docs/m2/design-direction.md`; visual comparison: `docs/m2/design/directions.html`.

## Decision (the user, 2026-12-02)
- Direction C ("Malt & hop") chosen over A (Brewer's ledger) and B (Instrument panel, the coordinator's recommendation).
- Radii: inputs 3 px, buttons 6 px, cards 8 px, chips pill.
- Colour roles fixed: one accent for actions, amber only for out-of-range, green only for saved/synced; colour never carries meaning alone.
- Tokens live in `app/tokens.css`; every text pair passes WCAG AA, proven by `node scripts/check-contrast.mjs`.
- Voice: plain, second person, relaxed warnings, exact numbers.

## Consequences
- `reviewer-ui` checks UI work against these tokens; new colours or radii need a change here first.
- Trust has to come from the numbers' correctness and clarity (golden fixtures, [[calc-engine-owns-the-numbers]]), not from a clinical look.

Related: [[v1-desktop-first]], [[proof-over-comments]].
