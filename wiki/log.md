# Krausenbrew wiki — log

Append-only. Newest at the bottom.

## [2026-11-17] init | wiki created
Schema adapted from liesi. Ingested foundations, phase-2 research and the software-factory plan. Recorded four settled decisions: calc engine owns the numbers, Grainfather as oracle, docs in repo, product name.

## [2026-11-17] decision | Grainfather engine reconstruction stays local
Added the clean-room rule to [[grainfather-as-oracle]]. `docs/phase-2/grainfather-engine.md` stays git-ignored for good.

## [2026-11-17] decision | Phase 0 answers D2–D10
Recorded in [[phase-0-decisions]]. D8 (monetisation) is deferred; D6 (PWA first) needs a platform analysis before phase 3.

## [2026-11-17] decision | D3 fallback is an email code
Magic link replaced by a 6-digit email OTP, per the PWA analysis (N5). Updated [[phase-0-decisions]].

## [2026-11-21] decision | main protected by convention until pilot
No GitHub Pro yet. Added D11 to [[phase-0-decisions]]; factory B5 closed.

## [2026-11-21] decision | water acids use correct constants
Grainfather keeps the previous acid's normality and anion weight when the acid type changes. The user chose correct per-acid constants. Recorded in [[water-acid-constants]], linked from [[grainfather-as-oracle]].

## [2026-11-22] ingest | M1 high-level plan
Ingested `docs/m1/` as [[m1-plan]]: value proposition, v1 scope and roadmap, pilot definition, from a four-round interview.

## [2026-11-22] decision | v1 is desktop-first, for one brewhouse
Recorded [[v1-desktop-first]]: revises D6 (PWA first), narrows D2 (pilot round 1 = user alone) and D3 (no Apple sign-in until iOS). Updated [[phase-0-decisions]].

## [2026-11-23] decision | Phase 3 ADRs 0001–0006 accepted
The user accepted the six ADRs in `docs/phase-3/adr/` and answered Q1–Q8. All match the ADRs' defaults except Q1: prod Supabase stays on Free for round 1 with a keep-alive and an encrypted nightly dump, Pro from v1.1. Summarised in [[v1-stack]], [[v1-data-model]], [[v1-auth]], [[calc-engine-package]], [[never-lose-an-edit]] and [[ai-pipeline-deferred]]; inbound links added from [[calc-engine-owns-the-numbers]], [[v1-desktop-first]] and [[phase-0-decisions]].

## [2026-12-02] research | water acid constants sourced
Per-acid normality and anion weights for lactic 88/80 %, phosphoric, sulfuric and hydrochloric 10 % are now in `docs/phase-2/formula-catalogue.md` §6.1, each with a public density source. This closes the open item in [[water-acid-constants]].

## [2026-12-02] decision | every PR carries proof; the user verifies; minimal comments
The user's hard rule, recorded in [[proof-over-comments]]. PR template, builder, reviewer-code and approver (always ESCALATE) updated; the 95 % autonomy forecast in `docs/factory-workflow.md` §2.3 is superseded.

## [2026-12-02] decision | no Rust; AI stays in v2
The user accepted `docs/research/rust-evaluation.md`: TypeScript stays, with four reopen triggers, recorded in [[v1-stack]]. The user also kept the AI-generated baseline recipe in v2; [[ai-pipeline-deferred]] notes the editor is designed so a v2 AI draft drops into the same flow.

## [2026-12-02] decision | design direction: Malt & hop, refined
The user picked C with less rounding (inputs almost square) and a friendly, easygoing tone. Recorded in [[design-direction]]; tokens in `app/tokens.css`, contrast check `scripts/check-contrast.mjs`.

## [2026-12-03] decision | merges delegated until v1 works
The user delegated merging to the factory and coordinator until v1 works. [[proof-over-comments]] rule 2 is relaxed; proof stays mandatory; every call made without the user is logged in `docs/review-later.md`. Water: no salt solver in v1, #8 proceeds before the baking-soda probe.

## [2026-12-04] update | batch snapshot and readings built (#18)
Noted in [[v1-data-model]]: snapshot fully frozen by a trigger, no refresh window yet; readings insert-only.

## [2026-12-05] decision | public repository, merge by rule, leaner factory
The repository went public after a gitleaks scan of all history. [[proof-over-comments]]: the approver agent became `job decide`, and `job merge` waits for CI. One UX/UI reviewer, two rounds, per-agent effort, `factory/lessons.md`. Details: `docs/m3/factory-qc-2026-12-04.md`.

## [2026-12-07] decision | home page design (v2)
New [[home-page]] (draft): option A workbench hero for signed-out visitors, dashboard when signed in, starter recipes and public ingredient pages, measurement only after sign-in. Brief, IA, mockups and build issues in `docs/v2/home-page/`.

## [2026-12-07] decision | recipe creator (v2)
New [[recipe-creator]] (draft) from ADR 0007: prompts plus references (pasted text, own recipes, ingredients on hand), the model returns intent and the engine computes amounts and numbers, clone warning, `not_configured` until the user chooses a model from evaluation reports.

## [2026-12-08] decision | recipe creator amendment (#155)
[[recipe-creator]] amended: editor hop roles (`firstWort`, `boil`, `hopStand`, `dryHop`), `boilTimeMin` in the intent, the dry-hop rate as a brewer-set option outside the intent, and an unsourced dry-hop guidance table. ADR 0007 has a dated amendment section.

## [2026-12-08] decision | recipe model DeepSeek Flash (#167)
New [[recipe-model-deepseek-flash]]: the user chose `deepseek-flash` for the [[recipe-creator]]; the adapter uses plain `fetch` in JSON mode and stays off until provider, ceiling and key are set. [[recipe-creator]] no longer says the model is not chosen.

## [2026-12-27] decision | recipe creator: dry-hop rate no longer a brewer option (#269)
[[recipe-creator]] amended: the server uses the named beer's family default; the recipe editor shows the dry-hop total and a typical range in grams. ADR 0007 has a dated amendment section.

## [2026-12-27] decision | FG for multi-step mashes (proposed)
New [[fg-multi-step-mash]] (draft, waiting for the user): sources and apps compared, seven rules run against the 48 golden recipes, recommendation to keep the lowest-step rule.

## [2026-12-27] decision | FG multi-step mash rule accepted
The user chose to keep the lowest-step rule ([[fg-multi-step-mash]]). No engine change.

## [2026-12-27] decision | UI v2 direction "Pour"
[[design-direction]] amended: the user delegated the pick; direction A, built behind a `ui` cookie, off by default.

## [2026-12-28] decision | batch changes during a brew
New [[batch-changes]]: the user chose recording plus suggestions; snapshots stay frozen, `brewedHops` is stored beside them.
