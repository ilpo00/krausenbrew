# v1 scope and roadmap (phase 5)

> M1 deliverable. Source: [interview.md](interview.md). Exit gate for phase 5: the pilot scope fits in one milestone. It does: **v1 is the pilot build and is milestone M3 · v1 build.** Pilot definition: [pilot.md](pilot.md).

## 1. Principle

**v1 is "my brewhouse": one brewer, one equipment profile, desktop.** Everything that serves other people (sharing, friends' equipment, public recipes) or another device (phone, iPad, RAPT) waits until v1 has carried a real brew day.

## 2. In v1

| # | Capability | What "done" means | Phase 2 status |
|---|---|---|---|
| 1 | **Sign-in** | Google + 6-digit email code. Recipes private | — |
| 2 | **Equipment profile** | One editable profile, preset for Brew Monk 30 L: batch size, losses, efficiency, boil-off | Volume formulas catalogued |
| 3 | **Recipe editor** | Structured entry of fermentables, hops, yeast, misc, mash steps, boil, fermentation temperature. Ingredient search from licensed data + custom ingredients. **Continuous autosave; no edit can be lost** | Data sources licensed per `ingredient-data-sources.md` |
| 4 | **Live calculations** | OG, pre-boil gravity, FG, ABV, IBU (Tinseth), colour (EBC), mash/sparge volumes, strike temperature, BJCP style ranges | 43/43 user recipes match Grainfather |
| 5 | **Substitution** | Replace an ingredient and see the before/after on OG, IBU, colour and style fit | Uses #4 |
| 6 | **Water chemistry** | Source water profile, target profile, salt additions (gypsum, CaCl₂, Epsom, canning salt, baking soda, slaked lime) for mash and sparge; resulting ions, residual alkalinity, SO₄:Cl | 8/9 stored snapshots exact. Baking-soda-only probe missing |
| 7 | **Shopping list** | Ingredient amounts for this batch, copyable/printable | Uses #4 |
| 8 | **Brew-day checklist** | Separate surface from the recipe page. Ordered steps with this batch's amounts; tick off as you go; screen stays awake | — |
| 9 | **Batch log (minimal)** | Brew date, measured OG/FG, notes, attached to the recipe | Data model stores readings per D7 |

**Desktop-first:** designed for a laptop browser; on a phone it must not break, nothing more. See `wiki/decisions/v1-desktop-first.md`.

## 3. Not in v1, and why

| Item | Why not now | When |
|---|---|---|
| Sharing recipes, friends' equipment profiles | "Build v1 to be my brewhouse first" | v1.1, the friends pilot |
| Sign in with Apple | Needs a paid Apple Developer account; no iOS client yet | With iOS |
| iOS / iPadOS: installable PWA, push, offline-first | User brews from a laptop; the controller owns the timers | If needed after v1 |
| Brew-day timers | The Brew Monk controller already has them | Only if a user without a controller asks |
| Water acids, RO dilution, mash-pH prediction | Not used; no pH meter to verify a prediction | Later; acid constants are already a recorded decision |
| Grainfather's recommended-salt solver | Open question to the user; it's a feature, not a displayed calculation | Decide in M2 |
| Import from YouTube/web (AI) | Distinctive, but needs v1's recipe model first | v2 candidate |
| Recipe from leftover hops (AI), ingredient inventory | Needs inventory | v2 candidate |
| RAPT Pill, dry-hop-at-gravity alerts | D7: first integration, after the pilot | v2 candidate |
| BeerXML import/export | Not in the user's loop (no rebrews, recipes typed from video) | v1.x if cheap |
| Store catalogue / stock (kotipanimokauppa.fi) | A data source: needs a licence/terms check first | Unscheduled |
| Recipe versions, batch comparison | User doesn't rebrew | Unscheduled |
| Public recipes, discovery, ratings | Not a growth product | Unscheduled |

## 4. Roadmap

| Stage | Milestone | Content | Exit |
|---|---|---|---|
| Plan | **M1 · High-level plan** | This doc, value prop, pilot definition | This PR merged |
| Design | **M2 · Design sprint** | Wireframes and clickable prototype of the v1 flows: recipe editor (with substitution and water), brew-day checklist, batch log. Phase 3 ADRs in parallel. Close the two water gaps (baking-soda probe, salt solver decision) | Prototype of recipe → brew day walked through by the user |
| Build | **M3 · v1 build** | §2 items 1–9 through the factory; release management | **Pilot round 1 passes** ([pilot.md](pilot.md)) |
| Next | *(no milestone yet)* | v1.1 friends: sharing, re-scaling to another profile. Then v2 candidates from §3 | Created when M3 closes |

Later stages get GitHub milestones when they are scheduled, not before.

## 5. Changes to earlier decisions

- **D6 (PWA first)** → v1 is a desktop-first web app. Recorded in `wiki/decisions/v1-desktop-first.md`.
- **D2 (pilot = user + a couple of friends)** → the first pilot round is the user alone; friends come with v1.1.
- **D3 (Google + Apple + email code)** → v1 ships Google + email code; Apple waits for iOS.
- **Formula catalogue §6** parked water chemistry as post-pilot; the salt and ion part moves into v1.
- The liesi carry-over "timers are wall-clock" stays binding but has no v1 consumer. Wake lock still applies to the brew-day checklist.
