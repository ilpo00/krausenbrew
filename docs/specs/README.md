# v1 specs (M3 · v1 build)

High-level specs for issues #7–#18, one file per issue. They are committed because the factory's own `factory/jobs/<id>/spec.md` is gitignored runtime state. A spec here is the **contract**. A job's `spec.md` is the factory's **implementation plan** for one run, derived from it. How the two relate, and how the factory works through these issues, is in [docs/factory-workflow.md](../factory-workflow.md).

## Status lifecycle

| Status | Meaning | Who sets it |
|---|---|---|
| `high-level` | Purpose, behaviour, data, dependencies, acceptance criteria. No screens. Written before M2 | This PR |
| `refined` | Updated after the M2 design sprint: links the wireframe/prototype frames and the phase 3 ADRs, sharpens UI criteria with real routes and labels | A docs PR per spec, reviewed by the user |
| `in-build` | The factory has a job for the issue | The factory (proposed, see workflow §4) |
| `built` | The issue's PR merged | The factory (proposed) |

`#7` and `#8` (calc engine) do not depend on design and are written one level deeper. They can go to `refined` without M2.

## Index

| Issue | Spec | Area | Size | Depends on | Status |
|---|---|---|---|---|---|
| #7 | [Calc engine: gravity, ABV, colour, IBU, volumes, strike temperature](7-calc-engine-core.md) | calc | l | S0 (package scaffold only) | high-level+ |
| #8 | [Calc engine: water salts and ion balance](8-calc-engine-water.md) | calc | m | #7 | high-level+ |
| #9 | [Sign-in: Google + 6-digit email code](9-sign-in.md) | auth | m | S0 | high-level |
| #10 | [Equipment profile, Brew Monk 30 L preset](10-equipment-profile.md) | recipe | m | #7, #9 | high-level |
| #11 | [Ingredient and style data, custom ingredients](11-ingredient-and-style-data.md) | recipe | m | #9 | high-level |
| #12 | [Recipe editor with continuous autosave](12-recipe-editor-autosave.md) | recipe | l | #9, #10, #11 | high-level |
| #13 | [Live calculations and style fit](13-live-calculations.md) | recipe | m | #7, #12 | high-level |
| #14 | [Ingredient substitution with before/after](14-substitution.md) | recipe | m | #7, #13 | high-level |
| #15 | [Water chemistry in the recipe](15-water-chemistry-ui.md) | recipe | m | #8, #12 | high-level |
| #16 | [Shopping list](16-shopping-list.md) | recipe | s | #12 (#15 for salts) | high-level |
| #17 | [Brew-day checklist](17-brew-day-checklist.md) | brewday | m | #7, #10, #12 (#15 for salts) | high-level |
| #18 | [Minimal batch log](18-batch-log.md) | ferment | s | #9, #12 | high-level |

**S0** is work with no issue yet: app scaffold, CI, Vercel and Supabase dev projects, a real `factory/checks.sh`. See [factory-workflow.md §3](../factory-workflow.md#3-what-has-to-be-true-before-the-factory-leaves-idle).

## Rules every spec follows

- **The calc engine computes every number** ([[calc-engine-owns-the-numbers]]). UI specs never define arithmetic; they name the engine function.
- **Clean room** ([[grainfather-as-oracle]]): specs cite the formula catalogue, the fixtures and published sources only. The local `docs/phase-2/grainfather-engine.md` was not read for these specs, and must never be cited in them.
- **Acceptance criteria are agent-verifiable.** Each names its check. Criteria sharpened from the issue are marked *(sharpened)*. Criteria added here are marked *(added)*, and the GitHub issue should be updated to match before the issue goes Ready.
- **Left to M2** lists what design decides. A spec at `high-level` never fixes layout, navigation or component choice.
