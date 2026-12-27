# Information architecture: home page and starters

> v2 design, 2026-12-07. Goes with [brief.md](brief.md). Chosen layout: option A ([option-a-workbench.html](option-a-workbench.html)).

## 1. Routes

| Route | Signed out | Signed in | Data | New? |
|---|---|---|---|---|
| `/` | Public home (storefront + inspiration) | Dashboard | Signed out: none from Supabase (static). Signed in: newest recipe, batches with latest readings | Replaces the placeholder |
| `/starters` | All starters, filter chips (hoppy, malty, dark, light, under 5 %, by hop) | Same, plus "Start from this" on each card | `packages/catalog` + starter JSON in the repo | New |
| `/starters/<slug>` | Read-only recipe + workbench, "Sign in to start from this" | Same, button copies it into the account and opens `/recipes/<id>` | Same | New |
| `/ingredients` | Catalogue browser: hops, malts, yeasts | Same, plus "Start a recipe with this" | `packages/catalog` | New |
| `/ingredients/<kind>/<id>` | One ingredient: typical values (marked unverified), starters that use it | Same, plus "Start a recipe with this" | `packages/catalog` + starters | New |
| `/sign-in` | Unchanged; accepts `?next=` so "Start from this" returns to the starter | Redirects to `next` or `/` | | Modify |

Slugs are stable, lowercase, hyphenated (`citra-pale-ale`); `kind` is `hop`, `fermentable` or `yeast`; ids are the catalogue ids. Unknown slug or id → 404 page with a link to `/starters`.

`/library` (the owner's own ingredients and styles) is unchanged; `/ingredients` is the public catalogue. They stay separate because one is private data behind RLS and the other is static repo data.

## 2. Navigation

**Signed out** (new public bar): Krausenbrew (→ `/`) · Starters · Ingredients · How it works (→ `/#how`) · **Sign in** (button).

**Signed in** (existing `AppNav`): add **Starters** after the existing links. Krausenbrew (→ `/`) now goes to the dashboard.

**Footer, public pages:** How it's built (→ the public GitHub repo) · Ingredient data and sources (→ the provenance README) · Sign in.

## 3. Public home (`/`, signed out), top to bottom

1. **Hero**, two columns (one on phones): eyebrow "Free homebrew recipe tool"; h1 with the value proposition; one paragraph; **Sign in** (primary) and "Browse starter recipes" (link). Right: the **workbench** on the first starter, ingredient sliders and (slice 2) result sliders, Reset.
2. **Proof strip:** 43/43 recipes, edits kept, 8/8 water. Each links to its evidence (golden tests, ADR 0005, water tests).
3. **How it works:** three steps (type it in, make it yours, brew it), `id="how"`.
4. **Starter recipes:** six cards, "All starters" link.
5. **Build around a hop or malt:** chips into `/ingredients/<kind>/<id>`.
6. **Footer.**

Heading order: one h1 (hero), h2 per section, h3 per card.

## 4. Dashboard (`/`, signed in)

1. h1 "Welcome back" and **New recipe** (primary).
2. **Continue:** the most recently updated non-deleted recipe, its Numbers strip from `calculateRecipe`, Open recipe, All recipes. Emits `home_continue {target: "recipe"}` on click.
3. **Batches:** up to three non-deleted batches, newest brew date first: name, brew date, expected OG from `calc_snapshot`, latest accepted reading or "no readings yet", links to batch log, brew day and shopping list. No status label (there is no status UI since #103). Emits `home_continue {target: "batch"}`.
4. **Build around:** one catalogue hop or malt, chosen by day of year (deterministic, so tests can pin it), its description and typical value (marked unverified), "Start a recipe with …" (`ingredient_started`).

## 5. States

| Surface | State | What shows |
|---|---|---|
| Public home | No JavaScript | Hero copy, starter cards with numbers rendered on the server by the engine, sliders hidden; the workbench shows the static numbers |
| Workbench | Slider at 0 for every fermentable | OG 1.000, ABV 0.0 %; no error, Reset visible |
| Workbench | Result slider asks for the impossible (IBU with only dry hops, OG above the slider caps) | Slider snaps back to the reachable value; a one-line note under it says why |
| Workbench | Reduced motion | No animation anyway; numbers swap in place |
| Dashboard | First sign-in, no recipes | Continue panel becomes "Start your first recipe": New recipe + three starter cards |
| Dashboard | Recipes, no batches | Batches panel: "No batches in progress. Open a recipe and choose Brew this." |
| Dashboard | Outbox has an unsynced local draft newer than the server row | Continue shows the local name with the recipe editor's own status text (`app/recipes/[id]/messages.ts`, e.g. "Saving…"), never "Saved" |
| Dashboard | Offline | Rendered from the last server response; Continue still opens the local draft |
| Starter page | Signed out, clicks Start from this | `/sign-in?next=/starters/<slug>`; back on the starter, the copy runs once and opens the recipe |
| Starter page | Signed in, already copied before | Copies again (a new private recipe); the button says "Start another copy" and links the earlier one |
| Starter page | Copy fails (offline) | The new recipe is created through the outbox like "New recipe", so it works offline and syncs later |

## 6. Starter recipe data

- Lives in the repo (`packages/catalog/data/starters.json` or similar; the build issue decides), one row per starter: slug, name, plain style words, blurb, fermentable/hop/yeast lines by **catalogue id** and amount, mash temperature, `authored_by: "Krausenbrew"`, `verified: false`.
- No numbers stored. A test computes every starter with `calculateRecipe` and fails if any lands outside sanity bounds (OG 1.030–1.090, IBU 5–90) so a typo cannot ship a 14 % pils.
- Needs a row in `docs/phase-2/ingredient-data-sources.md` §8, like the other data files.
- The six draft starters in [starters.js](starters.js) are the proposal; numbers below are from the engine on 2026-12-07 at 23 L on the Brew Monk 30 L preset: Citra pale ale, Bohemian pils, Fireside porter, Farmhouse saison, Kveik IPA, Summer weissbier.

## 7. Copy rules for these pages

- Never name the reference tool; say "an established brewing calculator".
- Style words describe, they do not cite a guideline ("Dark ale", not a BJCP name or number).
- Ingredient values say "typical" and link to the provenance note.
- Second person, short sentences, exact numbers, no exclamation marks.

## 8. Files in this folder

| File | What it is |
|---|---|
| `option-a-workbench.html` | **Chosen.** Public home |
| `option-b-magazine.html`, `option-c-two-doors.html` | Alternatives not chosen |
| `starter.html` | `/starters/<slug>`; change the `#slug` |
| `dashboard.html` | Signed-in `/` |
| `mock.css`, `mock.js` | Shared mockup code; tokens come from `app/tokens.css` |
| `starters.js` | Draft starter recipes (ingredients only) |
| `brew-calc.js`, `catalog-data.js` | Generated from `packages/brew-calc` and `packages/catalog` by `tools/bundle.cjs` and `tools/catalog.cjs` (see [issues.md](issues.md) for the commands) |
| `screenshots/` | Headless Chromium captures, light and dark, desktop and 390 px |
