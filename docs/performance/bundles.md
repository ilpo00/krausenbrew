# JavaScript on the public pages (#211)

What the JavaScript on the three public pages holds, what moved, and the before and after numbers. Numbers are Lighthouse transfer sizes from `npm run perf` (3 runs, median, same environment as [baseline.md](baseline.md)); chunk sizes are gzip sizes of the files in `.next/static/chunks` after `npm run build`.

## Method

1. `npm run build`, then `next start`. For each page, listed the `<script src>` tags in the served HTML and gzipped each file to get its transfer size.
2. Identified a chunk by its first bytes and by searching it for module names (`@supabase/supabase-js`, the nav link list, the starter catalogue data). No analysis tool was installed; the commands were one-offs and nothing was added to `package.json` or `package-lock.json`.
3. Cross-checked against the `Script` rows of Lighthouse's network-requests audit via `npm run perf`.

The polyfill chunk (about 39 KB gzip, `nomodule`) appears in the HTML but a modern Chromium does not download it, so it is not in the Lighthouse number.

## Shared chunks

Loaded on every page, signed out or in:

| chunk | gzip KB | what it holds |
|---|---|---|
| `3f59...` | 70 | React, React DOM and the Next client bootstrap |
| `3vtp...` | 36 | Next app router client: navigation, `next/link`, prefetching |
| `162r...` | 10 | server-action and RSC client plumbing |
| `13-r...` | 7 | Next and React runtime helpers |
| `0p9j...` | 7 | both navs: `PublicNav` and the signed-in `NavLinks` (one chunk, because the root layout imports both) |
| `turbopack-...` | 4 | the Turbopack runtime |
| `34uj...` | 4 | Next's built-in error UI |

That is about 140 KB, which is the whole of `/ingredients`.

## Before and after

| page | JS KB before | JS KB after | change | target (-25%) |
|---|---|---|---|---|
| `/` | 238 | 161 | -32% | 179 |
| `/starters/citra-pale-ale` | 228 | 146 | -36% | 171 |
| `/ingredients` | 143 | 143 | 0% | 107 |

## `/`

Before: the shared chunks plus a 69 KB chunk holding `@supabase/supabase-js` and the outbox (`lib/outbox/browser`), a 12 KB chunk with the dashboard's `ContinueRecipe`, a 8 KB chunk of equipment validation and `computeNumbers`, and the Workbench with the starter catalogue data (4 KB).

The supabase chunk, the dashboard chunk and the validation chunk came in because the home page, signed out, still statically imported the signed-in `Dashboard`, which imports `ContinueRecipe`, `NewRecipeButton` and `StartIngredientButton`. Next loads every client module a route imports, whether or not it renders.

After: the three dashboard client components are loaded with `next/dynamic` (`app/dashboard-lazy.tsx`, `app/ingredients/[kind]/[id]/start-button-lazy.tsx`). Left on a signed-out visit: the shared chunks, the Workbench (11 KB) and the catalogue data (4 KB).

## `/starters/citra-pale-ale`

Before: the same 69 KB supabase chunk, plus an 8 KB validation chunk, because the page imported `StartButton` (outbox and `copyStarter`) even though a signed-out visitor gets a sign-in link.

After: `StartButton` is loaded with `next/dynamic` (`start-button-lazy.tsx`). Left: the shared chunks, the catalogue data (4 KB) and a 2 KB page chunk.

## `/ingredients`

143 KB, all of it the shared chunks. The page has no client component of its own. Nothing a public page imports can be removed without removing React, the router or the nav.

**Shortfall.** The target of 107 KB is not reachable here: reaching it needs about 36 KB off the shared chunks, which are React DOM and the Next router and which the issue rules out replacing. The one candidate left is the 7 KB nav chunk, where the signed-in `NavLinks` ships to signed-out visitors; moving it behind a lazy import saves under 1 KB of its own code and the rest is `next/link` and `usePathname`, which the public nav needs too. Not done. The limit recorded in `scripts/perf.test.ts` for this page is the measured 143 KB.

## Other pages

The recipe list, recipe editor and batch pages were re-measured and are unchanged (222, 261 and 239 KB JS). Their rows in `results.json` hold the baseline values. The dashboard (signed-in `/`) went from 238 to 256 KB JS and from 30 to 36 requests: it now fetches `ContinueRecipe`, `NewRecipeButton` and `StartIngredientButton` as separate chunks instead of bundling them with the page. Its `results.json` row still holds the baseline value (238 KB).

## Behaviour

The signed-in start buttons import their handler after mount. While their chunk loads they show the same label, `aria-disabled`, so they are never a dead enabled control; the layout slot is the same size. `ContinueRecipe` and `NewRecipeButton` keep server rendering.
