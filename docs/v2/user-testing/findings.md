# Simulated user testing: findings

Personas and paths: [personas.md](personas.md). Build: main at `1b307fa`, `next start` on localhost, 375 px viewport unless noted.

Verdicts: **works**, **friction**, **broken**.

## Run 1, signed out (2026-12-08)

Local Supabase was not available (Docker Desktop hung), so this run covers only the public pages. The signed-in lifecycle (recipe, equipment, shopping list, brew day, batch) is still to run.

| # | Persona | Where | What happened | Verdict |
|---|---|---|---|---|
| 1 | Aino | public nav, 375 px | The bar wraps to two rows; "How it works" and "Sign in" sit on a second line under the logo. No horizontal scroll. | friction |
| 2 | Aino | `/starters` | Cards show name, style and blurb but no OG/IBU/ABV; the home page's starter cards do show them. A first-timer can't compare strength without opening each one. | friction |
| 3 | Aino | `/starters/citra-pale-ale` | Shows ingredients and numbers but no mash temperature, boil time or fermentation. The home workbench shows "mash 67 °C" for the same beer. She can't see what brew day involves before signing in. | friction |
| 4 | Aino | starter page vs home | The same Citra addition is "Hop stand 20 min" on the starter page and "whirlpool 20 min" on the home workbench. | friction |
| 5 | Aino, Laura | starter, ingredient pages | "Typical values, not yet checked against a cited source" on every page. It's honest, but to a first-timer it reads as "don't trust this". | friction |
| 6 | Mikko, Laura | `/ingredients` | 58 ingredients in all: 20 hops, 26 fermentables, 13 yeasts, with no search or filter. Common modern hops are missing (Nelson Sauvin, El Dorado, Strata, Idaho 7, Motueka, Sabro). Mikko's house IPA would hit a gap at once. | friction (v3 scope) |
| 7 | Mikko | `/ingredients` | Crystal malts are named in °L ("Crystal malt, 40 L") in an app that shows colour in EBC. | friction |
| 8 | Laura | `/ingredients/hop/citra` | Only alpha acids and purpose. No aroma notes, no substitutes (the app has a substitution engine), no dry-hop rate guidance. The page can't give her ideas. | friction |
| 9 | Laura | `/ingredients/hop/citra` | Sign-in link is `next=/ingredients/hop/citra` with no `start=1`, unlike the starter page's `?start=1`. After signing in she probably has to click again. Verify signed in. | to verify |
| 10 | all | `/`, `/starters`, starter, `/ingredients`, Citra | No horizontal overflow at 375 px. | works |

## Run 2, Aino signed in (2026-12-09)

Local Supabase (scratch copy on shifted ports, because another project's stack held the default ports), app built against it, 375 px viewport, test account `aino@example.test` signed in with the Mailpit code.

| # | Where | What happened | Verdict |
|---|---|---|---|
| 11 | sign-in from a starter | `Sign in to start from this` → code → lands in her own copy of the recipe, no extra clicks (the `kb_next` cookie works). | works |
| 12 | first recipe, no equipment yet | The new copy shows "Set up your equipment to see the numbers" and dashes for every number, though the starter page showed OG 1.056 for the same beer. Visiting `/equipment` once (no Save press) creates the Brew Monk profile and the numbers appear. A first-timer has to find that detour; the recipe could create the default profile itself. | friction |
| 13 | first recipe | The page is one long form: water, a six-row salt table, misc, fermentation, before she reaches the buttons. "No styles yet. Add one in your library" shows in the style picker, so the style field is useless to a new user. | friction |
| 14 | batch size 23 → 20 L | Ingredients stay as they are, so the beer becomes OG 1.064, 6.4 %, 39.7 IBU: a different, stronger beer. The home page promises "scales it to your equipment", but nothing scales the recipe to the batch size. This is the one Aino would get wrong without noticing. | friction (v3 scope) |
| 15 | Brew this → batch page | Batch is created, numbers are frozen, links to brew day and shopping list work. | works |
| 16 | shopping list | Amounts correct (118 g Citra, 1 pack yeast). Hops are summed into one line, so she can't tell which 40 g is for the hop stand and which 60 g for the dry hop. | friction |
| 17 | brew day | 11 steps in a sensible order, 44 px targets, no overflow at 375 px. No timers (a deliberate v1 call, review-later row 49, "the controller owns them"). Dry hop is the last step with no day or duration; the starter has no fermentation steps, so nothing tells her when to dry hop, how long to ferment or when to bottle. | friction (timers: v3 scope) |
| 18 | readings | OG and FG readings save; measured ABV (6.4 %) is calculated from them. | works |
| 19 | batch lifecycle | There is no way to mark a batch finished. After FG is entered it stays on the dashboard with "Brew day" and "Shopping list" links forever. "Follow the batch to completion" has no completion. | friction (v3 scope) |
| 20 | dashboard | "Welcome back" for a first-session user; "Continue" shows the recipe and the batch correctly. | works |

## Run 3, Mikko and Laura signed in (2026-12-09)

Desktop viewport (800 × 600 pane). Both ran under one test account, `mikko@example.test`, because the creator and editor do not depend on who is signed in. The fake model answers only its fixture prompts, so the creator run used "a dry stout"; the real model is not exercised here. Not run: Mikko's custom malt, water salts, hop substitution and the second device for Laura's outbox test (covered by e2e), and the "like Guinness" clone warning (covered by `e2e/recipe-creator.spec.ts`).

| # | Persona | Where | What happened | Verdict |
|---|---|---|---|---|
| 21 | Mikko | new blank recipe | Same equipment detour as Aino (#12): numbers stay dashes until he opens `/equipment`. Confirmed on a blank recipe, so it is not specific to starters. | friction |
| 22 | Mikko | fermentable picker | Type "pale ale", Enter, the focus lands in the amount field: a complete keyboard flow. | works |
| 23 | Mikko | hop picker, "nelson" | "Nothing matches. Try another word." and nothing else. The library supports custom ingredients, but the picker does not say so or link to it. With a 20-hop catalogue (#6) this is the first wall an experienced brewer hits. | friction |
| 24 | Mikko | own recipe | The IBU / OG / EBC target sliders exist only on the home workbench and the starter pages. On his own recipe there is no "fit to target" at all, though the solvers are in `brew-calc`. | friction (v3 scope) |
| 25 | Mikko | same recipe in two tabs | The second tab shows "open for editing in another tab… edit here instead" and no data is lost. | works |
| 26 | Laura | `/recipes/create` | No place for the leftover hops as a list: only a free-text reference box, so the 80 g limit is a sentence the model may ignore (the API's `ingredients[].maxG` has no field, and the solver does not enforce it anyway). "Dry-hop rate (g/L)" is up front for someone who brews a few times a year. | friction |
| 27 | Laura | `/recipes/create` | Nothing says the prompt is sent to a third-party model. | friction (privacy notice still open) |
| 28 | Laura | creator preview | Rationale, ingredients, engine numbers and the aimed-at targets in one screen, with "Save as recipe" and "Try again". | works |
| 29 | Laura | saved creator recipe | The rationale ("Roasted barley gives the colour…") is gone after saving, and the recipe has no notes field, so the "why" does not survive. A mash step and a 19 °C / 14 day fermentation step are added, which the starters lack (#17). | friction |
| 30 | Laura | creator failure | "The creator couldn't write a draft. Try again." For a prompt the fake could not answer; the real model's failures read the same. No cause, no "change the prompt" hint. | friction |
| 31 | Laura | delete | The dialog names the recipe, says what goes with it and that it cannot be undone. | works |
