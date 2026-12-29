# Krausenbrew wiki — index

Catalog of every page. Read this first for "why" questions. The schema is in `AGENTS.md`.

## Decisions

| Page | What it settles |
|---|---|
| [[calc-engine-owns-the-numbers]] | Every brewing number comes from deterministic code, never an LLM |
| [[grainfather-as-oracle]] | Parity proven by golden fixtures; clean-room rule: Grainfather's code and database never enter the repo |
| [[docs-in-repo]] | Long-term context lives in `wiki/` in the repo, with Obsidian as the reader |
| [[product-name]] | Krausenbrew, the name check, and the one trademark to watch |
| [[water-acid-constants]] | Water acids use correct per-acid constants; Grainfather's stale-constant bug is a recorded deviation |
| [[fg-multi-step-mash]] | FG keeps using the lowest mash step (accepted); no sourced duration rule keeps single-step parity |
| [[v1-desktop-first]] | v1 is a desktop-first web app for one brewhouse; revises D6, narrows D2 and D3 |
| [[v1-stack]] | Next.js on Vercel + Supabase, client-rendered, no server writes of user data; prod on Free with keep-alive + encrypted nightly dump until v1.1 (ADR 0001) |
| [[v1-data-model]] | Versioned JSONB documents, ingredient facts copied into recipes, frozen batch snapshots, catalogue as repo JSON, per-owner RLS with composite FKs (ADR 0002) |
| [[v1-auth]] | Google + 6-digit email code via Supabase; inline re-auth never costs an edit; prod sign-ups closed; domain + email provider before v1.1 (ADR 0003) |
| [[calc-engine-package]] | `packages/brew-calc`: zero deps, runs in the browser under 5 ms, golden fixtures read in place (ADR 0004) |
| [[never-lose-an-edit]] | IndexedDB outbox, versioned whole-document saves, saving device wins with overwritten version kept, S3 events (ADR 0005) |
| [[ai-pipeline-deferred]] | No AI in v1; five commitments for v2 (ADR 0006) |
| [[recipe-creator]] | v2 recipe creator: model proposes intent, engine computes; clone warning; editor hop roles, boil time in the intent, family-default dry-hop rate (ADR 0007, amended #155, #269) |
| [[recipe-model-deepseek-flash]] | The recipe creator's model is DeepSeek Flash via plain `fetch` in JSON mode; off until provider, ceiling and key are set (#167) |
| [[design-direction]] | Malt & hop refined: friendly and easygoing, hop-green accent, near-square inputs, tokens in `app/tokens.css` with an AA contrast check; v2 "Pour" behind a switch |
| [[proof-over-comments]] | Every PR carries proof; minimal code comments; merges delegated to the factory until v1 works (2026-12-03), judgment calls logged in `docs/review-later.md` |
| [[phase-0-decisions]] | Pilot audience, sign-in, dev DB, repo visibility, PWA-first, RAPT, cloud-first, factory as experiment, main protection by convention |
| [[batch-changes]] | A running batch records what was actually brewed (`brewedHops`) beside the frozen snapshot; engine-computed suggestions; recipe untouched |
| [[home-page]] | `/` is a workbench-hero storefront signed out and a dashboard signed in; starters we author; no anonymous tracking (draft, 2026-12-07) |

## Concepts

*(none yet)*

## Entities

*(none yet: no code)*

## Sources

| Page | What it is |
|---|---|
| [[foundations-md]] | Phase plan, stack, open decisions D1–D10 |
| [[phase-2-research]] | Formulas, ingredient data licences, standards, golden-fixture plan |
| [[software-factory-md]] | The agent dev pipeline and its cloud-first adaptation plan |
| [[m1-plan]] | M1 interview, value proposition, v1 scope and roadmap, pilot definition |

## Proposals

*(none yet)*
