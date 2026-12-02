# Should Krausenbrew be built with Rust?

> Research note · 2026-12-02 · Status: **accepted by the user 2026-12-02: no Rust** (recorded in [[v1-stack]]). Nothing here changes an accepted ADR. If the user wants to act on it, the change goes to `wiki/decisions/` first (CLAUDE.md, "Invariants already settled").
> Question asked: "Should we build this app with Rust? It is trending along the industry now and I'd like to know if that could be suitable for us."

## Verdict

**No. Not the app, not the backend, and not the calc engine, at least not now.** "It's trending" is not a requirement, and none of Krausenbrew's actual requirements points at Rust. v1 is three client-side screens for one brewer, writing straight to Postgres under RLS with no application server ([ADR 0001](../phase-3/adr/0001-stack.md)). The only compute-heavy part is a calc engine with a **5 ms budget that plain TypeScript already meets** ([ADR 0004](../phase-3/adr/0004-calc-engine-packaging.md)). Rust would buy speed the product doesn't need. It would cost the things the project depends on: one language end to end, `npm install && npm test` in a fresh cloud session with no extra toolchain, first-party Supabase and IndexedDB libraries, and agents that iterate fast. The decision is also **cheap to revisit**: the engine is a pure, dependency-free package with 43/43 golden fixtures as its oracle, so it can be ported to Rust later if a real trigger appears (§5). Choosing Rust now would be hard to undo. For a portfolio that is about *how* decisions are made, a Rust rewrite with no measured need reads as resume-driven development. This document, with its explicit trigger, is the stronger artifact.

## 1. Options at a glance

Scale: ✅ better than status quo · ➖ about equal · ⚠️ worse · ❌ much worse or blocking.

| Criterion | Status quo: TypeScript everywhere | A. Whole app in Rust (Leptos/Dioxus + Axum) | B. Calc engine only in Rust → WASM | C. Rust backend + TS front end | D. Tauri shell |
|---|---|---|---|---|---|
| Calc correctness / golden fixtures | Vitest reads fixtures in place; 43/43 already proven against the formulas | ➖ `cargo test` is just as capable, but the fixtures and adapters get re-implemented | ➖/✅ same fixtures through `cargo test`; WASM `libm` gives bit-identical `exp/pow/log` across browsers (a real but irrelevant gain: tolerances are orders of magnitude larger) | ➖ (engine stays TS) | ➖ (engine unchanged) |
| Performance actually needed | <5 ms target, mIBU integration is the heaviest path; a Worker is the documented escape hatch | ➖ irrelevant at this size; WASM bundle adds load time | ⚠️ any speed-up is eaten by JS↔WASM marshalling of the recipe document on every edit | ➖ no server compute exists in v1 | ➖ |
| Agent productivity (Claude Code, cloud sessions) | One toolchain, fast type-check, mature React/Next patterns | ❌ new framework idioms (signals, server fns) with far less training data; long cold `cargo` builds | ⚠️ second toolchain (`rustup`, `wasm32` target, `wasm-bindgen`) in every session; two test runners | ⚠️ two languages, a server to run locally | ⚠️ Rust toolchain plus native build deps for a shell with almost no Rust code |
| Fresh clone: `npm install && npm test` | ✅ works by design | ❌ not an npm project | ❌ unless prebuilt `.wasm` is committed (then agents can't change the engine without Rust installed) | ⚠️ needs `cargo` too | ⚠️ |
| Supabase / auth / RLS fit | First-party `supabase-js`, Auth helpers | ❌ no official Rust client; community crates only | ➖ app side unchanged | ⚠️ server must re-implement auth/JWT passing; RLS still the boundary, so the server adds nothing | ➖ |
| Offline outbox (IndexedDB) | Direct, tested with fake IndexedDB in Vitest | ⚠️ via `web-sys`/wrapper crates, thinner testing story | ➖ | ➖ | ➖ |
| Vercel previews and deploy cost | ✅ standard; Free/Hobby tier | ⚠️ static WASM front end fine; Axum on Vercel's Rust runtime is still **beta** | ➖ | ⚠️ Rust runtime beta, or a second host | ➖ desktop builds instead of URLs; previews lost for the shell |
| Hiring / portfolio signal | Mainstream, defensible | ⚠️ "Rust for a CRUD form app" invites the question *why* | ⚠️ defensible only with a benchmark showing a need | ❌ a server that does nothing | ⚠️ |
| Future iOS path | Capacitor wraps the same app (planned) | ⚠️ Dioxus mobile is pre-1.0 | ✅ *only if* iOS goes fully native Swift: one Rust core via UniFFI | ➖ | ➖ Tauri 2 targets iOS, but Capacitor's plugin set is the planned path |
| Migration cost / reversibility | — | ❌ rewrite every ADR and spec; hard to reverse | ⚠️ ~engine-sized port; reversible | ⚠️ new service; reversible | ➖ small, reversible |

## 2. Per-option reasoning

### Status quo: TypeScript everywhere
The settled stack fits the problem closely. The engine has zero dependencies and runs synchronously in the browser on every edit. Persistence is a client outbox to Postgres. Server code is limited to the auth callback and route gating. Everything an agent needs runs with `npm`. Its real weaknesses are known and documented: floating-point `Math.*` can differ in the last bit between browsers (irrelevant against the §7 tolerances), and the "no arithmetic outside the engine" rule depends partly on review. Rust fixes neither in a way that matters.

### A. Whole app in Rust
- **Framework maturity.** Leptos is at 0.8.x ([docs.rs](https://docs.rs/crate/leptos/latest)). Dioxus has 0.7.x stable with 0.8 in alpha ([GitHub releases](https://github.com/DioxusLabs/dioxus/releases)). Tokio's full-stack framework Topcoat was announced in July 2026 and is at v0.9 ([Tokio blog](https://tokio.rs/blog/2026-07-22-announcing-Topcoat), [InfoQ](https://infoq.com/news/2026/11/topcoat-rust-framework)). All three are pre-1.0, and InfoQ notes that each ships an upfront WASM bundle. Usage is a rounding error next to React ([wmtips](https://www.wmtips.com/technologies/frontend-frameworks/filter/rust/), weak source). Krausenbrew would be building on APIs that still break between minor versions.
- **Ecosystem gap.** Supabase's official clients are JS/TS, Dart/Flutter, Swift and Python. Rust has community crates only ([Supabase docs](https://supabase.com/docs/guides/api/rest/client-libs), e.g. [supabase-lib-rs](https://docs.rs/crate/supabase-lib-rs/0.5.3)). The auth flow (Google + 6-digit email code, [ADR 0003](../phase-3/adr/0003-auth.md)), the outbox over IndexedDB, and the test harness with a fake clock and a fake IndexedDB would all be rebuilt on thinner foundations. Those are the parts that carry the top value, "never lose an edit".
- **Agents.** Work here is done by Claude Code sessions, often cloud sessions started from a phone. Evidence that LLMs do worse in Rust is suggestive rather than conclusive. In repository-level translation into Rust, compile errors cause 92.3% of failures ([RustRepoTrans, arXiv 2411.13990](https://arxiv.org/pdf/2411.13990)). LLM coding performance tracks language popularity ([HackerNoon](https://hackernoon.com/lite/comparing-llms-coding-abilities-across-programming-languages)). A widely shared 2026 essay concludes that discipline matters more than the language ([Akita](https://akitaonrails.com/en/2026/10/11/are-there-better-languages-for-programming-with-llms/)). The mechanical costs are certain whatever the model quality: a cold `cargo` build of a Leptos/Axum workspace in a fresh session takes minutes, not seconds **(unverified estimate; not measured here)**, and every review round pays it.
- **Net:** a rewrite of six accepted ADRs and twelve specs to get a less mature stack, for a single-user form app. Rejected.

### B. Only the calc engine in Rust, as WASM
This is the only option with a plausible technical argument, and it still loses today.
- **No performance need.** The budget is 5 ms for the largest recipe, and the plan already says how to handle a miss: move the call to a Worker, with the API unchanged. For a call this small, the cost of crossing the JS↔WASM boundary with a full recipe document (serde round-trip) is the same order of magnitude as the computation itself.
- **Toolchain.** `wasm-pack`/`wasm-bindgen` output under Turbopack, now the default Next.js bundler, has no clear documented path. Turbopack ships WASM loading code ([Next.js 16.3 post](https://nextjs.org/blog/next-16-3-turbopack)), but the long-standing `asyncWebAssembly` route is a webpack setting ([vercel/next.js#29362](https://github.com/vercel/next.js/issues/29362); [Vercel community thread](https://community.vercel.com/t/better-wasm-fallback-support-for-turbopack/43856)). **(Unverified: whether a wasm-bindgen ESM package works under Turbopack without `--webpack`; would need a test.)** Either every session installs `rustup` plus the `wasm32` target, or the `.wasm` is committed and agents can't change a formula without Rust. Both break the spirit of agent-ready rule 2.
- **Correctness doesn't improve.** The golden fixtures are the oracle, and they pass in TS. Rust's type system catches memory and ownership bugs. The engine has neither: it is pure arithmetic over plain data. Unit mix-ups are the realistic bug class, and newtypes or branded types address them in either language.
- **The one real upside** comes later and is conditional: one engine shared with a *fully native* Swift/Kotlin client through UniFFI. The current iOS plan is Capacitor, which reuses the TS engine unchanged (platform analysis N1). That upside only exists if the plan switches to native.

### C. Rust backend/API services with a TS front end
v1 has, by design, **no API server**. Writes go from the client to Postgres under RLS; server logic is Postgres functions ([ADR 0001](../phase-3/adr/0001-stack.md) rule 2 and 3, [ADR 0005](../phase-3/adr/0005-persistence-never-lose-an-edit.md)). A Rust service would be a new component with nothing to do. It would also weaken the durability design (server-side writes are the failure mode ADR 0001 rules out) and add an ops burden for one user. Vercel's Rust runtime is still beta ([Vercel docs](https://vercel.com/docs/functions/runtimes/rust), [changelog](https://vercel.com/changelog/rust-runtime-now-in-public-beta-for-vercel-functions)). Rejected. Reconsider only if v2 grows real server work, such as an AI import pipeline or RAPT telemetry ingestion at volume. Even then, the [ADR 0006](../phase-3/adr/0006-ai-pipeline-deferred.md) validator imports the TS engine.

### D. Tauri desktop shell
"Desktop-first" here means **a laptop browser**, not an installed app ([[v1-desktop-first]]). The user brews from a laptop, and a URL plus a per-PR preview is the review surface. A Tauri shell adds signed desktop builds and an updater, and costs the preview-per-PR workflow, for no v1 capability. Most Tauri apps contain little Rust: the front end would still be the TS app. Tauri 2 has been stable since October 2024 and targets iOS/Android ([Tauri 2.0 release](https://v2.tauri.app/blog/tauri-20/)), but its mobile side is younger than its desktop side ([overview](https://www.mayhemcode.com/2026/07/build-mobile-and-desktop-apps-from-one.html)). When an iOS trigger fires (platform analysis §5.3 T1–T4), the needed pieces are local notifications, keep-awake and BLE. Capacitor has mature first-party or community plugins for all three. Tauri is a legitimate alternative to *evaluate at that time*, not now.

## 3. Where the trend is real, and why it doesn't transfer

Rust is winning where its strengths are the bottleneck: tooling (Turbopack, SWC, Biome, uv), infrastructure, embedded systems, and latency-critical or memory-safety-critical services. Krausenbrew's bottlenecks are UX, data durability and calculation parity. None of them is CPU, memory safety or concurrency. The industry is adopting Rust *under* JavaScript apps: the Next.js toolchain this project will use is largely Rust already. That is the right amount of Rust for this app.

## 4. Costs of being wrong, either way

- **Stay TS and Rust turns out to be needed:** port a dependency-free engine module by module, with the same golden fixtures proving parity at each step. Days, not weeks, and nothing else moves.
- **Go Rust and it turns out to be the wrong call:** the ADRs and specs are rewritten, the outbox and auth are rebuilt on community crates, and agent throughput drops for the whole of M3. The pilot (the only thing that proves value) slips. Reversing means a second rewrite.

The asymmetry decides it.

## 5. What would have to be true for Rust to be the right call

Any **one** of these would justify reopening the question, starting with option B:

1. **The calc budget breaks and a Worker doesn't fix it.** `calculateRecipe` stays over 5 ms median on a mid-range laptop, or an interactive feature (such as a salt or recipe optimizer searching many combinations, or a fermentation model) needs more than 50 ms per interaction even off the main thread.
2. **The engine needs a non-JS host.** iOS is built as a native Swift app (not Capacitor or Expo), or a firmware/controller integration needs the formulas on-device. One Rust core via UniFFI plus WASM would then beat maintaining two ports.
3. **A server-side workload appears** that is CPU-bound or high-volume (for example bulk recipe import with validation at scale, or telemetry ingestion), and the TS service measurably fails its budget.
4. **Learning Rust becomes an explicit project goal.** That is legitimate for a portfolio piece, but it should be written down as a goal with its own cost, not justified as a product need. Even then, B is the right scope: a bounded, fixture-verified module, not the whole app.

None of these is true today. Trigger 1 is measured automatically by ADR 0004's benchmark test. Trigger 2 is decided by the platform analysis §5.3 triggers. Triggers 3 and 4 are user decisions.

## 6. Recommendation

1. **Keep the accepted stack unchanged.** No new ADR is needed, because nothing is being decided against the existing ones. If the user wants this on record, add a short `wiki/decisions/` note, "Rust considered, not adopted; reopen on triggers §5.1–5.4", linking here. That is the user's call, and this document doesn't create it.
2. **No spike now.** A spike without a trigger measures nothing the product needs, and it costs M3 time.
3. **A pre-defined spike, run only if trigger 1 or 2 fires.** Time box: **1 day**.
   - *Scope:* port `gravity.ts` and `bitterness.ts` (including mIBU) to a Rust crate. Expose `calculateRecipe` for those outputs through `wasm-bindgen`. Call it from the Next app behind the existing API signature.
   - *Pass (all must hold):*
     a. the same golden-fixture suites pass unchanged through the WASM build (43/43 for OG/IBU, plus the IBU-method and mIBU probes);
     b. median end-to-end time per edit, boundary crossing included, is at least **5× faster** than the TS engine on the heaviest path, **and** brings that path back under its budget;
     c. in a fresh Claude Code cloud session, one documented setup command plus `npm install && npm test` succeeds with no secrets in under 5 minutes cold;
     d. it works with Turbopack (or the reason it can't, plus the cost of switching to `--webpack`, is written down).
   - *Fail:* if any of these misses, the fallback is a Web Worker plus algorithmic fixes in TS, and the spike branch is deleted. Record the result in `wiki/decisions/` either way.
4. **Revisit Tauri vs Capacitor only when an iOS trigger fires.** Add Tauri 2 as a third column next to Capacitor and Expo in platform analysis §4 at that time.

## Sources

- Leptos 0.8.x: https://docs.rs/crate/leptos/latest
- Dioxus releases (0.7.x stable, 0.8 alpha): https://github.com/DioxusLabs/dioxus/releases
- Topcoat announcement: https://tokio.rs/blog/2026-07-22-announcing-Topcoat · InfoQ coverage: https://infoq.com/news/2026/11/topcoat-rust-framework
- Rust front-end framework usage (weak source): https://www.wmtips.com/technologies/frontend-frameworks/filter/rust/
- Supabase official client libraries: https://supabase.com/docs/guides/api/rest/client-libs · community Rust client: https://docs.rs/crate/supabase-lib-rs/0.5.3
- Vercel Rust runtime (beta): https://vercel.com/docs/functions/runtimes/rust · https://vercel.com/changelog/rust-runtime-now-in-public-beta-for-vercel-functions
- Turbopack and WASM: https://nextjs.org/blog/next-16-3-turbopack · https://github.com/vercel/next.js/issues/29362 · https://community.vercel.com/t/better-wasm-fallback-support-for-turbopack/43856
- Tauri 2.0 stable: https://v2.tauri.app/blog/tauri-20/ · mobile overview: https://www.mayhemcode.com/2026/07/build-mobile-and-desktop-apps-from-one.html
- LLMs and Rust: https://arxiv.org/pdf/2411.13990 · https://hackernoon.com/lite/comparing-llms-coding-abilities-across-programming-languages · https://akitaonrails.com/en/2026/10/11/are-there-better-languages-for-programming-with-llms/
- Repo: [ADR 0001](../phase-3/adr/0001-stack.md), [ADR 0003](../phase-3/adr/0003-auth.md), [ADR 0004](../phase-3/adr/0004-calc-engine-packaging.md), [ADR 0005](../phase-3/adr/0005-persistence-never-lose-an-edit.md), [ADR 0006](../phase-3/adr/0006-ai-pipeline-deferred.md), [platform analysis](../phase-3/platform-pwa-vs-native.md), [v1 scope](../m1/v1-scope-and-roadmap.md), [[v1-desktop-first]], [[v1-stack]], [[calc-engine-package]]
