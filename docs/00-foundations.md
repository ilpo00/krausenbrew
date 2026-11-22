# Krausenbrew: Foundations

> Status: **draft for review** · 2026-11-17
> This document covers how the project gets built: the order of the design phases, what is already decided, and what still needs a decision. It contains no code. Once a decision here is settled, it moves into its own decision record (see §3.4).

---

## 1. The outcome

A brewing application where a homebrewer **designs a recipe**, **manages ingredients**, **runs the brew day** from it, and **follows the batch to completion** (fermentation, packaging, tasting notes).

Benchmark: the free Grainfather brewing community. Its calculations and recipe logic are solid. Its UX is dated and unpleasant to use. Krausenbrew should match it on correctness and beat it on experience.

Portfolio angle: the project should show **how** the work was done. Every phase leaves an artifact behind (a decision record, a spec, a test suite), so the reasoning can be read after the fact and not only claimed.

---

## 2. Phase plan

Each phase has one deliverable and an exit gate. A phase is done when its gate is met, not when the calendar says so.

| # | Phase | Deliverable | Exit gate |
|---|---|---|---|
| 0 | **Ways of working** | This doc, repo + wiki skeleton, backlog setup, agent-ready conventions | All §6 decisions answered |
| 1 | **Vision & value proposition** | Personas, jobs-to-be-done, competitive brief (Grainfather, Brewfather, BeerSmith, Brewer's Friend), "why switch" statement | One-paragraph value prop you would put on the landing page |
| 2 | **Brewing domain & calc engine spec** ⚠ highest risk | Domain model, formula catalogue, ingredient-data strategy, golden-test plan | Every number the app shows has a named formula, a source, and a test oracle |
| 3 | **Architecture** | ADRs: stack, data model, auth, calc-engine packaging, AI pipeline, offline | Each ADR accepted; no "TBD" in the critical path |
| 4 | **Information architecture & UX** | Sitemap, core flows (design → brew day → ferment → done), brew-day surface spec, design tokens | Clickable prototype of the three core flows |
| 5 | **Roadmap** | Pilot / v1 / later, each item linked to a GitHub milestone | Pilot scope fits in one milestone |
| 6 | **Pilot definition** | Who (n brewers), what they do, success metrics, feedback loop | Metrics are measurable from day one |
| 7 | **Release management** | Environments, branching, migrations, versioning, changelog, flags, rollback | A dry-run release on an empty app goes preview → prod and back |
| 8 | **Dev system (Software Factory v2)** | Cloud-first agent workflow, session roles, issue → PR → preview loop | One issue gets shipped end-to-end from a phone |

**Why phase 2 runs early, in parallel with phase 1:** everything downstream depends on whether the calculations are trustworthy. A pretty app with an IBU number 15% off is worse than Grainfather, and the target user will notice on their first brew. Learn what is hard here before committing to UX or architecture.

### 2.1 Stages (added 2026-11-21)

The phases are grouped into four delivery stages. **GitHub milestones follow the stages**, and each issue names its phase with an `area:`/`type:` label and in its text.

| Milestone | Phases | Outcome |
|---|---|---|
| **M0 · Foundations** | 0, 2 | Ways of working, repo, the calc approach proven against Grainfather (43/43 recipes match) |
| **M1 · High-level plan** | 1, 5, 6 | Value proposition, v1 scope and roadmap, pilot definition. Run as an interview with the user — ✅ drafted 2026-11-22 in `docs/m1/` |
| **M2 · Design sprint** | 4, with 3 in parallel | Wireframes and prototypes of the main elements (recipe design, brew day, fermentation), plus architecture ADRs |
| **M3 · v1 build** | 7, 8 | Release management and v1 built through the factory |

---

## 3. Decisions already made (provisional) and their implications

### 3.1 Hosting: Vercel + Next.js (App Router, TypeScript)
- GitHub → Vercel integration gives every PR a preview URL. That URL is the review surface for both you and agents.
- Default Fluid Compute (Node). No Edge Functions.

### 3.2 Database and auth: Supabase
- Postgres + Row Level Security. Recipes default to private/unlisted; publishing is an explicit act (carried over from liesi decision #1).
- **SSO, clarified:** for a consumer app, "SSO" means **social sign-in** (Google, Apple, maybe GitHub) through Supabase Auth, not enterprise SAML. **Sign in with Apple becomes mandatory if a native iOS app with other social logins ever ships.** Decide the provider list in §6.
- **Dev database for cloud sessions:** `supabase start` needs Docker, which cloud agent sessions don't reliably have. Options: (a) a dedicated hosted *dev* Supabase project, (b) Supabase Branching (paid plan; a branch per PR, paired with Vercel previews), (c) a local-first mode like liesi's localStorage store for UI work. See §6.

### 3.3 Repo and backlog: GitHub + GitHub Issues/Projects
- **Milestones = roadmap phases.** One Project board with columns Backlog / Ready / In progress / In review / Done.
- Labels: `area:*` (calc, recipe, brewday, ferment, auth, infra, docs), `type:*` (feature, bug, decision, research), `size:*`.
- An issue is **Ready** only when it has acceptance criteria an agent can verify without asking you. That rule is what makes phone-driven development work.
- Repo visibility: public is good for the portfolio, but it exposes the work in progress. See §6.

### 3.4 Documentation hub: **in-repo `wiki/`, with Obsidian as the reader**
Recommendation: **keep the documents in the repo and use Obsidian to read and edit them.** This is the same pattern liesi already runs (`liesi/wiki` + `.obsidian`).

- Cloud agent sessions only see what's in the Git repo. A vault outside the repo is invisible to them, and losing that context is what this hub exists to prevent.
- Git provides history, review, and sync. Obsidian provides graph view, backlinks and comfortable editing. Open the repo folder as a vault and you have both.
- Reuse liesi's wiki schema (`AGENTS.md`, `index.md`, `log.md`, `entities/`, `concepts/`, `decisions/`, `sources/`, `proposals/`). It already works, and running the same system across projects is itself a portfolio point.
- Rule carried over: **update the wiki when a decision is made or a convention is settled, not on every PR.**
- On a phone, read the docs through GitHub mobile or the claude.ai session. Obsidian mobile + git is clunky; don't build the workflow around it.

---

## 4. The hard question: brewing calculations and ingredient data

### 4.1 The formulas are public and well established
Nothing here is proprietary. Grainfather, Brewfather and BeerSmith all implement the same published models with different defaults:

| Quantity | Standard model(s) | Notes |
|---|---|---|
| OG / pre-boil gravity | Extract potential (PPG / % extract) × mass × efficiency ÷ volume | Efficiency comes from the **equipment profile** |
| Bitterness (IBU) | **Tinseth** (default), Rager, Garetz | Whirlpool/hop-stand utilisation is where apps differ most |
| Colour | **Morey** (SRM), converted to EBC | EBC first for European users |
| ABV | (OG − FG) × 131.25, or the "advanced" formula | |
| FG | Yeast apparent attenuation, adjusted for mash temp | An approximation everywhere; be honest about it in the UI |
| Water volumes | Grain absorption, mash-tun dead space, boil-off, trub/chiller loss | All equipment-profile parameters; a Grainfather G30 profile is a must-have preset |
| Strike temperature | Palmer's infusion equation | |
| Carbonation / priming | Residual CO₂ by temp + priming sugar | |
| Pitch rate | Cells per mL per °P | |
| Water chemistry / mash pH | Palmer / Kaiser models | **Not in the pilot**: it's deep and error-prone |
| Refractometer correction | Sean Terrill's cubic | |

**Primary sources:** John Palmer, *How to Brew*; the BJCP Style Guidelines for style ranges; the **BeerJSON** open schema (the successor to BeerXML) as the data model and for import/export; **BeerXML import** as the migration path off Grainfather.

### 4.2 Ingredient data ("how malts behave")
- **Malts:** maltster spec sheets (Viking Malt, Weyermann, Simpsons, Crisp, Castle, Dingemans) publish extract %, colour (EBC), moisture, diastatic power and protein. Viking Malt matters for Nordic users.
- **Hops:** supplier data from Yakima Chief, BarthHaas and Hopsteiner: alpha/beta ranges, oil profile, substitutions.
- **Yeast:** lab data from Lallemand, Fermentis, White Labs, Wyeast and Imperial: attenuation range, temperature range, flocculation, alcohol tolerance.
- **Open-source brewing apps** (e.g. Brewtarget/Brewken) ship ingredient databases, but licences such as GPL must be checked before reusing any data.
- **Don't copy Grainfather's database.** Use Grainfather as a **calibration oracle**: export your own recipes, record the numbers Grainfather shows, and turn them into **golden test fixtures**. The engine must match within a tolerance (e.g. OG ±0.001, IBU ±1, EBC ±1); any deviation is documented as a deliberate decision. This is the most portfolio-worthy part of the project: "parity with the incumbent, proven by tests."

### 4.3 Architectural consequence
- The calc engine is a **pure TypeScript package** (`packages/brew-calc`): no I/O, no framework, explicit units (metric primary, imperial supported), exhaustively tested. It's the core asset and has to be reusable from the web app, a future native app, and the AI pipeline.
- **AI-generated recipes follow liesi decision #3:** the LLM proposes ingredients and process, the deterministic engine computes every number, and a validator checks the result against the style ranges. **The LLM never outputs OG, IBU or colour.**

---

## 5. Lessons from liesi

| liesi lesson | Krausenbrew equivalent |
|---|---|
| `/cook` is a separate product from `/recipes/[id]` | **The brew-day surface** is separate from the recipe page: one step at a time, big tap targets, wet hands, dark ground |
| Timers are wall-clock (`endsAt`), never interval counters | Mash rests, boil and hop additions; fermentation timelines span **weeks** |
| Wake lock re-acquired on `visibilitychange` | Same |
| Two-tier generation: LLM → deterministic validator → one retry | Same, with the calc engine as the validator |
| Unlisted by default, publish is explicit | Same, for the recipe-sharing community |
| Contrast enforced by a test | Same, from day one |
| App at the repo root, not nested | Monorepo only if `packages/brew-calc` earns it; decide in phase 3 |

---

## 6. Decisions (phase 0)

| # | Decision | Outcome (2026-11-17) |
|---|---|---|
| D1 | Product name | ✅ **Krausenbrew.** Desk-checked, see §6.1 and [[product-name]] |
| D2 | Audience at pilot | 🔁 **Narrowed 2026-11-22: round 1 is the user alone; friends with v1.1.** Original: ✅ **The user + a couple of brewing friends.** Small, trusted, high-touch feedback |
| D3 | Sign-in providers | ✅ **Google + Apple, with a 6-digit email code (OTP) as fallback.** Changed from magic link: on iOS a link opens Safari, not the installed PWA (see docs/phase-3/platform-pwa-vs-native.md, N5) |
| D4 | Dev database for cloud sessions | ✅ **Hosted Supabase dev project now**; Branching once on a paid plan |
| D5 | Repo visibility | ✅ **Private.** Revisit at pilot launch, when the portfolio needs it public |
| D6 | Web/PWA vs native | 🔁 **Revised 2026-11-22: v1 is a desktop-first web app** (`wiki/decisions/v1-desktop-first.md`). Original: ✅ **PWA first.** ⏳ Needs an analysis: what the brew-day surface and fermentation tracking require (wake lock, background timers, notifications, offline, BLE), what iOS Safari PWAs can and can't do, and the trigger for going native. Input to phase 3 |
| D7 | Device integrations | ✅ **RAPT (Pill) is the first integration, not in the pilot.** The data model stores fermentation readings (gravity, temp, time, source) from the start |
| D8 | Monetisation | ⏳ **Open, revisit later.** Constraints already known: BJCP style data must stay free; several ingredient sources are non-commercial only; AI features need a cost ceiling |
| D9 | Remote Control vs cloud | ✅ **Cloud-first**, Remote Control as fallback |
| D10 | Software Factory v1 learnings | ✅ **None to carry over: v1 was never used in practice.** Krausenbrew is the testbed for the concept, so adopt the factory incrementally and measure it |

### 6.1 Name check: Krausenbrew (2026-11-17)

Not legal advice. This is a desk check to decide whether the name is worth committing to.

| Check | Result |
|---|---|
| Web search, exact name | No company, product or app called "Krausenbrew". Results are only about *krausen*, the brewing term |
| App stores (via web search) | No app by this name found |
| Domains | `krausenbrew.com`, `.app`, `.io` **available** (Vercel registry lookup); `krausenbrew.fi` **not registered** (Traficom whois). `krausen.app` is taken |
| TMview (EU + national offices, incl. EUIPO), "contains krausen": 55 hits | No "Krausenbrew" anywhere |
| ↳ Most relevant hit | **EUIPO 009393372 "Krausen"**, SIA "Krausens Baltija", registered, classes **7, 9, 11, 16, 21, 35, 37**. Class 9 nominally covers software. The owner is a Baltic household-appliance business. Its UK twin is UK00909393372 |
| ↳ Other live marks | KB Seiren "KRAUSEN" (textiles, classes 21/24); beer marks in class 32 in Paraguay, Argentina, Spain, Canada (Molson) and Germany (Kräusen-Pils). None in software/SaaS (classes 9/42) for brewing |

**Assessment:** *krausen* is a descriptive brewing term, which weakens any claim over it for brewing software and lowers conflict risk. It also means the name is hard to protect on its own; "Krausenbrew" as a compound is more distinctive. The one thing to watch is the Baltic "Krausen" EU mark in class 9. Different goods and customers make confusion unlikely, but an EU filing for "Krausenbrew" in classes 9/42 could draw an opposition.

**Recommendation:** keep the name. Register `krausenbrew.com` (+ `.app`) when the repo goes public. Decide on an EU trademark filing at pilot launch, not now.

---

## 7. Cloud-first development

| | **Remote Control** | **Cloud sessions** (claude.ai/code, mobile app) |
|---|---|---|
| Runs on | Your Mac | Anthropic-managed VM, cloned from GitHub |
| Mac must be on | Yes | No |
| Parallel work | Limited by one machine | Many sessions at once, each on its own branch → PR |
| Local tools (Docker, iOS Simulator) | Yes | No / limited |
| Best for | Work that needs the Mac | The default: issue → branch → PR → Vercel preview → review on phone |

**Recommendation:** treat cloud sessions as the primary path and Remote Control as the fallback. That choice adds **agent-ready repo rules** from the first commit:
1. Everything an agent needs is in the repo: `CLAUDE.md`, `wiki/`, setup script, `.env.example`. No knowledge that only exists on your Mac.
2. `npm install && npm test` passes in a fresh clone without secrets. The calc engine is fully testable offline.
3. UI work runs without a database (a liesi-style local data mode) or against the hosted dev project.
4. Every Ready issue has verifiable acceptance criteria.
5. The PR preview URL is the place where you review on your phone.

---

## 8. Phase 0 exit checklist

| # | Item | Status |
|---|---|---|
| 0.1 | Foundations doc (this) | ✅ draft |
| 0.2 | Name check (D1) | ✅ §6.1 |
| 0.3 | Own git repo, `.gitignore` | ✅ |
| 0.4 | Root `CLAUDE.md` (agent-ready rules, invariants) | ✅ |
| 0.5 | `wiki/` with schema, index, log, first decisions | ✅ 4 decisions |
| 0.6 | Answers to D2–D10 | ✅ except D8 (deferred) and the D6 analysis |
| 0.7 | First commit + private GitHub repo (D5) | ✅ `ilpo00/krausenbrew` |
| 0.8 | Labels, milestones (= stages, §2.1), Project board, issue form | ✅ 2026-11-21 (factory labels deferred until the factory leaves idle) |
| 0.9 | Factory adaptation decisions A5–A17 | ⏳ user, informed by D10 |
| 0.10 | Vercel ↔ GitHub link (no deploy of an app; there is none) | ⏳ after 0.7, can wait until phase 7 |

Phase 1 (vision) can start before 0.8–0.10 close; they don't block thinking work.

## 9. Next steps after phase 0

> **Update 2026-11-22:** phases 1 and 2 have landed (M0 done, M1 drafted in `docs/m1/`). Next is M2, the design sprint, with the phase 3 ADRs in parallel. v1 scope: `docs/m1/v1-scope-and-roadmap.md`.

1. **Phase 2** continues: the user produces Grainfather reference numbers (golden fixtures).
2. **Phase 1:** an interview-driven session (stress-testing the value prop) that produces personas and the "why switch" statement.
3. Phase 3 ADRs start when phases 1 and 2 have both landed.
