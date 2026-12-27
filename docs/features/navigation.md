# Navigation

Navigation (#131): the root layout (`app/layout.tsx`) renders `AppNav`, the page and `AppFooter`, both from `app/app-nav.tsx`. They share one user lookup per request through React `cache`: `createClient()` from `lib/supabase/server` and `supabase.auth.getUser()`. A visitor with no user, or with no Supabase env vars (`createClient()` returns `null`, as in `npm test` and the `checks` CI job), counts as signed out (see [Auth](auth.md)).

Signed in, `AppNav` renders `NavLinks` (`app/nav-links.tsx`): `<nav aria-label="Main">` with Krausenbrew (`/`, the dashboard), Recipes, Equipment, Water, Library, Starters, Serving (`/serving`, [Serving](serving.md)) and Account (`/account`, [Account](account.md), pushed to the end of the bar), the current one marked `aria-current="page"` (the path equals the link or starts with it plus `/`, so Krausenbrew only on `/`). There is no footer.

Signed out, `AppNav` renders `PublicNav` (`app/public-nav.tsx`): `<nav aria-label="Site">` with the brand link Krausenbrew (`/`, a link, not a heading), Starters (`/starters`), Ingredients (`/ingredients`), How it works (`/#how`) and a Sign in button (`/sign-in`). Only Starters, Ingredients and Sign in can be marked current. `AppFooter` renders `PublicFooter` (`app/public-footer.tsx`): a `<footer>` with `<nav aria-label="Footer">` linking How it's built (the GitHub repo), Ingredient data and sources (`docs/phase-2/ingredient-data-sources.md` on GitHub) and Sign in. After the Footer nav the footer has the New look checkbox, see [New look switch](#new-look-switch). Both show on `/sign-in` too. Styles are in `app/nav.module.css`: 44 px minimum targets, `box-shadow: var(--focus-ring)` on `:focus-visible`, and the bars wrap instead of scrolling.

With `ui` 2, `PublicFooter` swaps those classes for `app/public-footer.module.css`: v2 tokens and font, foam and on-foam, the same links and switch in the same order, 44 px targets and an outline focus ring. It has no top margin, so the body colour does not show between a v2 page and the footer.

## New look switch

`UiSwitch` (`app/ui-switch.tsx`) is a native checkbox labelled "New look" that chooses between the current UI and v2 (`docs/v3/ui/issues.md`). The brew-day page ([Brew day](brew-day.md)) and the recipe page ([reading view](recipes.md#reading-view-v2)) have a v2 view; on the others only the navigation bar changes ([v2 bar](#v2-bar)). Signed out it is in `PublicFooter`, signed in on `/account` ([Account](account.md)); it is not in the top bar or the menu. The choice is stored per browser in the `ui` cookie (`1` or `2`, `Path=/`, one year, `SameSite=Lax`, `Secure` on https), not in the account. The root layout sets `data-ui` on `<html>` from it on the server, so the first HTML already carries it; a change writes the cookie and calls `router.refresh()`. `parseUi` (`lib/ui-version.ts`) accepts only `1` and `2`; anything else, including no cookie, is `DEFAULT_UI` (`1`), the one place the default is written.

Tests: `lib/ui-version.test.ts`, `app/layout.test.tsx`, `app/ui-switch.test.tsx`, `app/public-footer.test.tsx`, `app/app-nav.test.tsx`, `app/account/page.test.tsx` and `e2e/ui-version.spec.ts`; the signed-in tests are in `e2e/account.spec.ts`.

## v2 bar

With `ui` 2, `AppNav` passes `v2` to `NavLinks` or `PublicNav`, and `NavBar` adds a `v2` class. The links, `NavBar` and Sign out are the v1 ones; only the split between bar and menu and the styles differ. It is the same at every width:

- Signed in: Krausenbrew, Recipes, Equipment and Menu. The menu holds Water, Library, Starters, Serving, Account, the theme switch and Sign out.
- Signed out: Krausenbrew, Starters, Ingredients and Menu. The menu holds How it works, Sign in (a plain link) and the theme switch.

A page with its own v2 top row marks it `data-v2-row` (the recipe reading view and the brew day). `body:has([data-v2-row])` then takes the bar out of the flow and shows only Menu, at the right end of that row; the menu opens as a panel with every destination, Krausenbrew, Recipes and Equipment included. The row's stylesheet sets `--v2-row-width` (its column width) and keeps 4rem free at its right end. Recipe editing and the brew day's loading and error states have no such row, so they show the full bar.

Below 380 px the v2 links and list have narrower padding, so both full bars stay one row at 360 px; check widths with Linux fonts too, which are wider than macOS.

The v2 styles are the `.v2` rules in `app/nav.module.css`: v2 tokens only (`--v2-font`, foam and on-foam), the current page underlined and heavier. Display mode still hides the bar, since the `nav` stays a direct child of `body`.

Tests: `app/app-nav-v2.test.tsx` (bar and menu contents, current page, v1 markup unchanged) and `e2e/nav-v2.spec.ts` (393 px; the signed-in tests need local Supabase).

## Below 600 px

The v1 bars; the [v2 bar](#v2-bar) does not depend on width.

Both bars are one row (at most 60 px): signed in, Krausenbrew, Recipes and a Menu button; signed out, Krausenbrew, Starters and Menu. `NavBar` (`app/nav-bar.tsx`) is the one menu implementation: each link is rendered once, and the items behind Menu are `display: none` while it is closed, so they are out of the tab order and the accessibility tree. Signed in the menu holds Equipment, Water, Library, Starters, Serving, Account, the theme switch and Sign out (`SignOutButton` with `scope="local"`, loaded after mount by `app/sign-out-lazy.tsx` so signed-out pages do not download the Supabase client); signed out, Ingredients, How it works, Sign in and the theme switch. The button carries `aria-expanded` and `aria-controls` (the ids of the menu items). Opening focuses the first item; Escape closes and focuses the button; following a menu link does the same. Tapping outside does not close it, and it needs JavaScript. At 600 px and wider there is no Menu button and no Sign out in the bar.

Also below 600 px, `app/base.css` makes every input, select and textarea at least 16 px (`!important`, so iOS does not zoom on focus; a control that wants more than 16 px must mark its size `!important` too, as the sign-in code field does), and `.cardLink` is at least 44 by 44 px.

`/#how` resolves to the How it works section of the signed-out home page (H5, [Home](home.md)).

Display mode on `/serving` hides the signed-in nav with `body[data-display="true"] > nav { display: none }` in `app/base.css`.

Tests: `app/nav-links.test.tsx`, `app/public-nav.test.tsx`, `app/public-footer.test.tsx` and `app/app-nav.test.tsx` (signed in, signed out and no Supabase, with `lib/supabase/server` mocked) run in `npm test`. `e2e/nav.spec.ts` checks signed-out `/` and `/sign-in`: Site nav and footer but no Main nav, the single `/` h1 "Turn a recipe you found into a brew day on your system." (it was "Krausenbrew" before H5), Tab order with a visible focus ring (the bar's five links and the theme switch from the top, then the footer's three from the last focusable element in `<main>`), no horizontal scroll and 44 px links (menu open) at 390 px. `e2e/mobile.spec.ts` at 393x852 checks the one-row bars, the menu (keyboard, links, theme, sign out), the 600 px bars, input font sizes, card link targets and horizontal scroll; its signed-in tests need local Supabase.
