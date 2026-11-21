---
type: decision
status: stable
updated: 2026-11-17
sources: [foundations-md]
tags: [scope, platform, process]
---

# Phase 0 decisions (D2–D11)

The user's answers to the open questions in foundations §6. Each line constrains later phases.

| # | Decision | What it constrains |
|---|---|---|
| D2 | Pilot = the user + a couple of brewing friends | Pilot metrics are qualitative and high-touch; no growth funnel needed yet |
| D3 | Google + Apple sign-in, 6-digit email code fallback (not magic link: iOS opens links in Safari, outside the installed PWA) | Supabase Auth config; Apple is ready if native ever ships |
| D4 | Hosted Supabase dev project for cloud sessions | Agents need a dev-project key in cloud env settings, never prod |
| D5 | Repo private (revisit at pilot launch) | Portfolio write-ups wait; [[grainfather-as-oracle]] clean-room rule still applies as if public |
| D6 | PWA first, **analysis pending** | Phase 3 ADR must cover wake lock, background timers, notifications, offline and BLE on iOS Safari |
| D7 | RAPT Pill first integration, after the pilot | Fermentation readings (gravity, temp, time, source) are in the data model from day one |
| D8 | Monetisation open | Known limits: free BJCP style data, non-commercial ingredient terms, AI cost ceiling |
| D9 | Cloud-first dev, Remote Control fallback | Agent-ready rules in `CLAUDE.md` |
| D10 | No Software Factory v1 learnings | The factory is adopted incrementally and measured here. See [[software-factory-md]] |
| D11 | `main` protected by convention until the pilot (no GitHub Pro yet) | Only PRs merge into `main`; enforced by `CLAUDE.md` and the factory merging via `gh pr merge`. Revisit when the factory starts auto-merging (M3) |

Related: [[product-name]], [[docs-in-repo]].
