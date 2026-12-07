# Build issues: home page and starters

> v2, 2026-12-07. Text only; none of these is a GitHub issue yet. Each is sized for the v2 budget of about 400 changed lines. Order is the build order; H1–H3 can run in parallel, H4–H6 need H1, H7 needs H4, H8 needs H2 and H6.
>
> Every issue states who benefits, what they can do afterwards that they could not before, and how we will see it used (v1 retrospective, v2 value rule).

## H1 · Starter recipes as repo data, computed by the engine

- **Who / what / seen:** the pilot brewer and invitees; six tested starting points exist where there were none; used through H5 and H6 (`starter_copied`).
- **Scope:** `starters.json` (location decided in the spec, likely `packages/catalog/data/`), schema + validator, the six drafts from `docs/v2/home-page/starters.js`, a row in `docs/phase-2/ingredient-data-sources.md` §8 (`authored-unverified`).
- **Acceptance:** every line references an existing catalogue id; a unit test computes each starter with `calculateRecipe` on the Brew Monk preset and asserts OG 1.030–1.090, IBU 5–90, ABV 3–9 %; no numbers stored in the file; no BJCP names.

## H2 · Public top bar and footer

- **Who / what / seen:** signed-out visitors can move between home, starters, ingredients and sign-in; seen as `/sign-in` visits only (no anonymous tracking, by decision).
- **Scope:** signed-out twin of `AppNav`, footer with How it's built / Ingredient data / Sign in; `AppNav` gains "Starters".
- **Acceptance:** keyboard order, visible focus, no overflow at 390 px (Playwright check), signed-in pages unchanged apart from the new link.

## H3 · Result solvers in `brew-calc` (slice 2 prerequisite)

- **Who / what / seen:** anyone using the workbench can set IBU, OG or colour directly; seen in H7.
- **Scope:** `scaleHopsForIbu(recipe, equipment, targetIbu)`, `scaleFermentablesForOg(...)`, and a colour equivalent in `packages/brew-calc`, each returning a new recipe; built on `tinsethHopIbu` / `hopMassForSameIbu` and the gravity functions.
- **Acceptance:** unit tests that `calculateRecipe(solved).ibu` is within 0.5 of the target (OG within 0.001, EBC within 1); `null` when unreachable (only dry hops, no fermentables); zero dependencies; ESLint constant rules still pass.

## H4 · Workbench component (ingredient sliders)

- **Who / what / seen:** visitors can test the calculator before signing in; anonymous use is not measured (decision), signed-in use counts through H5/H6.
- **Scope:** client component taking a starter, rendering labelled range inputs with `<output>`, an `aria-live` numbers strip from `calculateRecipe`, Reset; server-rendered numbers when JS is off. Reference: `docs/v2/home-page/mock.js`.
- **Acceptance:** Playwright: dragging a hop changes IBU and leaves OG unchanged; Reset restores; axe clean; numbers match `calculateRecipe` on the same inputs.

## H5 · Public home at `/` (signed out)

- **Who / what / seen:** invitees and portfolio readers learn what Krausenbrew does and can test it; seen as sign-ins whose `next` is a starter, plus H6 events.
- **Scope:** the option A layout: hero + workbench (H4), proof strip, how it works, starter cards (H1), ingredient chips. Static, no Supabase call. Copy from `option-a-workbench.html`.
- **Acceptance:** the proof figures come from the golden tests (a test fails if the page's 43/43 or 8/8 differ from the fixture counts); the reference tool is not named (a test greps the built HTML); one h1; no overflow at 390 px; light and dark contrast passes `scripts/check-contrast.mjs`.

## H6 · Starter pages and "Start from this"

- **Who / what / seen:** a brewer can start a recipe from a starter in one click instead of typing it; seen as `client_event` kind **`starter_copied`** `{ slug }`.
- **Scope:** `/starters` and `/starters/<slug>`; signed-out button goes to `/sign-in?next=`; signed-in copies the starter into a new private recipe through the outbox and opens it; migration adding `starter_copied` to `client_event_kind_known`; `/sign-in` honours `next` (same-origin paths only).
- **Acceptance:** pgTAP for the new kind; e2e (supabase job): sign in from a starter, land on the new recipe, its Numbers equal the starter page's; open-redirect test for `next`.

## H7 · Result sliders on the workbench (slice 2)

- **Who / what / seen:** visitors can dial in a target bitterness or strength and see the recipe that gets there; seen through `starter_copied` after use (no anonymous tracking).
- **Scope:** IBU and OG (and colour if H3 ships it) sliders calling the H3 solvers; unreachable targets snap back with a one-line reason.
- **Acceptance:** Playwright: set IBU 45 and the displayed IBU is 45 ± 0.5; the page code contains no brewing arithmetic (ESLint constant rule + review of the diff).

## H8 · Signed-in dashboard at `/`

- **Who / what / seen:** the pilot brewer returns to the last recipe or batch in one click; seen as **`home_continue`** `{ target }` and **`ingredient_started`** `{ kind, id }`.
- **Scope:** Continue, Batches (no status label), Build around (deterministic daily pick), empty states from `ia.md` §5; migration for the two new kinds.
- **Acceptance:** e2e (supabase job): newest recipe shown with numbers equal to the editor's; a staged local edit never shows "Saved"; empty states; pgTAP for the kinds.

## H9 · Public ingredient pages

- **Who / what / seen:** a brewer can start from one hop or malt; seen as `ingredient_started`.
- **Scope:** `/ingredients` and `/ingredients/<kind>/<id>` from `packages/catalog`, "typical values, not yet checked" note, starters using it, "Start a recipe with this" (signed in).
- **Acceptance:** every catalogue row has a page; unknown id returns 404; values rendered match the catalogue JSON.

## Not issues (decided against or deferred)

- Anonymous analytics, waitlist or invite form, opening sign-ups (v1.1 trigger).
- BJCP style names, ranges or fit on public pages (waits for permission).
- "Starter of the week" on the dashboard (the user left it out).

## Regenerating the mockup engine

From the repo root (TypeScript is already a dev dependency):

```bash
npx tsc packages/brew-calc/src/index.ts --ignoreConfig --outDir /tmp/bc --module commonjs --target es2020 --skipLibCheck
```

```bash
node docs/v2/home-page/tools/bundle.cjs /tmp/bc docs/v2/home-page/brew-calc.js
```

```bash
node docs/v2/home-page/tools/catalog.cjs "$PWD"
```
