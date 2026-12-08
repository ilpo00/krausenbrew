# Home

Home (#134, H5): `app/page.tsx` renders `/`. It reads the user through `getUser`, the cached per-request lookup exported from `app/app-nav.tsx`, so the page adds no Supabase call to the one the bar and footer already make. Without Supabase env vars (`npm test`, the `checks` CI job, `next build`) the visitor counts as signed out and `/` prerenders as static.

Signed in, `/` renders exactly the old markup, `<main data-engine-version={ENGINE_VERSION}><h1>Krausenbrew</h1></main>`, under the Main nav, until the dashboard (H8).

Signed out, `/` is the option A page from `docs/v2/home-page/option-a-workbench.html`, in one `<main>` that keeps `data-engine-version`:

- **Hero**: eyebrow, the only `<h1>` ("Turn a recipe you found into a brew day on your system."), the brief §3 paragraph, a Sign in link to `/sign-in` styled with the bar's `primary` class from `app/nav.module.css`, the slider hint and `<Workbench starter={starters[0]} />` ([Workbench](workbench.md)). Two columns, one at 760 px and below.
- **Proof strip** ("Why trust the numbers"): "43 / 43" real recipes and "8 / 8" water snapshots, with a link to `packages/brew-calc/test/golden` on GitHub.
- **How it works** (`<section id="how">`, the target of the bar's `/#how` link): three steps in an `<ol>`.
- **Starter recipes**: one `<article>` card per item in `starters` (catalogue order) with a decorative swatch (`beerColour(srm)`), the style words, the name as an `<h3>` linking to `/starters/<slug>` ([Starters](starters.md), #135), the blurb and OG, IBU, ABV and EBC from `workbenchNumbers(s, starterAmounts(s))`, formatted with `format` and `NBSP` + unit. Then the "starting points, not award recipes" note.

The page never names the reference tool, shows no BJCP name, number or range and no style-fit marker, and has no links to `/ingredients` inside `<main>`; its only `/starters` links are the six card names. Styles: `app/home.module.css`, tokens only; the hero heading's `clamp(2rem, 4.5vw, 3.25rem)` is the brief's one display size.

## Proof figures

`lib/home/proof.ts` exports `RECIPES_MATCHED` (43) and `WATER_SNAPSHOTS_MATCHED` (8); the page reads the figures only from there. `packages/brew-calc/test/golden/user-recipes.test.ts` asserts that the user-recipe fixtures number `RECIPES_MATCHED` and all pass; `packages/brew-calc/test/golden/water.test.ts` ("reports the count") asserts that the checked water snapshots number `WATER_SNAPSHOTS_MATCHED` and all pass. A wrong constant fails `npm run test:golden`, so the page cannot drift from the fixtures.

## Tests

- `app/page.test.tsx` (`npm test`, `lib/supabase/server` mocked): signed out with no user and without Supabase (hero, Sign in, workbench, the six `/starters/<slug>` card links and no other starters or ingredients links), signed in (exact old markup), proof strip, How it works, the six cards against `calculateRecipe`, no reference tool, BJCP or style fit.
- `e2e/home.spec.ts`: one h1, the `/#how` link target, the server HTML has no reference tool, BJCP or style fit, every request stays on the page's origin, axe in light and dark, `/test-pages/workbench` is a 404.
- `e2e/nav.spec.ts`: bar, footer, Tab order and 390 px on `/` and `/sign-in`.
- `e2e/workbench.spec.ts`: the workbench on `/`.
