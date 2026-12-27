# Building v2

Written for direction A. Issues 1, 3 and 9 stay the same for B or C. Not filed on GitHub yet: the owner picks a direction first.

## Shipping v2 next to v1

One cookie, `ui`, read on the server, the same way `theme` works today (`lib/theme.ts`, `app/layout.tsx`).

- `lib/ui-version.ts` holds `parseUi(cookie)` and `DEFAULT_UI = "1"`. The root layout sets `data-ui` on `<html>`.
- v2 tokens live in `app/tokens-v2.css`, scoped to `:root[data-ui="2"]`, so v1 pages cannot change.
- A page with a v2 picks its view on the server: `ui === "2" ? <RecipeViewV2 /> : <RecipeView />`. Both take the same props, so saving, locks, offline and calculations are untouched.
- A page without a v2 yet keeps its v1 view and v1 tokens. Set `data-ui` per page until all are done, or v1 markup will pick up v2 colours.
- The switch is "New look" on `/account` when signed in, and a footer link when signed out. Both go both ways.
- The v2 font uses `preload: false` until v2 is the default, so v1 visitors do not download it.
- Launch is one line, `DEFAULT_UI = "2"`. Rolling back is the same line. v1 is deleted in its own PR two weeks later.

Rejected: a `/v2` route tree (it breaks links and doubles the routes) and a hosted flag service (a new dependency for one boolean).

## Issues

Size: S is under half a day of review and build, M is about a day. Each is one PR. 2 to 9 need 1; otherwise only the dependencies listed.

| # | Issue | Size | Needs | Done when |
|---|---|---|---|---|
| 0 | Record the pick in `wiki/decisions/design-direction.md` | S | Owner | The record names the direction, type, colours and radii; index and log updated |
| 1 | `ui` cookie, `data-ui`, and the switch signed in and signed out | S | 0 | With no cookie, HTML and screenshots match today's; the switch survives a reload in both states; no flash of the other version |
| 2 | v2 tokens: type, foam, ink and beer colour | S | 1 | `check-contrast.mjs` covers all 40 beer colours, light and dark, at 4.5:1; no v1 token changes |
| 3 | Brew-day step copy: a plain title, one sentence and "how" text for each kind of step | M | none | Every step id from `generateSteps` has copy, proven by a test; no numbers in the copy; a brewer has read it |
| 4 | Brew day v2: one step at a time, Done, Undo, all steps | M | 2, 3 | One current step, title at least 32 px; ticks made in v1 show in v2 and the reverse; offline, wake lock and two-tab tests pass on both; no timer |
| 5 | Recipe page v2, reading: name, amounts, four closed rows, Brew this | M | 2 | At 393 px, name, strength and first malt show without scrolling; every v1 number is at most one tap away |
| 6 | Recipe list and dashboard v2 | M | 2 | Beers of different colours sit together and stay readable; the next batch step comes first; no greeting |
| 7 | Recipe page v2, editing: tap an amount, other actions in one menu, forms on white | M | 5 | Every v1 action is reachable by keyboard and touch; at most one visible control per ingredient at rest; existing editor e2e tests pass on both versions |
| 8 | Public pages v2: home, starters, ingredients, sign-in | M | 2, 6 | Home at 393 px is at most two and a half screens; no label above a heading; one data note, linked |
| 9 | Run the signed-in and signed-out e2e tests on both versions, plus the three personas | S | 4, 5, 8 | CI runs both; persona findings are written down; CI minutes stay inside the budget |
| 10 | Batch, water, equipment, library, account and shopping list v2 | M each | 2 | One PR per page; same checks as 5 and 7 |
| 11 | Make v2 the default, then remove v1 | S | 4 to 10, owner | The default flips in one PR; the removal is a second PR |

**Start with 1, 2, 3 and 4.** Brew day is where v1 is weakest, it is the smallest surface, and one real brew will show whether the direction works before the rest is built.

Worth doing in v1 now, whatever the pick: remove the competitor's name at `app/recipes/[id]/messages.ts:74`.
