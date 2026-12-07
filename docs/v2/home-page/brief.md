# Design brief: the Krausenbrew home page (`/`)

> v2 design, 2026-12-07. Interview with the user in this session; decisions are in §9. Structure and states: [ia.md](ia.md). Build issues: [issues.md](issues.md). Mockups: the HTML files in this folder (open them in a browser; numbers are live from the real calc engine).

## 1. Problem

`/` is a bare `<h1>`. A brewer who lands on Krausenbrew learns nothing about what it does, why to trust it or where to start, and a signed-in brewer has no place that picks up where they left off. The user's framing has two halves: a **storefront** that markets the tool, and a **recipe site** that sparks the next brew.

## 2. Audience (decided)

| Who | When they see `/` | What they want |
|---|---|---|
| **Invitees** (friends, v1.1) | Signed out, first visit from a link | "What is this, and is it worth moving my recipes?" |
| **Portfolio readers** | Signed out | "What does it do, how was it built, is it real?" |
| **The pilot brewer** (signed in) | Every session | "Get me back to my recipe or batch; give me an idea" |

Production sign-ups stay closed until v1.1 ([[v1-auth]]). The public page therefore has **one way in: Sign in** (decided; no invite form, no mailto). When sign-ups reopen, the button label and one sentence change; the layout does not.

## 3. Value proposition

The hero carries the M1 landing paragraph (`docs/m1/value-proposition.md` §5), with the reference tool unnamed:

> **Turn a recipe you found into a brew day on your system.** Type it in once. Krausenbrew scales it to your equipment, swaps what your shop doesn't stock and builds your water, with every number worked out as you type. Then brew it from a clear checklist.

Supporting proof, in this order: the numbers are right (43/43 recipe fixtures and 8/8 water snapshots against an established brewing calculator, tests public), no edit is ever lost (ADR 0005), it is free.

## 4. Solution, as an experience

**Public page (option A, "workbench hero").** The pitch sits beside a working recipe. The visitor drags a hop slider and watches IBU, OG, ABV and colour move, computed in the browser by `@krausenbrew/brew-calc`, the same engine the app uses. Below: the proof strip, three steps from video to brew day, six starter recipes, and "build around" one hop or malt. Every starter opens as a read-only page with the same workbench and a "Sign in to start from this" button that copies it into the account.

**Signed-in page (separate dashboard).** "Welcome back", a Continue panel (last edited recipe with its live numbers), Batches (brew date, expected OG, latest reading, links to batch log, brew day and shopping list) and one "Build around" ingredient. No marketing.

## 5. Experience principles

1. **Show, don't claim.** Every claim on the page is either something the visitor can do (drag a slider) or a test they can open. No unmeasured numbers ("0 lost edits" was cut from the mockup for that reason).
2. **The engine owns every number, even here.** The workbench, cards and dashboard call `calculateRecipe`; the page never stores or hard-codes OG, IBU, ABV, EBC or volumes. A slider on a *result* (slice 2) calls a solver in `packages/brew-calc`, not page code.
3. **One action per audience.** Signed out: Sign in (primary) or browse starters (link). Signed in: open the last recipe. Nothing else competes.

## 6. Aesthetic direction

- **Philosophy:** warm brewing magazine on the existing "Malt & hop, refined" direction ([[design-direction]]).
- **Tone:** friendly, easygoing, exact numbers; second person, plain verbs.
- **Reference points:** a good food-recipe site's cards and generous type; the workbench card is the only "instrument".
- **Anti-references:** SaaS gradient heroes, feature-icon grids, stock photos of beer, review stars, countdowns, fake scarcity.
- **Tokens:** `app/tokens.css` is enough. No new colours, radii or type sizes; one display size (`clamp(2rem, 4.5vw, 3.25rem)`) is used in the hero and goes in as a token if the build needs it in more than one place. The beer-colour swatch is a display mapping from the engine's SRM, not a token. Light by default, dark follows the OS, as the app already does.

## 7. Success measures

The user decided **not to track anonymous visitors**. What we can see is what happens after sign-in:

| Who benefits | What they can do afterwards that they could not before | How we see it used |
|---|---|---|
| Invitee / pilot brewer | Start a recipe from a starter in one click instead of typing it in | New `client_event` kind `starter_copied` (`{ slug }`) on each copy; count per week |
| Pilot brewer | Get back to the last recipe or batch from `/` in one click | New kind `home_continue` (`{ target: "recipe" | "batch" }`) |
| Pilot brewer | Start a recipe from an ingredient | New kind `ingredient_started` (`{ kind, id }`) |
| Portfolio reader / invitee | Understand and test the tool before signing in | **Not measurable** by decision; review qualitatively with invitees in v1.1 |

Each new kind is added to the `client_event_kind_known` check and to `pilot_s3`-style reporting in its own issue. Target for the pilot round: at least one recipe started from a starter, and `/` used as the entry point (a `home_continue` event) in most weeks the brewer brews.

**Candid risk:** with no anonymous measurement and sign-ups closed, we will not know whether the storefront persuades anyone until invitees arrive. The storefront's value before v1.1 is mostly portfolio. That is an accepted trade-off, recorded in `docs/review-later.md`.

## 8. Constraints

- **Calc invariant:** numbers only from `@krausenbrew/brew-calc` or clearly labelled examples ([[calc-engine-owns-the-numbers]]). The proof strip's "43 / 43" and "8 / 8" are test results, read from `npm run test:golden` output (2026-12-07); the build issue must keep them in sync (generated, or checked by a test).
- **Reference tool unnamed** in all copy. "An established brewing calculator" only.
- **Data licences:** starters use only `packages/catalog` ingredients (all `verified: false`, shown as "typical values, not yet checked against a cited source"). Style words are plain descriptions ("Hoppy pale ale", "Dark ale"); **no BJCP names, numbers or ranges** and no style-fit marker on the public page until BJCP permission is granted (`docs/m3/bjcp-permission-email.md`).
- **Privacy:** recipes are private by default. Starters are our own authored content, not user recipes; "Start from this" creates a private copy. Nothing a user writes appears on the public page.
- **Starter recipes are authored by Krausenbrew** from general brewing knowledge, in the repo, reviewed like code. They are starting points, not award recipes, and say so.
- **Performance:** the public page is static (no Supabase call when signed out). The engine is ~24 KB unminified and runs under 5 ms ([[calc-engine-package]]).
- **Security:** no new third-party scripts; the CSP (#106) stays as is. The mockups load Nunito from Google Fonts only because they are static files; the app already self-hosts it through `next/font`.
- **Accessibility:** WCAG 2.1 AA, as the app. Sliders are native `<input type="range">` with labels and an `<output>`; the numbers region is `aria-live="polite"`; colour is never the only carrier (the swatch is decorative, EBC is printed). Keyboard: Tab through sliders, arrows change values, Reset is a button. No horizontal overflow at 390 px (checked on all mockups).
- **Desktop first**, phone must not break ([[v1-desktop-first]]).

## 9. Decisions made in this session (the user, 2026-12-07)

| # | Question | Answer |
|---|---|---|
| 1 | Audience while sign-ups are closed | Invitees and portfolio readers |
| 2 | Signed-in `/` | A separate dashboard, no marketing |
| 3 | What fills the creativity side | Starter recipes we author + ingredient browsing |
| 4 | Proof of correctness | Live mini recipes with sliders on ingredients **and** on calculated values, on the public page |
| 5 | Anonymous measurement | None; measure after sign-in only |
| 6 | Hero message | "Turn a recipe you found into a brew day on your system" |
| 7 | Starter pages for signed-out visitors | Yes, full read-only page |
| 8 | Tone | Warm brewing magazine |
| 9 | Slider order | Ingredient sliders first; result sliders (IBU, OG, colour) second, each a tested solver in `brew-calc` |
| 10 | How outsiders get in | Sign-in button only |
| 11 | Dashboard content | Continue last recipe, active batches, ingredient spark (no starter of the week) |
| 12 | Layout direction | **Option A, workbench hero** (B and C kept as mockups) |

## 10. Component inventory

| Component | Status | Notes |
|---|---|---|
| Public top bar (brand, Starters, Ingredients, How it works, Sign in) | New | `AppNav` shows only for signed-in pages; this is its signed-out twin |
| Workbench (ingredient sliders, numbers, Reset) | New | Client component calling `calculateRecipe`; shared by `/` and `/starters/<slug>` |
| Result sliders (IBU, OG, colour) | New, slice 2 | Needs solver functions in `packages/brew-calc` |
| Numbers strip | Modify | The recipe editor's Numbers cells, restyled compact; same formatting helpers |
| Starter card | New | Engine numbers, colour swatch from SRM |
| Proof strip | New | Values from the golden test run, not typed in |
| Ingredient chips | New | From `packages/catalog`; link to the ingredient page |
| Dashboard panels (Continue, Batches, Build around) | New | Reads the owner's newest recipe and batches |
| Buttons, links, focus ring | Exists | `base.css` and tokens |

## 11. Out of scope

- Opening sign-ups, an invite or waitlist form, email capture.
- Public user recipes, publishing, sharing, ratings, comments.
- BJCP style names, ranges and style-fit on public pages.
- AI import or generation (v2 later, ADR 0006).
- Analytics of any anonymous kind; cookies; marketing pixels.
- Prices, shop links, stock.
- A redesign of the signed-in app navigation beyond adding "Starters".
