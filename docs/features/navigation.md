# Navigation

Navigation (#131): the root layout (`app/layout.tsx`) renders `AppNav`, the page and `AppFooter`, both from `app/app-nav.tsx`. They share one user lookup per request through React `cache`: `createClient()` from `lib/supabase/server` and `supabase.auth.getUser()`. A visitor with no user, or with no Supabase env vars (`createClient()` returns `null`, as in `npm test` and the `checks` CI job), counts as signed out (see [Auth](auth.md)).

Signed in, `AppNav` renders `NavLinks` (`app/nav-links.tsx`): `<nav aria-label="Main">` with Krausenbrew (`/`, the dashboard), Recipes, Equipment, Water, Library, Starters, Serving (`/serving`, [Serving](serving.md)) and Account (`/account`, [Account](account.md), pushed to the end of the bar), the current one marked `aria-current="page"` (the path equals the link or starts with it plus `/`, so Krausenbrew only on `/`). There is no footer.

Signed out, `AppNav` renders `PublicNav` (`app/public-nav.tsx`): `<nav aria-label="Site">` with the brand link Krausenbrew (`/`, a link, not a heading), Starters (`/starters`), Ingredients (`/ingredients`), How it works (`/#how`) and a Sign in button (`/sign-in`). Only Starters, Ingredients and Sign in can be marked current. `AppFooter` renders `PublicFooter` (`app/public-footer.tsx`): a `<footer>` with `<nav aria-label="Footer">` linking How it's built (the GitHub repo), Ingredient data and sources (`docs/phase-2/ingredient-data-sources.md` on GitHub) and Sign in. Both show on `/sign-in` too. Styles are in `app/nav.module.css`: 44 px minimum targets, `box-shadow: var(--focus-ring)` on `:focus-visible`, and the bars wrap at narrow widths instead of scrolling.

`/#how` resolves to the How it works section of the signed-out home page (H5, [Home](home.md)).

Display mode on `/serving` hides the signed-in nav with `body[data-display="true"] > nav { display: none }` in `app/base.css`.

Tests: `app/nav-links.test.tsx`, `app/public-nav.test.tsx`, `app/public-footer.test.tsx` and `app/app-nav.test.tsx` (signed in, signed out and no Supabase, with `lib/supabase/server` mocked) run in `npm test`. `e2e/nav.spec.ts` checks signed-out `/` and `/sign-in`: Site nav and footer but no Main nav, the single `/` h1 "Turn a recipe you found into a brew day on your system." (it was "Krausenbrew" before H5), Tab order with a visible focus ring (the bar's five links and the theme switch from the top, then the footer's three from the last focusable element in `<main>`), no horizontal scroll and 44 px links at 390 px.
