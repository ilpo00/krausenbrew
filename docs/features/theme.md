# Theme

The site has a light and a dark theme (tokens in `app/tokens.css`, the palette picked in [design direction](../m2/design-direction.md)). Until the visitor chooses, it follows the device (`prefers-color-scheme`).

- **Switch in the bar** (`app/theme-toggle.tsx`), signed in and signed out (below 600 px it is inside the Menu, see [Navigation](navigation.md)): a 44 px moon or sun button that switches to the other theme. Its accessible name says which ("Switch to dark theme" or "Switch to light theme"). CSS picks the icon and name, so the server render is right without JavaScript state.
- **Appearance on `/account`** (`app/account/appearance.tsx`): Same as this device, Light or Dark. "Same as this device" clears the choice.
- **Stored** per browser in the `theme` cookie (`light` or `dark`, one year, `SameSite=Lax`), not in the account. The root layout reads it and sets `data-theme` on `<html>`, so a reload never flashes the other theme (`lib/theme.ts`).
- **Serving** has its own larger-contrast colours in `app/serving/serving.module.css`, in both themes; with the New look switch on it uses the v2 tokens instead.

## v2 tokens

`app/tokens-v2.css` holds the type and colour tokens of the [v2 design](../v3/ui/README.md). The brew-day page ([Brew day](brew-day.md)), the recipe page's [reading view](recipes.md#reading-view-v2) and [editing view](recipes.md#editing-view-v2), the [v2 navigation bar](navigation.md#v2-bar), the signed-out [footer](navigation.md) and the public pages ([Home](home.md), [Starters](starters.md), [Ingredients](ingredients.md), sign-in), the [account page](account.md#new-look-view) and [serving](serving.md#new-look-view) use them.

- Every rule starts with `:root[data-ui="2"]` and every property is named `--v2-*`. `data-ui="2"` is on every page when the switch is on, so a reused v1 name would restyle v1 pages.
- Type: `--v2-font` is Gabarito, loaded in `app/layout.tsx` without preload; its class is on `<html>` only with `ui` 2.
- `--v2-foam` and `--v2-on-foam` follow the theme (the two dark blocks must match). `--v2-ink` and `--v2-white` do not.
- **Text on beer:** an element inside a v2 root takes `data-beer="pale"` or `data-beer="dark"` (from `beerTone(srm)`) and sets `--v2-beer` inline from `beerColour(srm)`. The stylesheet then sets `--v2-on-beer` to ink or white, in both themes.
- **Beer colours** are in `lib/recipe/beer-colours.json`: SRM 1 to 40 and `firstWhiteTextSrm`, the first SRM with white text. `lib/recipe/workbench.ts` and the contrast check both read it.

Checks: `node scripts/check-contrast.mjs` (WCAG AA for the tokens, the serving colours and v2: ink or white on every beer colour, and on-foam on foam, in both themes), `e2e/theme.spec.ts` and `e2e/ui-version.spec.ts` (need no secrets).
