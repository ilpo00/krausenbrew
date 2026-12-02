# Design direction (v1)

> M2 workstream 2, issue #20. **Decided 2026-12-02: C · Malt & hop, refined.** Visual comparison: `docs/m2/design/directions.html` (serve `docs/m2` and open `/design/directions.html`).

## Fixed for every direction

- Layout comes from the wireframes (`docs/m2/wireframes/`); the direction changes only the look.
- Grainfather's clarity kept: one numbers panel, labelled values, no decoration around numbers.
- Numbers use tabular figures everywhere.
- Colour roles: **one accent** for actions; **amber only for out-of-range**; **green only for saved/synced**. No colour carries meaning alone (a ▲ or text goes with amber).
- Warnings are subtle: never a modal, never a blocking error.
- Brew-day current step readable at arm's length (≥ 18 px heading).
- Light and dark from day one; text passes WCAG AA (checked by script when the tokens file lands).

## Alternatives

| | A · Brewer's ledger | B · Instrument panel | C · Malt & hop |
|---|---|---|---|
| Feel | Brewing notebook, warm paper | Precise instrument, calm | Friendly hobby tool |
| Type | Serif headings, sans body, mono numbers | Sans throughout, mono numbers | Rounded humanist sans |
| Accent | Copper | Blue | Hop green, malt-gold ranges |
| Shape | 4 px radius, ruled | 6 px radius, crisp | 12 px radius, soft |
| Strength | Most distinctive, personal | Reads as trustworthy; best dark mode | Most approachable for friends later |
| Risk | Old-fashioned if overdone | Generic dashboard if details slip | Less "trust me with your numbers" |

**Coordinator's recommendation: B**, optionally with A's serif for headings. The top product risk is miscalculation and the core promise is trustworthy calculations; B looks like an instrument.

## Pick (the user, 2026-12-02)

**C · Malt & hop, with the rounding toned down.** In the user's words: tone down the roundness, keep input fields almost square, and the tone should be friendly and easygoing. (The coordinator had recommended B; the user chose C.)

| Token | Value | Why |
|---|---|---|
| `--radius-input` | 3 px | Input fields almost square: they read as fields, not buttons |
| `--radius-button` | 6 px | Soft but not pill |
| `--radius-card` | 8 px | Down from C's 12 px |
| `--radius-chip` | pill | Status chips only (Saved, style) |
| `--line-strong` | darker field border | Inputs need 3:1 against their background (WCAG 1.4.11) |
| Accent | hop green `#46702a` / dark `#9cc76a` | Actions only |
| Ranges | malt gold | Style-range bars |
| `--warn` | amber | Out of range, nothing else |
| Type | Nunito Sans (OFL), tabular figures for numbers | Friendly humanist sans, less round than Nunito |

Tokens: `app/tokens.css` (light, dark via `prefers-color-scheme`, and `data-theme` override). Imported by the app layout in the first UI issue, after #28 lands. Contrast check: `node scripts/check-contrast.mjs` (48 pairs, WCAG AA).

## Voice: friendly and easygoing

- Talk like a brewing friend: plain words, second person, short sentences. "Your edits are safe on this computer", not "Local persistence active".
- Warnings are relaxed and specific: "A touch pale for a Weissbier", "Colour's on the low side for 10A". Never alarming, never blocking.
- Numbers are never joked about: the value and unit stay exact and plain.
- No exclamation marks in system messages; one is fine in "Brew day done!".
- Empty states invite, they don't instruct: "No recipes yet. Type in one you found."
- Errors say what happened and what to do next, without blame: "Couldn't reach the server. Your edits are kept here and will sync."
