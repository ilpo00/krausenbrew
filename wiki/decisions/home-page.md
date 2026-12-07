---
type: decision
status: draft
updated: 2026-12-07
sources: [m1-plan]
tags: [design, home-page, v2, marketing, starters]
---

# Home page: workbench hero for visitors, dashboard for the brewer

`/` is two pages: signed out, a storefront whose hero is a live recipe the visitor can change with sliders; signed in, a dashboard (continue, batches, build around). Full brief, IA, mockups and build issues: `docs/v2/home-page/`.

## Decision (the user, 2026-12-07; status draft until the PR merges)
- Audience until v1.1: invitees and portfolio readers. The only way in is **Sign in**; no invite form, no waitlist.
- Layout option A ("workbench hero") over B (recipe site first) and C (two doors).
- Proof by doing: sliders on ingredients first, then sliders on results (IBU, OG, colour) backed by solvers in `packages/brew-calc`, never page arithmetic ([[calc-engine-owns-the-numbers]]).
- The creativity side is starter recipes authored by Krausenbrew from catalogue ingredients, plus public ingredient pages. No public user recipes; private by default still holds.
- No anonymous measurement. Use is seen after sign-in through new `client_event` kinds: `starter_copied`, `home_continue`, `ingredient_started`.
- Public copy never names the reference tool ([[grainfather-as-oracle]]); no BJCP style data on public pages until permission.

## Consequences
- Before v1.1 nobody can tell whether the storefront persuades anyone; its value until then is mostly portfolio.
- Starters are content to maintain; a test keeps their engine numbers inside sanity bounds.

Related: [[design-direction]], [[v1-auth]], [[v1-desktop-first]].
