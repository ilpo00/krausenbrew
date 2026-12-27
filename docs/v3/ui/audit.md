# What makes v1 look generated

Viewed on 2026-12-27 on production at 393 px and 1280 px: `/`, `/starters`, a starter, `/ingredients`, `/sign-in`. The signed-in screens were read in code at `aed782d`. Screenshots: [home, 393](screenshots/v1-home-393.png), [home, 1280](screenshots/v1-home-1280.png), [starter, 393](screenshots/v1-starter-393.png).

The short version: v1 is tidy and accessible, but its layout is the default one. Swap the words and it could sell invoices. The bigger problem is not style: nearly everything has the same weight, so the brewer has to work out what matters.

## Looks

| Tell | Where |
|---|---|
| Small uppercase label above a heading | `app/page.tsx:96`, `app/page.tsx:149`, `app/workbench/workbench.tsx:152`, `app/starters/page.tsx:21`, `app/starters/[slug]/page.tsx:35`, `app/ingredients/[kind]/[id]/page.tsx:75` |
| The same uppercase style again for group labels, so it marks nothing | `app/starters/starters.module.css:101-108`, `app/workbench/workbench.module.css:102`, `app/home.module.css:164-170` |
| Stock landing page: label, big headline, grey paragraph, button, floating demo card | `app/page.tsx:93-111`, `app/workbench/workbench.module.css:1-7` |
| Big-number proof strip ("43 / 43", "8 / 8") | `app/page.tsx:117-129` |
| Three numbered steps with a coloured top bar | `app/page.tsx:29-42`, `app/home.module.css:115-128` |
| Six equal cards with a coloured bar, label, title, blurb and stats | `app/page.tsx:44-65`, `app/home.module.css:142-162` |
| Page sections in alternating bands of cream | `app/home.module.css:60-62`, `app/home.module.css:70-74` |
| Cream ground, one green accent, gold highlight | `app/tokens.css:35`, `:43`, `:47` |
| Boxes in boxes in boxes: section, line, panel, all with the same border and radius | `app/recipes/[id]/recipe-editor.module.css:83-91`, `:226-234`, `:304-313`; brew day `app/batches/[id]/brew-day/brew-day.module.css:78-86` and `:97-104` |
| One recipe for every surface: `1px solid var(--line)` 50 times and `--radius-card` 29 times, each across 19 files | `app/**/*.module.css` |
| Small grey text as the default voice: `color: var(--mute)` 93 times, `--text-sm` 88 times | `app/**/*.module.css` |
| Middle dots as glue | `app/workbench/workbench.tsx:152`, `:192`, `app/starters/[slug]/page.tsx:36`, `app/recipes/[id]/recipe-view.tsx:152` |

## Use

These matter more than the looks.

| Problem | Where |
|---|---|
| Brew day has no current step. Every step looks the same, and the title is 16 px. The v1 design record asks for at least 18 px, readable at arm's length. | `app/batches/[id]/brew-day/checklist.tsx:26-52`, `brew-day.module.css:168-170`, `docs/m2/design-direction.md` |
| The recipe page opens everything at once: basics, numbers, water, mash and misc all come before the first malt | `app/recipes/[id]/recipe-view.tsx:412-545` |
| Up to five equal buttons on every ingredient (Up, Down, Remove, Substitute, Fit to packs). The Citra pale ale has 30 before you count the add buttons. | `app/recipes/[id]/recipe-view.tsx:231-282` |
| Nine numbers at equal size; the strength of the beer weighs the same as the post-boil volume | `app/recipes/[id]/number-rows.ts:11-21` |
| Help text is always on, even when nobody asked | `app/recipes/[id]/messages.ts:36`, `:53`, `:61`, `:140` |
| "This doesn't change the numbers" is said in three places | `app/recipes/[id]/messages.ts:53`, `:61` and `fermentationHint` |
| "Typical, not yet checked" is repeated on every surface; simulated users read it as "don't trust this" | `app/page.tsx:158-161`, `app/starters/[slug]/page.tsx:81`, `app/dashboard.tsx:141`, `app/recipes/[id]/messages.ts:73` |
| The home page is 4,192 px tall at 393 px wide, about five screens, and the calculator comes after a sales pitch | `app/page.tsx:91-163` |
| "Welcome back" greets someone on their first visit | `app/dashboard.tsx:154` |
| UI copy names a competitor's product, against the owner's rule | `app/recipes/[id]/messages.ts:74` |

## Keep

- 44 px targets, visible focus, AA contrast, tabular figures, no sideways scroll.
- The ingredient rows on the starter page: name left, amount right, no box. It is the best-looking part of v1.
- The beer colour from the engine. v1 uses it as an 8 px bar; it is the one visual that belongs to this product.
- The save, offline and two-tab behaviour. v2 changes how it looks, not how it works.
