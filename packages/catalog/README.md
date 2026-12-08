# Catalogue

Generic fermentables, hops and yeasts as JSON in `data/`, read through `src/index.ts`.

`data/starters.json` holds starter recipes as inputs only (catalogue ids, amounts, hop use and time, mash temperature), checked by `starterProblems` in `src/starters.ts`; no computed number is stored in it.

## Provenance

The values in `data/` were written by the project author from general brewing knowledge of typical ranges (the kind printed in homebrewing textbooks and on packs). They were not copied from, or checked against, a specific cited page, and no supplier, Grainfather, Brewtarget, brewerwall or BJCP data was used. Every row therefore carries `verified: false`, and its `basis` says so.

- Hop alpha acid and yeast attenuation are mid-points of typical ranges; yeast rows are generic strain families, not products.
- Treat every value as a convenient default. Brewers should use the values printed on their own bag, pack or spec sheet.
- A row may be flagged `verified: true` only after someone reads a named page or table and records exactly where in `basis`, with `source_url` pointing at that page (not a homepage) and `retrieved_at` set to the day it was read.
- Every data file needs a row in `docs/phase-2/ingredient-data-sources.md` section 8; the status is `verified` only when all its rows are `verified: true`, otherwise `authored-unverified`.
