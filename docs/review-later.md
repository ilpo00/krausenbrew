# Review later: decisions made without the user

> Since 2026-12-03 the coordinator and the factory merge PRs without waiting for the user, until v1 works ([[proof-over-comments]], relaxed 2026-12-03). Every judgment call made on the user's behalf is listed here, newest last. Each line says what was decided, what else was possible, and where it landed, so it can be reversed.

| # | Date | Decision | Alternatives | Why this one | Where | Reversible by |
|---|---|---|---|---|---|---|
| 1 | 2026-12-03 | Merged PR #36 (formula catalogue §2.1/§3.1) without the user's verification | Wait for the user | First PR under the new rule; docs only, golden 43/43 | PR #36 | Reverting the PR |
| 2 | 2026-12-03 | The approver applies the 95 % policy: it merges low/medium itself; the coordinator merges what it escalates after reading the proof | The coordinator reads every PR before merge | The user asked for merges without waiting; the escalation list still routes auth, data and calc-critical changes through a second reading | `.claude/agents/approver.md` | Editing [[proof-over-comments]] |
| 3 | 2026-12-03 | No recommended-salt solver in v1 (#25 closed) | Build Grainfather-style solver | Solver is a feature with no fixture oracle; per-ion "difference to target" covers manual tuning. **Most likely to revisit:** you said you use baking soda "to reach a target" | `docs/m1/interview.md`, spec 15 | Open a solver issue |
| 4 | 2026-12-03 | #8 ships before the baking-soda probe (#24); alkalinity/RA marked "unverified" when baking soda or slaked lime is used | Block #8 on the probe | The probe needs you in Grainfather; everything else in #8 has fixtures | spec 8 | Save the probe; the marker comes off when it matches |
| 5 | 2026-12-03 | CaCl₂ defaults to dihydrate, anhydrous selectable | Anhydrous default | Dihydrate is the form sold for brewing | spec 8 | Change the default |
