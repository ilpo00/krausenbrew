# Theme

The site has a light and a dark theme (tokens in `app/tokens.css`, the palette picked in [design direction](../m2/design-direction.md)). Until the visitor chooses, it follows the device (`prefers-color-scheme`).

- **Switch in the bar** (`app/theme-toggle.tsx`), signed in and signed out (below 600 px it is inside the Menu, see [Navigation](navigation.md)): a 44 px moon or sun button that switches to the other theme. Its accessible name says which ("Switch to dark theme" or "Switch to light theme"). CSS picks the icon and name, so the server render is right without JavaScript state.
- **Appearance on `/account`** (`app/account/appearance.tsx`): Same as this device, Light or Dark. "Same as this device" clears the choice.
- **Stored** per browser in the `theme` cookie (`light` or `dark`, one year, `SameSite=Lax`), not in the account. The root layout reads it and sets `data-theme` on `<html>`, so a reload never flashes the other theme (`lib/theme.ts`).
- **Serving** has its own larger-contrast colours in `app/serving/serving.module.css`, in both themes.

Checks: `node scripts/check-contrast.mjs` (WCAG AA for the tokens and the serving colours), `e2e/theme.spec.ts` (needs no secrets).
