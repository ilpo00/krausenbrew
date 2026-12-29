# Warnings

`recipeWarnings` in `lib/recipe/warnings.ts` flags settings that are unlikely to be what the brewer meant. A warning never blocks: saving, Brew this and the numbers are unaffected. The list shows under Numbers in the editor and above Brew this in the reading view; a hop line's own warnings also show on that line. The workbench, the equipment page and brew day show none.

| Warns when | Limit |
|---|---|
| Boil is short or long | under 30, over 150 min |
| A boil hop or boil addition is timed longer than the boil | |
| Whirlpool temperature | under 60, over 100 °C |
| No mash step in the conversion range | 60 to 72 °C |
| A single-step mash is short | under 30 min |
| Primary is hot, cold or short | over 30 °C (not for kveik), under 7 °C, under 4 days |
| Roasted malt share of mashed grain (350 EBC or darker malt, 200 °L) | over 20 % |
| Dry hop | over 20 g/L |
| Water salts, mash and sparge together | over 1 g/L |
| Batch size against the equipment's | over 1.2 times |
| Pre-boil volume, or mash water, against the largest pre-boil volume set on the equipment | above it; off when the field is empty. Grain displacement in the mash is not counted |
| Sparge volume | below zero |
| Bitterness, original gravity | over 120 IBU, over 1.100 |

The limits are rules of thumb set by the author, not sourced figures. They live in `WARN` in the same file. `lib/recipe/warnings.test.ts` checks that no starter recipe raises one.
