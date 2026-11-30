---
type: decision
status: stable
updated: 2026-11-22
sources: [m1-plan, foundations-md]
tags: [platform, pwa, v1, scope]
---

# v1 is a desktop-first web app for one brewhouse

v1 is designed for a laptop browser and for one brewer with one equipment profile. On a phone it must not break, nothing more. This revises D6 (PWA first), and narrows D2 and D3, recorded in [[phase-0-decisions]].

## Context
D6 chose "PWA first", and the platform analysis (`docs/phase-3/platform-pwa-vs-native.md`) designed for a phone on the brewing bench: iOS installed-only, Web Push as the alarm backup, offline-first IndexedDB, rules N1–N7. The M1 interview (2026-11-22, [[m1-plan]]) found:
- The user does recipe creation, shopping **and brewing on a laptop**, and has not used a phone for it at all.
- The Brew Monk controller owns the boil and mash timers; **no extra timers are needed**.
- v1 should be "my brewhouse first": the user alone, then friends.

## Decision
The user decided on 2026-11-22:
- **Desktop-first web app for v1.** iOS/iPadOS come later, if needed.
- **Pilot round 1 is the user alone** (narrows D2). Friends join with v1.1 and sharing.
- **v1 sign-in is Google + 6-digit email code** (narrows D3). Sign in with Apple waits for an iOS client, because it needs a paid Apple Developer account.

## Consequences
- Web Push, offline-first storage and the iOS-specific rules in the platform analysis have no v1 consumer and move after v1. The analysis stays valid as the plan for when iOS comes.
- The brew-day surface is still a separate product from the recipe page, and still keeps the screen awake (wake lock). The wall-clock timer rule stays binding but has no v1 consumer.
- Phase 3 ADRs no longer need an offline-first or push design for v1. They do need "never lose an edit", which is a v1 requirement regardless of platform.
- The data model keeps equipment profiles as first-class objects even with one profile, so v1.1 sharing can re-scale a recipe to another brewer's system.

Related: [[calc-engine-owns-the-numbers]], [[grainfather-as-oracle]]. Phase 3 ADRs built on this (2026-11-23): [[v1-stack]], [[v1-data-model]], [[v1-auth]], [[never-lose-an-edit]].
