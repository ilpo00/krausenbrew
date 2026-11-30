# #16 Shopping list for the batch

> Issue #16 · M3 · area:recipe · size:s · Status: **high-level**

## Summary
- A list of every fermentable, hop, yeast, misc item and salt in the recipe, with amounts for this batch, which can be copied to the clipboard and printed.
- "Purchasable units" in the issue isn't defined, so it isn't agent-verifiable. This spec defines it (criterion 1).
- No store catalogue or stock (licence check first; roadmap §3).

## Purpose
Capability #7: buy from the list (pilot §1, "buy from the shopping list").

## Behaviour
- Group by type: fermentables, hops, yeast, misc, water salts (from #15, when present).
- Amounts are the recipe's amounts for this batch (no rounding up to package sizes in v1), in fixed units: fermentables in kg to 2 dp (g below 1 kg), hops in g to 0 dp, salts in g to 1 dp, yeast as a count of packs (1 per line unless the recipe says otherwise), misc in the recipe's unit.
- The same ingredient on several lines (e.g. one hop at three times) is **summed** into one row.
- Copy produces plain text, one row per line. Print produces a clean print stylesheet.

## Data touched
None written. Reads the recipe (#12) and salts (#15).

## Dependencies
#12; #15 for salts (the list works without it).

## Acceptance criteria
1. The list contains every ingredient and salt with amounts in the units defined above. Verify: an e2e test against a fixture recipe compares rows with a list computed from the fixture. *(sharpened: units defined)*
2. The same ingredient used on several lines appears once, with the summed amount. Verify: a unit test. *(added)*
3. Copy to clipboard and print view work. Verify: an e2e test reads the clipboard text and asserts the rows; a print-media emulation snapshot shows the list and no app chrome.

## Left to M2
Where the list lives (its own page or a recipe tab), and its print layout.

## Open questions
1. Round up to purchasable package sizes (e.g. hops in 50 g or 100 g packs)? That needs per-shop data, so it's out of v1 unless the user wants a manual "pack size" field.
