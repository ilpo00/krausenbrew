# Phase 2 · Standards: BeerJSON, BeerXML, BJCP, Grainfather export

> Status: **research draft** · 2026-11-17 · Owner: phase-2 research session
> Labels: **[verified]** = read on the cited page on 2026-11-17; **[unverified]** = not confirmed.

---

## 1. BeerJSON vs BeerXML

| | **BeerJSON** | **BeerXML** |
|---|---|---|
| Home | [github.com/beerjson/beerjson](https://github.com/beerjson/beerjson); generated docs at [beerjson.github.io/beerjson](https://beerjson.github.io/beerjson/measureable_units.json.html) | [beerxml.com](https://beerxml.com/), spec at [beerxml.com/beerxml.htm](https://beerxml.com/beerxml.htm) |
| Licence | **MIT** (GitHub API `license.spdx_id = MIT`; repo page "MIT license") [verified] | **No explicit licence.** Described as "a free, fully defined XML data description" and compliance as "purely voluntary"; footer "Copyright 2003-2024 BeerSmith LLC" [verified]. The spec page lists its creators (BeerSmith, Strangebrew, SUDS, DrewBrew, QBrew authors) [verified]. Implementing a published file format is normally not restricted by copyright, but there is no written grant [unverified legal conclusion]. |
| Version / maturity | README: "This branch contains the BeerJSON 1.0 specification." Releases: **v1.0.2 (2021-10-12)**, v1.0.1 (2021-06-02). 166 stars, 43 forks. Repo still pushed to (2026-11-16) and has many branches, but no release since 2021 [verified]. Brewtarget ships data files tagged `"version": 2.01`, which suggests a 2.x draft is in use in the wild [verified file header; status of "2.x" unverified]. README says the format is "based on yet unfinished BeerXML 2 standard" [verified]. | **Version 1.0** (2003-era), stable and frozen. Universally supported for import/export: BeerSmith, Brewfather, Brewer's Friend, Grainfather and others [verified for Grainfather import, §4; others per their docs]. |
| Format | JSON + JSON Schema; npm package `@beerjson/beerjson` (search excerpt [unverified]) | XML, no XSD in the spec |
| Units | Every measurable value carries its unit (`{"unit": "%", "value": 4.3}`), metric and imperial allowed [verified in Brewtarget sample] | Fixed units: kg, L, °C, minutes, kPa, SG; fermentable colour in **°Lovibond** (SRM for liquid extract) [verified] |
| Record types | Recipes, fermentables, hops (incl. **oil breakdown**), cultures, miscs, water, equipment, styles, **mash, boil, fermentation and packaging procedures**, timing per ingredient use [verified partly from Brewtarget sample; full coverage per docs, not exhaustively checked] | HOP, FERMENTABLE, YEAST, MISC, WATER, EQUIPMENT, STYLE, MASH_STEP, MASH, RECIPE [verified]. No fermentation schedule beyond primary/secondary/tertiary age and temp fields, no packaging procedure. |
| Calculated values | Recipe may carry computed values (OG, IBU with method, colour, ABV) [unverified exact field names] | Optional "Appendix A" display/extension tags on RECIPE: **EST_OG, EST_FG, EST_COLOR, IBU, IBU_METHOD** (Rager, Tinseth or Garetz), **EST_ABV**, ABV, ACTUAL_EFFICIENCY, CALORIES, DISPLAY_* [verified]. |
| Ecosystem | Brewtarget/Brewken read/write it; project wiki lists other adopters; GitHub "Used by" is empty [verified]. | Near-universal. |

### Recommendation
- **Internal data model: BeerJSON 1.0 shaped**, because unit-tagged values and process procedures (mash, boil, fermentation) match the brew-day and fermentation features. Pin to the **v1.0.2 release schema**; do not chase the 2.x branch.
- **Import: BeerXML first** (that is what Grainfather emits, §4), then BeerJSON. **Export: both.**
- **Golden-fixture bonus:** BeerXML's EST_OG / EST_FG / EST_COLOR / IBU / IBU_METHOD / EST_ABV tags, *if* Grainfather fills them, give us Grainfather's own computed numbers inside the export file (see golden-fixtures-plan.md). Whether Grainfather writes them is **[unverified]**.
- Known pitfall: Brewfather's import docs warn that "Some Grainfather exports can contain invalid BeerXML values", e.g. batch-size fields that don't match the spec ([Brewfather import docs](https://docs.brewfather.app/getting-started/import-recipes) [verified]). The importer needs a lenient mode and a validation report.

---

## 2. BJCP Style Guidelines

**Source:** BJCP FAQ "Can I use the BJCP style guidelines on my website, in my app…?" ([bjcp.org](https://www.bjcp.org/faq/i-want-to-use-your-style-guidelines-can-i/) [verified]).

What the FAQ says:
- **Websites:** the guidelines may not be posted on other sites as PDF or text; link to bjcp.org instead [verified].
- **Apps / brewing-management software:** must (1) state in the app that the guidelines are used **with BJCP permission**, with a copyright notice (an About box is acceptable); (2) state that current guidelines are on bjcp.org; (3) use the most recently published guidelines; (4) **contact the Communication Director to request permission**, with screenshots and a description of the use [verified].
- **No profit:** "do not profit from our guidelines"; an adapted version "must be provided for free if used in an app or other format" [verified].
- **Excerpts:** naming and numbering, **style parameters** (the OG/FG/IBU/SRM/ABV ranges) and the overall-impression section may be used for other purposes; "the full content of the guidelines may not" [verified].
- Copyright years to cite: 2021 for beer, 2015 for mead and cider (search excerpt of the same FAQ [unverified exact wording]).
- Older guideline versions remain BJCP copyright, not public domain (search excerpt of BJCP's 2011 copyright release, [PDF](https://www.bjcp.org/download/copyright_release.pdf) [unverified]).

**Implication for Krausenbrew:**
- Style **ranges** (what the AI validator and the style meter need) fall under the excerpt allowance, but the app-specific rules still say: ask for permission, credit, link, keep it free. **Request permission before the pilot goes beyond the user's own account.**
- Do not ship full style descriptions. Show name, number, ranges, and link out to bjcp.org.
- If Krausenbrew ever charges (foundations D8), the "must be provided for free" condition needs a direct answer from the BJCP. Possible design: style data available on every tier, never behind a paywall.
- Brewtarget's `DefaultContent002-BJCP_2021_Styles.json` is BJCP content inside a GPL-3 repo; it does not grant us BJCP permission. Do not copy it.

---

## 3. Other style sources (brief)

- **Brewers Association style guidelines** (annual, US commercial competitions): terms not checked this session [unverified]. Possible second source if BJCP permission stalls.
- Writing our own style ranges from textbook sources is possible but loses the "BJCP" name recognition users expect.

---

## 4. Can the Grainfather community export BeerXML?

**Answer: yes, confirmed hands-on on 2026-11-17.** The recipe page's **Export** dialog on community.grainfather.com offers "Download PDF", "Download XML" and "Download Shopping List", plus an Email tab. No file has been downloaded or inspected yet, so whether the Appendix A tags are filled is still open. The recipe page also embeds the full recipe as JSON, which is a richer source than BeerXML (see [grainfather-engine.md](grainfather-engine.md)).

*Original assessment:* very likely yes, by vendor statement, but not confirmed hands-on.

Evidence:
1. **Apple App Store listing** for "Grainfather Community" (current version 6.0.1): "Share yours as a link, a PDF or BeerXML." ([App Store](https://apps.apple.com/hk/app/grainfather-community/id1169264880?l=en-GB) [verified quote]).
2. **Grainfather app showcase** feature table lists "Import and export features" and "PDF print of recipe, batch, inventory, and ingredients", without naming formats ([eu.grainfather.com](https://eu.grainfather.com/pages/app-showcase) [verified]).
3. **Brewfather import docs** discuss Grainfather BeerXML exports and their invalid values, which only makes sense if such exports exist ([docs.brewfather.app](https://docs.brewfather.app/getting-started/import-recipes) [verified]).
4. **Grainfather help centre:** importing requires a BeerXML file ("To Import a recipe the file must first be a BeerXML file", search snippet of "Importing Recipes into the App & adding Tags to Recipes" [verified as snippet]). A help-centre search for "beerxml" returned only two import articles and **no export how-to** [verified]. "Can I export my brew sessions in PDF or Word?" answers "we don't currently support this feature" (brew sessions, not recipes) [verified snippet].

Not confirmed: where the export option sits in the current UI (web vs mobile), whether it exports one recipe or many, whether brew-session/fermentation data is included (likely not, given item 4), and whether the Appendix A calculated tags (EST_OG, IBU…) are written.

**Action:** the user exports one recipe and we inspect the file (first step of golden-fixtures-plan.md).

---

## 5. Open questions for the user

1. Can you find "Share → BeerXML" (or similar) on one of your recipes in the current Grainfather app or web recipe creator, and send the file? That settles §4.
2. BJCP permission: are you happy to email the BJCP Communication Director before the pilot opens to other brewers? (Screenshots are required, so this happens in phase 4 or later.)
3. Monetisation: does "style data must stay free" constrain any pricing idea you have?
4. Do you want Krausenbrew's export to round-trip *into* Grainfather (BeerXML tuned to what Grainfather's importer accepts), or is one-way migration off Grainfather enough for the pilot?
