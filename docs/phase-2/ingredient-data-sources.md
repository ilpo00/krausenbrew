# Phase 2 · Ingredient data sources

> Status: **research draft** · 2026-11-17 · Owner: phase-2 research session · §8 (bundled datasets) added 2026-12-04 with the generic catalogue (#11); its values are `authored-unverified`
> Question: where can Krausenbrew get malt, hop and yeast data, which fields does each source give, in what format, and **may we reuse it**?
> Every licence/terms row below was read on the source's own site on 2026-11-17 unless marked otherwise. Nothing here is legal advice; the coordinating session should treat the "reuse" column as a risk rating, not a clearance.

---

## 1. Summary

**No supplier publishes its ingredient data under an open licence.** Every maltster, hop merchant and yeast lab checked either reserves all rights or says nothing. Several say outright that reproduction needs written permission, and Wyeast explicitly bans data mining. The open-source app databases are GPL-3 software repositories whose data provenance is partly unlicensed.

What remains possible:

- **Facts** (a malt's extract %, a hop's alpha range, a yeast's attenuation range) are generally not protected by copyright as such. The *selection and arrangement* of a compilation can be, and in the EU (the user is in Finland) the **sui generis database right** protects against extracting a substantial part of a database ([Directive 96/9/EC](https://eur-lex.europa.eu/eli/dir/1996/9/oj), not re-read this session). US law: facts are not copyrightable, compilations only for original selection/arrangement (*Feist v. Rural*, 499 U.S. 340 (1991), [justia](https://supreme.justia.com/cases/federal/us/499/340/), not re-read this session).
- So: **hand-curate a small catalogue of facts with per-field provenance, ask the key suppliers for permission, and let users add their own ingredients.** Do not bulk-scrape anyone, and do not copy Grainfather's database (foundations §4.2).

---

## 2. Malts

Typical spec-sheet fields across maltsters: moisture %, extract (fine grind, dry basis and/or "as is") %, fine/coarse difference, colour (EBC, sometimes °L), wort colour after boil, total protein %, soluble nitrogen / Kolbach index, diastatic power (WK or °L), friability, β-glucan, viscosity, pH, recommended usage %. Format: per-product **PDF spec sheets**, sometimes HTML product pages. Values are "typical" and vary by crop year; Weyermann sheets state that values are subject to harvest-specific variation ([example sheet via reseller](https://charlesfaram.com/ca/wp-content/uploads/2023/01/Weyermann®-Premium-Pilsner-Malt_Specification.pdf), search excerpt).

| Source | Fields / format | Licence or terms (verified on source) | Reuse risk |
|---|---|---|---|
| **Viking Malt** (Nordic; priority for Finnish users) | PDF spec sheets: moisture, extract, colour EBC; analysis per EBC Analytica (search excerpts of sheets hosted by resellers, e.g. [Golden Ale](https://cervezacasera.com.mx/wp-content/uploads/2025/05/VIKING-GOLDEN-ALE-MALT.pdf)). Official download location on vikingmalt.com not found; site links certificates instead ([vikingmalt.com](https://www.vikingmalt.com/)). | **No terms of use page found.** Site footer links only a [privacy policy](https://vikingmalt.com/privacy-policy/). No licence → default copyright, no permission granted. | Medium. Facts usable with care; ask permission (they benefit from accurate data in a Nordic app). |
| **Weyermann** | PDF spec sheet per malt; very complete (moisture, extract, colour, protein, Kolbach, viscosity, friability, glassiness, pH). | [Legal notice](https://www.weyermann.de/en-gb/legal-notice/): "any copying, distribution, storage, transmission, reproduction or forwarding of any content, either in part or in its entirety, without the written permission of the Weyermann Malting Company, is expressly prohibited." | High for sheets/text; facts only with permission or as user-entered data. |
| **Simpsons Malt** | Product pages and spec PDFs (not opened this session). | Footer links "[Website Terms of Use](https://www.simpsonsmalt.co.uk/website-terms-of-use/)", but the page rendered **no body text** on 2026-11-17 (only navigation and "© 2026 Simpsons Malt"). Terms **unverified**. | Unknown → treat as all rights reserved; re-check or ask. |
| **Crisp Malt** | Product pages, spec PDFs (not opened). | Site links only [conditions of sale](https://6508514.fs1.hubspotusercontent-na1.net/hubfs/6508514/Standard%20Conditions%20of%20Sale%20(Anglia%202025).pdf) and grain-purchase terms ([crispmalt.com](https://crispmalt.com/)). **No website terms of use found.** | Default copyright; ask. |
| **Castle Malting** | Product pages with spec PDFs (not opened). | Site links only sales T&Cs ([CGV 2024](https://www.castlemalting.com/Publications/Documents/Conditions_Generales_de_Ventes_MALTERIE_DU_CHATEAU_2024_EN.pdf)) and "Pay Now" terms ([castlemalting.com](https://www.castlemalting.com/)). **No website terms of use found.** | Default copyright; ask. |
| **Dingemans** | Product pages / spec PDFs (not opened). | [Terms and conditions](https://www.dingemansmout.be/terms-and-conditions) §3.1: "No portion of this Website ... may be used in any manner, or for any purpose, without Dingemans Mout's express written permission". | High; permission needed. |

---

## 3. Hops

Typical fields: alpha acids range %, beta acids range %, cohumulone % of alpha, total oil mL/100 g, oil breakdown (myrcene, humulene, caryophyllene, farnesene, linalool, geraniol…), aroma descriptors, purpose (bittering/aroma/dual), origin, storage index (HSI), substitutes, trademark owner. Format: HTML variety pages, PDF variety guides; analytical data per ASBC methods (YCH 2013 guide, [Scribd copy](https://www.scribd.com/doc/238329919/Hop-Varietal-Guide-2013), search excerpt).

**Important for the engine:** alpha acid on a variety page is a *range*. The value that drives IBU is the **lot's** alpha acid printed on the package. The data model needs both: variety typical range (catalogue) and lot value (inventory / recipe line).

| Source | Fields / format | Licence or terms (verified on source) | Reuse risk |
|---|---|---|---|
| **Yakima Chief Hops** | Variety pages ([all varieties](https://www.yakimachief.com/commercial/hop-varieties.html/view-all-varieties)), PDF guides. | [Terms and Conditions](https://www.yakimachief.com/terms-and-conditions): "All Yakima Chief Hops Content included on the Site, such as text, graphics ... **data compilations**, and software, is the property of YCH"; "Copyright © 2026 Yakima Chief Hops Inc. All rights reserved." | High for the compilation; individual facts with care; ask. |
| **BarthHaas** | Variety database, Hop Report, "Hops Companion"-type guides (not opened). | [Legal Disclaimer](https://www.barthhaas.com/legal-disclaimer) is an imprint only (company details, no reuse terms). "General Terms" link is a **sales** T&C PDF (May 2026). **No content licence found.** | Default copyright; ask. |
| **Hopsteiner** | Variety pages / PDFs (not opened). | Footer: "© 2023 - 2026 Hopsteiner. All rights reserved." plus a Data Protection link ([hopsteiner.com](https://www.hopsteiner.com/)). No terms of use page found. | All rights reserved; ask. |
| **IHGC hop variety list** (International Hop Growers' Convention) | Annual PDF list of varieties by country, incl. alpha class ([2025 list](https://www.hopfenforschung.de/wp-content/uploads/2026/02/IHGC-hop-variety-list-2025_final.pdf), search excerpt). | **Not checked.** | Unknown. Useful as a neutral list of variety *names* and origins. |

---

## 4. Yeast

Typical fields: product code and name, form (dry/liquid), species, apparent attenuation range %, temperature range °C, flocculation, alcohol tolerance %, cell count per pack, STA1 / diastaticus status, POF+/−, recommended pitch rate, sensory notes. Format: per-strain HTML pages and PDF technical data sheets (TDS).

| Source | Fields / format | Licence or terms (verified on source) | Reuse risk |
|---|---|---|---|
| **Lallemand (LalBrew)** | TDS PDFs; attenuation, temperature, flocculation, alcohol tolerance, pitch rate, cells/g. TDS carry an accuracy disclaimer, no licence (search excerpts, e.g. [LoNa TDS](https://www.murphyandson.co.uk/wp-content/uploads/2023/05/LoNa-TDS-ENG-8.5x11-Print-LalBrew-1.pdf)). | [User terms](https://policies.lallemand.com/user-terms-and-conditions/): "You may not copy, download, publish, distribute, license, sell or reproduce any of the information contained on the Website in any form without the prior written consent of Lallemand." | High; permission needed. |
| **Fermentis** (Lesaffre) | TDS PDFs; same field set. | [Legal notices](https://fermentis.com/en/legal-notices/) art. 5: IP elements include "databases"; "the User refrains from any act of reproduction and representation of the Intellectual Property Elements without authorization from Lesaffre International"; requests by post to Lesaffre International, Communication Department. | High; permission needed. |
| **White Labs** | Strain pages (attenuation, flocculation, alcohol tolerance, temperature, STA1). | [Terms & Conditions](https://www.whitelabs.com/terms-condition) are **sales terms** (warranties, governing law North Carolina). No website-content licence found. | Default copyright; ask. |
| **Wyeast** | Strain pages. | [Terms & Conditions](https://wyeastlab.com/terms-and-conditions/): use "solely for your personal, non-commercial use"; users agree "not to use any data mining, data gathering or extraction methods"; requests to customerservice@wyeastlab.com. | **Highest**: explicit ban on extraction. Manual, user-entered data only, unless permission is granted. |
| **Imperial Yeast** | Strain pages. | [Terms of Use](https://www.imperialyeast.com/terms-of-use): "You may not copy, reproduce, modify, distribute, or display any of these materials without our prior written consent." | High; permission needed. |

---

## 5. Open-source app databases

| Source | What it ships | Licence (verified) | Reuse risk |
|---|---|---|---|
| **Brewtarget** ([GitHub](https://github.com/Brewtarget/brewtarget)) | `data/` holds `DefaultContent001-OriginalDefaultData.xml`, `DefaultContent002-BJCP_2021_Styles.json`, `DefaultContent003-Ingredients-Hops-Yeasts.json`, `DefaultContent004-MoreYeasts.json`, `DefaultContent005-Fermentables-Recipes.beer`, `DefaultContent006-MashAndWaterProfiles.beer`, `default_db.sqlite`. Files are BeerJSON-shaped (`"version": 2.01`). | Repo licence **GPL-3.0** (GitHub API). `COPYRIGHT` file: "Files: * … License: GPL-3"; no separate data licence. The hop/yeast file's header says data is "from public sources, including https://github.com/brewerwall/yeasts" with manual corrections "using data from the producing lab's website". | **High.** (a) GPL-3 on data that would ship inside a closed web app is unclear; (b) provenance includes lab websites whose terms forbid reproduction (§4); (c) `brewerwall/yeasts` has **no licence** (GitHub API returns none; last push 2017). (d) The BJCP JSON is BJCP-copyrighted content (see standards.md). Use only as a **cross-check** of facts, never as a seed. |
| **Brewken** ([GitHub](https://github.com/Brewken/brewken)) | Fork of Brewtarget; same `data/` file set. | **GPL-3.0** (GitHub API). | Same as Brewtarget. |
| **brewerwall/yeasts** ([GitHub](https://github.com/brewerwall/yeasts)) | Yeast list data files ("Data files for the yeast list used in Brewerwall"). | **No licence file** (GitHub API `license` is null). | High: all rights reserved by default. |

Not checked this session (candidates for a follow-up): BeerSmith's add-on ingredient files, Brewfather's public ingredient library, Brewer's Friend's database, the "openbrewhub/open-brew" repo, and BYO's hop/yeast charts. All are likely all-rights-reserved.

---

## 6. Recommended seeding strategy

1. **Model first, data second.** Store every ingredient fact with provenance: `source_url`, `source_name`, `retrieved_at`, `basis` (e.g. "dry basis fine grind"), and `crop_year` where relevant. This makes a later takedown or correction a data operation, not a code change, and it is the portfolio story ("every number has a source").
2. **Pilot catalogue = small and hand-curated.** Start with the ingredients in the user's own Grainfather recipes (from the golden-fixture export, see golden-fixtures-plan.md) plus a short list of staples (say 40 malts, 40 hops, 25 yeasts). A person enters the *facts* (numbers and categorical fields) from the supplier's spec sheet, writes descriptions in their own words, and records provenance. No scraping, no copied prose, no copied PDFs.
3. **Ask for permission, starting with the suppliers that matter most to a Nordic pilot:** Viking Malt, Weyermann, Fermentis, Lallemand, then YCH/BarthHaas. A short email: non-commercial pilot, attribution and link back, data used only to compute recipes. A written yes upgrades the catalogue from "facts, hand-entered" to "supplier-provided". Record each answer as a decision record.
4. **User-owned ingredients from day one.** Every user can create private ingredients and edit lot values (alpha acid, malt colour from the bag). This removes most pressure to have a complete catalogue, and lot values are what the calc engine actually needs.
5. **BeerXML/BeerJSON import brings the user's own data.** Ingredients in an imported recipe become private user ingredients, never part of the shared catalogue.
6. **Do not use** Grainfather's database, Brewtarget/Brewken data files, or `brewerwall/yeasts` as a seed. Use them only to spot typos in our own entries.
7. **Generic fallbacks.** For the AI pipeline (foundations §4.3), keep a set of generic ingredients ("Pilsner malt, 3.5 EBC, 81 % extract") whose values come from textbook ranges (Palmer, Mallett), so generated recipes never depend on a supplier's data.

---

## 7. Open questions for the user

1. **Commercial intent:** will Krausenbrew ever charge money (foundations D8)? Several terms distinguish personal/non-commercial use, and the BJCP requires apps that use its guidelines to be free (see standards.md). The answer changes how hard we push for permissions.
2. **Permission emails:** do you want to send the supplier permission requests yourself (as the brewer and app author), or should a later session draft them for you to send?
3. **Pilot catalogue size:** is "the ingredients in your own recipes + ~100 staples" enough for you and the 5–10 pilot brewers?
4. **Nordic suppliers:** besides Viking Malt, which suppliers do you actually buy from (e.g. a Finnish homebrew shop's own range)? Their product pages may be the more relevant source.
5. **Legal review:** is a quick check by someone who knows Finnish/EU database-right law worth it before the catalogue goes public?

---

## 8. Bundled datasets

Every file in `packages/catalog/data/` needs a row here; `packages/catalog/test/` fails on a data file without one. Status is `verified` only when every row in the file has `verified: true` (a named page or table was read and recorded in `basis`); otherwise it is `authored-unverified`. Method and caveats: [`packages/catalog/README.md`](../../packages/catalog/README.md#provenance).

| Data file | Source | Status |
|---|---|---|
| `packages/catalog/data/fermentables.json` | Krausenbrew generic catalogue, authored in-repo from the author's general knowledge of typical values, not checked against a cited source | authored-unverified |
| `packages/catalog/data/hops.json` | Krausenbrew generic catalogue, authored in-repo from the author's general knowledge of typical values, not checked against a cited source | authored-unverified |
| `packages/catalog/data/yeasts.json` | Krausenbrew generic catalogue, authored in-repo from the author's general knowledge of typical values, not checked against a cited source | authored-unverified |
| `packages/catalog/data/starters.json` | Krausenbrew starter recipes, authored in-repo from the author's general brewing knowledge; recipe inputs only, no computed numbers | authored-unverified |

Typical beer styles (`lib/library/typical-styles.ts`, outside `data/`): names and approximate ranges authored in-repo from the author's general knowledge; no published guideline's text or table copied. Status: authored-unverified.

Water style presets (`packages/catalog/src/water-presets.ts`, outside `data/`): midpoints of ion ranges per beer style, read as facts from BYO "The Elements of Brewing Water", Brewfather's water-profile documentation and Palmer's *How to Brew*. Only the ranges (facts) are used; no source table is copied row by row. Status: authored-unverified.

Grainfather data and supplier data (maltsters, hop merchants, yeast labs) are excluded, as are Brewtarget, Brewken, brewerwall and BJCP data. Yeast rows are generic strain families, not products. Hop and yeast values are mid-points of typical ranges, so they are convenient defaults, not supplier specifications; brewers should use the values on their own bag. A human still has to read real sources before any row is flagged `verified`.
