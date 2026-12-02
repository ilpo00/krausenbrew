# Information architecture and core flows (v1)

> M2 workstream 1, issue #19. **Draft 2026-11-22, answers 2026-12-02.** §6 questions 1–4 are answered; §7 conflict 1 is decided (AI stays in v2), 2–3 are proposals carried into spec refinement.

## 1. Principles

1. **One recipe page does the 15–30-minute job.** Entering, adapting, substituting and water all happen on the recipe, with the numbers always in view. No wizard, no save button.
2. **Brew day is a different place.** It belongs to a *batch*, not to the recipe page, and shares no components with it (liesi carry-over).
3. **A batch freezes the recipe.** Starting a brew copies the recipe as it was; later edits to the recipe don't rewrite what was brewed.
4. **Laptop first.** Two-column layouts are fine; the phone just mustn't break ([[v1-desktop-first]]).

## 2. Sitemap

```
/                      Home when signed in (continue, active batch, recent recipes), /sign-in otherwise
/sign-in               Google or 6-digit email code
/recipes               Recipe list + "New recipe"
/recipes/new           Creates an empty recipe, redirects to /recipes/:id
/recipes/:id           Recipe editor: ingredients, process, live numbers, substitution
/recipes/:id/water     Water (own page): pick or add a source profile, pick or add a target profile,
                       or take the proposed target for the style; salts, resulting ions (numbers panel stays)
/recipes/:id/shopping  Shopping list for this batch size (copy / print)
/batches               Batches list (brew date, recipe, measured OG/FG)
/batches/:id           Batch log: brew date, measured OG/FG, notes
/batches/:id/brew      Brew-day checklist (separate surface, wake lock)
/equipment             The one equipment profile (Brew Monk 30 L preset)
/library/water         Saved source and target water profiles
/library/ingredients   Custom ingredients
/account               Sign-out, data export later
```

**Top navigation:** Krausenbrew (→ Home) · Recipes · Batches · Equipment · Library · account menu. The brew-day page hides the navigation and shows only the checklist and an exit.

## 3. Core flow: found recipe → brewed batch

| Step | User does | Screen | Capability |
|---|---|---|---|
| 1 | Clicks "New recipe", gives a name and picks a style | /recipes → /recipes/:id | #12, #11 |
| 2 | Types fermentables, hops, yeast, mash steps from the video | /recipes/:id | #12, #11 |
| 3 | Watches OG/IBU/colour/volumes and style fit update as they type | /recipes/:id numbers panel | #13, #7 |
| 4 | Swaps an ingredient the shop doesn't have; sees before/after; accepts | /recipes/:id ingredient row → swap panel | #14 |
| 5 | Picks or adds a source profile; picks a target, adds a new one, or accepts the proposed target for the style; adds salts | /recipes/:id/water | #15, #8, #25 |
| 6 | Opens the shopping list, copies it, goes to the shop | /recipes/:id/shopping | #16 |
| 7 | On brew day clicks "Brew this": a batch is created from a snapshot of the recipe | → /batches/:id/brew | #17, #18 |
| 8 | Follows and ticks the checklist on the laptop | /batches/:id/brew | #17 |
| 9 | Records measured OG, later FG and notes | /batches/:id | #18 |

Before step 1, once: sign in (#9) and check the equipment profile (#10).

## 4. Screen inventory

| Screen | Main content | States to design | Issues |
|---|---|---|---|
| Sign-in | Google button, email → 6-digit code | code sent, wrong code, expired code | #9 |
| Recipe list | Name, style, OG, IBU, ABV, last edited | empty (first run), many recipes | #12 |
| Recipe editor | Header (name, style, batch size from profile); sections: fermentables, hops, yeast, misc, mash, boil, fermentation, notes; **numbers panel** (OG, FG, ABV, IBU, EBC, volumes, style ranges) | empty recipe, saving/synced indicator, offline/expired-session "edits kept" state, out-of-style values | #12, #13, #11 |
| Ingredient picker | Search across licensed data + custom; "add custom" | no results, custom created | #11 |
| Swap panel | Current vs candidate ingredient, before/after numbers, keep-IBU option for hops | no candidates, accept, cancel | #14 |
| Water | Source profile (pick / add own), target profile (pick / add own / **proposed for the style**), mash + sparge salts, resulting ions vs target, RA, SO₄:Cl | no profile chosen, proposed target accepted, over target | #15, #8, #25 |
| Shopping list | Grouped list with amounts, copy, print | — | #16 |
| Brew-day checklist | Ordered steps generated from the recipe, each adjustable (edit, add, remove, reorder), with batch amounts, ticked state, current step emphasised | resumed after reload, step edited, finished | #17 |
| Batch log | Brew date, measured OG/FG vs predicted, notes, link to the snapshot recipe | no readings yet | #18 |
| Batches list | Date, recipe, OG/FG | empty | #18 |
| Equipment | All profile fields, preset reset | changed-profile warning (recipes rescale) | #10 |
| Library: water / ingredients | Saved profiles, custom ingredients | empty | #15, #11 |

## 5. Data objects behind the screens

`equipment_profile` 1—n `recipe` · `recipe` 1—n `batch` (with a frozen recipe snapshot) · `batch` 1—n `reading` (value, time, source; RAPT-ready per D7) · `water_profile` (source/target) · `custom_ingredient`. All owned by one user, private by RLS. The data-model ADR (#23) owns the details.

## 6. Open questions for the user

1. ~~**Batch snapshot**~~ **Answered 2026-11-23:** "Brew this" freezes a copy (recipe, equipment, water, engine outputs). It can be refreshed until the first checklist tick (ADR 0002, PR #27).
2. ~~**Water: own page or section?**~~ **Answered 2026-12-02: own page** (`/recipes/:id/water`). It lets you add your own source water profile and your own target profile, and offers a **proposed target profile** for the recipe's style.
3. ~~**Substitution: inline or side-by-side?**~~ **Answered 2026-12-02: inline** on the ingredient row, with the before/after panel.
4. ~~**Brew-day steps: generated only, or your own?**~~ **Answered 2026-12-02: manual adjustment on pretty much every step and part of the recipe.** Generated steps are the baseline; every step and recipe part can be adjusted, with real-time recalculation of the outcome and **subtle warnings** when a value drifts outside the target style's range.

## 7. Conflicts raised by the answers (need a decision)

1. **"The AI-generated recipe is the baseline" contradicts ADR 0006 and the v1 scope.** ADR 0006 (accepted 2026-11-23) defers all AI to v2, and v1's core flow (§3) is *typing in a recipe found online*. If the AI baseline is in v1, ADR 0006, [[ai-pipeline-deferred]], the v1 scope and the pilot metric S2 (under 10 minutes to enter and adapt) all change, and v1 needs an AI pipeline, prompt evaluation and a cost ceiling. **Coordinator's recommendation:** keep v1 as designed (typed-in or blank recipe as the baseline) and design the editor so an AI-proposed draft can later drop into the same "baseline + manual adjustment" flow unchanged. The recipe-generation benchmark (round 2) decides whether v2's generator is worth building. **Decided 2026-12-02: AI stays in v2** (ADR 0006 unchanged). v1's baseline is a typed-in or blank recipe; the editor is designed as "baseline + manual adjustment" so a v2 AI draft enters the same flow.
2. **"Proposed target profile" is a new v1 feature.** It needs a licensed source of style-to-water targets (invariant 3) or user-defined defaults per style. It is separate from the recommended-salt solver (#25): proposing a *target* is not computing the *grams* to reach it. **Decided 2026-12-02:** v1 ships our own small style → target table, each row citing a public source; the salt solver stays a #25 decision.
3. **Subtle warnings** need the style ranges (BJCP, #11) available for every number shown, and the brew-day adjustments must recompute from the frozen batch snapshot (ADR 0002) without changing the recipe. Specs #13, #15 and #17 get these criteria at refinement.

## 8. Answers 2026-12-02 (wireframe review)

1. **Equipment values are edited only on the Equipment page.** The recipe editor shows efficiency, boil-off and losses read-only with a link. No per-recipe or mid-brew equipment overrides.
2. **Brew-day adjustments are batch only.** The recipe is never changed from `/batches/:id/brew`.
3. **Proposed water target:** our own cited style → target table (see §7.2).
4. **Home page added** (`/`, wireframe `home.html`): the user found navigation missing; `/` is no longer a bare redirect.
