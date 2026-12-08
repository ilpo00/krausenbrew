# Home

Home (#134, H5): `app/page.tsx` renders `/`. It reads the user through `getUser`, the cached per-request lookup exported from `app/app-nav.tsx`, so the page adds no Supabase call to the one the bar and footer already make. Without Supabase env vars (`npm test`, the `checks` CI job, `next build`) the visitor counts as signed out and `/` prerenders as static.

Signed in, `/` is the dashboard (#137, H8) under the Main nav: `app/page.tsx` loads `loadLatestRecipe` (`lib/recipe/repository.ts`: the newest non-deleted recipe by `updated_at` with its validated body, or `none` / `failed`), `listEquipment`, `listOwn` and `listRecentBatches` ([Batch](batch.md)) in one `Promise.all`, picks the Build around ingredient with `pickBuildAround(new Date())` and passes it all to the pure component `Dashboard` (`app/dashboard.tsx`, styles in `app/dashboard.module.css`, tokens only). One `<main data-engine-version>` holds the h1 "Welcome back", `NewRecipeButton` and three `<section>`s, each with an `<h2>` (`aria-labelledby`):

- **Continue**: the recipe name (`<h3>`), its style name or "No style", and a strip with OG, FG, ABV, IBU, colour and pre/post-boil volume from `computeNumbers(body, equipment named by body.equipmentProfileId)`, formatted as the editor's Numbers section (`format`, `withUnit`, `litres` from `app/recipes/[id]/messages.ts`). When `computeNumbers` returns `null` it shows "Open the recipe to see its numbers." instead. Links Open recipe (`/recipes/<id>`) and All recipes (`/recipes`). With no recipes it is "Start your first recipe" with a short line and the New recipe button, no starter cards and no `/starters` link (H6 was not on `main` when this was built).
- **Batches**: up to three batches, each with the snapshot recipe name, the brew date or "No brew date", Expected OG from `calc_snapshot.numbers.og`, Latest gravity or "No readings yet" (the line is left out when the readings query failed), and links Batch log, Brew day and Shopping list. No status label. With recipes but no batches it says "No batches yet. Open a recipe and choose Brew this."; with no recipes and no batches the panel is not rendered.
- **Build around**: `pickBuildAround(date)` (`lib/home/build-around.ts`) takes item `(dayOfYearUTC(date) - 1) % 45` of `[...hops, ...fermentables]` in catalogue order. The panel shows its name, Hop or Malt, description, typical alpha acid (%) or colour (EBC), the note "Typical value, not yet checked against a cited source." when `verified` is false, and "Start a recipe with <name>" linking to `/recipes` (no `/ingredients` link until H9).

A failed recipe, equipment or library query shows one `role="alert"` line in Continue ("Couldn't load your recipe. Reload the page to try again."); a failed batch query shows one in Batches ("Couldn't load your batches. …"); the other panels still render. The dashboard shows the server rows only: it never reads the outbox and never shows save status, so an unsynced local edit can show older data. The outbox overlay for a local draft, the offline state and the `home_continue` / `ingredient_started` events are deferred to #162. At 390 px the panels are one column, names wrap (`overflow-wrap: anywhere`) and every panel link and button is at least 44 px high.

Signed out, `/` is the option A page from `docs/v2/home-page/option-a-workbench.html`, in one `<main>` that keeps `data-engine-version`:

- **Hero**: eyebrow, the only `<h1>` ("Turn a recipe you found into a brew day on your system."), the brief §3 paragraph, a Sign in link to `/sign-in` styled with the bar's `primary` class from `app/nav.module.css`, the slider hint and `<Workbench starter={starters[0]} />` ([Workbench](workbench.md)). Two columns, one at 760 px and below.
- **Proof strip** ("Why trust the numbers"): "43 / 43" real recipes and "8 / 8" water snapshots, with a link to `packages/brew-calc/test/golden` on GitHub.
- **How it works** (`<section id="how">`, the target of the bar's `/#how` link): three steps in an `<ol>`.
- **Starter recipes**: one `<article>` card per item in `starters` (catalogue order) with a decorative swatch (`beerColour(srm)`), the style words, the name as an `<h3>` linking to `/starters/<slug>` ([Starters](starters.md), #135), the blurb and OG, IBU, ABV and EBC from `workbenchNumbers(s, starterAmounts(s))`, formatted with `format` and `NBSP` + unit. Then the "starting points, not award recipes" note.

The page never names the reference tool, shows no BJCP name, number or range and no style-fit marker, and has no links to `/ingredients` inside `<main>`; its only `/starters` links are the six card names. Styles: `app/home.module.css`, tokens only; the hero heading's `clamp(2rem, 4.5vw, 3.25rem)` is the brief's one display size.

## Proof figures

`lib/home/proof.ts` exports `RECIPES_MATCHED` (43) and `WATER_SNAPSHOTS_MATCHED` (8); the page reads the figures only from there. `packages/brew-calc/test/golden/user-recipes.test.ts` asserts that the user-recipe fixtures number `RECIPES_MATCHED` and all pass; `packages/brew-calc/test/golden/water.test.ts` ("reports the count") asserts that the checked water snapshots number `WATER_SNAPSHOTS_MATCHED` and all pass. A wrong constant fails `npm run test:golden`, so the page cannot drift from the fixtures.

## Tests

- `app/page.test.tsx` (`npm test`, `lib/supabase/server` mocked): signed out with no user and without Supabase (hero, Sign in, workbench, the six `/starters/<slug>` card links and no other starters or ingredients links), signed in (the "Welcome back" dashboard), proof strip, How it works, the six cards against `calculateRecipe`, no reference tool, BJCP or style fit.
- `app/dashboard.test.tsx`: the Continue strip against `calculateRecipe`, no-numbers, first-recipe, no-batches and batch-list states, at most three batches, error alerts per panel, the readings failure, no save status or `/ingredients` link, and Build around for a hop and a malt.
- `lib/home/build-around.test.ts`: the day-of-year pick, including a leap year and a UTC date that differs from the local one. `lib/batch/repository.test.ts` and `lib/recipe/repository.test.ts`: `listRecentBatches` and `loadLatestRecipe` against a fake client.
- `e2e/dashboard.spec.ts` (`supabase` CI job only): a new user's empty dashboard, then the Continue OG against the editor's OG cell, Open recipe, a batch with one reading, the Brew day link, and 390 px with 44 px targets.
- `e2e/home.spec.ts`: one h1, the `/#how` link target, the server HTML has no reference tool, BJCP or style fit, every request stays on the page's origin, axe in light and dark, `/test-pages/workbench` is a 404.
- `e2e/nav.spec.ts`: bar, footer, Tab order and 390 px on `/` and `/sign-in`.
- `e2e/workbench.spec.ts`: the workbench on `/`.
