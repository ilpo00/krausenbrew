# Factory workflow for v1 (M3)

> Status: **proposal** · 2026-11-22
> How the user and the software factory track and build the v1 backlog (issues #7–#18). Companion to [software-factory.md](software-factory.md), which covers the factory's install and adaptations, and [specs/](specs/README.md), which holds one high-level spec per issue.
> Everything marked **needs user OK** is a proposal. Nothing here has been created on GitHub: no board, no `factory` label, no new labels (CLAUDE.md).

---

## 1. Tracking: recommendation

**Use one GitHub Projects (v2) board, with five Status columns. The factory moves the cards; the user moves exactly one transition.** Labels stay as they are (`area:*`, `type:*`, `size:*`), and the local dashboard is kept only for Remote Control sessions.

### 1.1 Options compared

| | **Projects v2 board** | **Labels only** | **Local factory dashboard** |
|---|---|---|---|
| Kanban view | Yes: board, table and roadmap views | No: filtered issue lists | Yes, plus per-job detail (rounds, reviews, cost) |
| On a phone | GitHub Mobile shows the board and can change Status | Issue filters work, but there's no at-a-glance view | **No:** `localhost:8000`, needs the machine that ran the job |
| Works with cloud sessions | Yes: state is on GitHub | Yes | **No:** reads gitignored `factory/jobs/` on one disk |
| Milestone = phase | Built-in Milestone field, group by it | Milestone filter | No |
| Factory support today | None: needs `gh project item-edit` calls in `factory/bin/job` | Native (the `factory` labels) | Native |
| Noise | Status changes don't spam the issue timeline | Every stage change as a label would spam the timeline and notifications | None |
| Setup | One board, two custom fields, built-in workflows; `gh` token needs the `project` scope | None | None |
| Cost on a Pro plan | Zero tokens (scripts do it) | Zero | Zero |

Labels-only is the cheapest, and it's what the factory does natively, but it fails the "kanban from a phone" need. The dashboard is the richest view, but it's local-only, which breaks the cloud-first rule (CLAUDE.md agent-ready rule 1). The board is the only option that is both phone-usable and cloud-safe.

### 1.2 Columns (Status field)

| Status | Means | Factory stage(s) | Who moves the card in |
|---|---|---|---|
| **Backlog** | Not ready to build: no agent-verifiable criteria yet, its spec isn't `refined`, or it's waiting for a dependency | none; also `needs-info` with label `factory:needs-info` | Built-in workflow on "item added"; the factory, when intake says NEEDS-INFO |
| **Ready** | Criteria verifiable, spec refined, dependencies merged. The factory may pick it up | none yet (`job queue` shows `new` or `hold`) | **The user only.** Moving to Ready = adding the `factory` label (the trust boundary, software-factory.md §1). A small Actions workflow keeps the two in sync |
| **In progress** | A job is running | `intake`, `spec`, `build`, `gate`, `review`, `approve`, `merging` | The factory (`job create` / `advance`) |
| **Needs you** | The factory is stopped on a human decision | `needs-human` (PR waiting: high-risk, escalated, rounds exhausted) | The factory (`advance … needs-human`) |
| **Done** | Merged or rejected | `merged`, `rejected` | Built-in workflows "PR merged" and "issue closed"; the factory on `rejected` |

**Change to foundations §3.3: "In review" becomes "Needs you".** With auto-merge (software-factory.md A16), "in review" is no longer a state the user waits in; the only column the user needs to watch is the one that waits on them. **Needs user OK.**

`needs-info` goes back to **Backlog** (with its label), not to "Needs you". A missing acceptance criterion is a backlog-grooming problem. In v1 the author is always the user, so either column works; Backlog keeps "Needs you" for PR decisions only.

### 1.3 Fields

| Field | Type | Values | Set by |
|---|---|---|---|
| Status | single select | the five above | as in §1.2 |
| Milestone | built-in | `M1 · High-level plan` … `M3 · v1 build` | the user / coordinator |
| Area, Type, Size | built-in **Labels** field (no duplicate custom field) | existing `area:*`, `type:*`, `size:*` | issue form |
| Risk | single select | low / medium / high | the factory, from `intake.md` (`RISK:`) |
| Stage | single select | the 11 factory stages | the factory, on every `advance` (detail inside In progress) |
| Spec | text | `docs/specs/<n>-<slug>.md` status: `high-level` / `refined` / `in-build` / `built` | the coordinator, after spec PRs |

**Views:** "Board" (group by Status, filter by milestone `M3`), "Needs you" (a table filtered to that status, the phone's default view), and "By area" (a table grouped by the area label).

### 1.4 What has to change in the factory (needs user OK)
- `factory/bin/job`: on every transition, `gh project item-edit` sets Status and Stage, and on intake sets Risk. One helper and about 30 lines, with the mapping table in `factory/config.json` (`"board": {"project_number": N, "status_by_stage": {...}}`).
- `gh auth refresh -s project` on every machine and cloud environment that runs the factory (part of B4).
- A GitHub Actions workflow (≈15 lines, no secrets beyond `GITHUB_TOKEN` + the project scope) syncs: Status → Ready ⇒ add `factory`; label removed ⇒ back to Backlog.

### 1.5 What was created (2026-12-02)
- Project "Krausenbrew v1" (user-owned, private), linked to `ilpo00/krausenbrew`, with the fields and views above. Built-in workflows: *Item added → Backlog*, *Item closed → Done*, *PR merged → Done*, *Auto-add issues from the repo*.
- Labels `factory` (#5319E7), `factory:needs-info` (#FBCA04), `factory:needs-human` (#D93F0B), as in software-factory.md §4.
- No new `area:`/`type:`/`size:` labels.

---

## 2. Build order for #7–#18

### 2.1 Dependency graph

```
S0 package scaffold ─► #7 calc core ─► #8 water calc ──────────────────────┐
                           │                                               │
S0 app/CI/Supabase ─► #9 sign-in ─► #10 equipment ─┐                       │
                           └─────► #11 data ───────┼─► #12 editor ─► #13 live calcs ─► #14 substitution
                                                   │       ├──────────────────────────► #15 water UI ◄┘
                                                   │       ├─► #16 shopping list (salts from #15)
                                                   └───────┴─► #17 brew-day checklist (salts from #15)
                                                           └─► #18 batch log
```

**S0** has no issue yet. It's the app scaffold, CI, Vercel and the Supabase dev project, and a real `factory/checks.sh` (§3). **Proposal: open it as issue "#S0 v1 scaffold and CI", built by a human-reviewed factory job or by a worker session.** Needs user OK.

### 2.2 Waves (concurrency 1, Pro plan)

| Wave | Issues | Can start | Why this order |
|---|---|---|---|
| 0 | **#7, then #8** | As soon as the package scaffold exists, **without waiting for M2** | Pure TypeScript with golden fixtures; no screens. The biggest risk (parity) is retired first |
| 1 | S0 app part, #9, #10 | After the phase 3 ADRs (M2) | Auth, RLS and the profile table are the base every later table references |
| 2 | #11, #12 (split into data/autosave and sections at intake) | After M2 wireframes for the editor | #12 is the core of v1 and the largest; #11 is human-gated on data |
| 3 | #13, #15, #18 | After #12 | Independent of each other |
| 4 | #14, #16, #17 | After #13 (#14), after #12/#15 (#16, #17) | Leaves of the graph |

Wave 0 starting before M2 is a **change to the user's "idle until coding" call**, so it's offered as an option: **needs user OK**. It's the cheapest way to exercise the factory end to end on work with an objective oracle (43/43) and no design dependency.

### 2.3 What the approver will do with these (honest forecast)

> **Superseded 2026-12-02:** the user verifies every PR, and the approver always escalates ([[proof-over-comments]]). The forecast below applies only once the user relaxes that rule.

With the current escalation list (software-factory.md A2, A16), **most of v1 escalates**:

| Escalates because | Issues |
|---|---|
| Calc-engine formulas/fixtures | #7, #8, #14 (engine function) |
| Auth / `security` surface / RLS | #9 |
| Schema migration | #10, #11, #12, #15, #18 (and #17 if it adds checklist state) |
| Licence/provenance (recommended `RISK: high`) | #11 |
| Likely auto-merge | #13, #16, maybe #17 |

So M3 runs at about **25 % autonomy, not 95 %**. That's mostly correct for a foundation milestone: every table and formula is new. To raise it without hiding real risk, two rule changes are proposed (**needs user OK**, they edit `approver.md`):
1. **Calc engine:** escalate only when a PR changes fixtures, tolerances, `live-engine-overrides.json` or a recorded deviation. A calc PR that passes the full golden suite with the fixtures untouched merges itself. The suite is the oracle.
2. **Migrations:** escalate only on destructive changes (DROP/ALTER of an existing column or table) or RLS policy changes. An additive table with RLS enabled and the #9 RLS suite passing merges itself.

With both, the forecast is about half of v1 auto-merging, with auth, RLS, licences and any parity change still reaching the user.

---

## 3. What has to be true before the factory leaves idle

All of these must hold. Items in **bold** are user decisions or user actions.

| # | Condition | Status |
|---|---|---|
| 1 | M2 exit gate met (prototype walked through) and the phase 3 ADRs accepted: stack, data model, auth, persistence/sync, calc-engine packaging | M2 in progress. Wave 0 needs only the packaging ADR |
| 2 | S0 merged: `npm install && npm test` passes in a fresh clone **without secrets**; GitHub Actions runs lint, typecheck, unit + golden tests on every PR (pilot S1 needs this) | Not started |
| 3 | `factory/checks.sh` replaced with the real commands (same as CI), no longer `exit 1` | Not started; changed only in S0's PR |
| 4 | e2e strategy that works in cloud sessions: Playwright installed in the cloud image (or the review uses the Vercel preview, A7); Supabase local in CI, the **hosted dev project key in the cloud environment settings** (D4) | **User sets secrets** |
| 5 | B2 (cost crash) patched, B3 (CLI ≥ 2.1.257 on the Mac) | Proposed |
| 6 | **B4:** `gh` authenticated in a cloud session with push, label and `project` scope | **Unverified, spike needed** |
| 7 | **A5–A11 approved** (coordinator/workers, GitHub-held state, preview review, board, stage mapping, milestones, issue form) | Pending user OK |
| 8 | **Board and labels created** (§1.5) | Pending user OK |
| 9 | Specs for the wave in `refined` status (wave 0: now; others: after M2) | This PR delivers `high-level` |
| 10 | Each issue's GitHub body updated with the *(sharpened)*/*(added)* criteria from its spec | After this PR merges |

### 3.1 Pipeline steps per stage

| When | Step | Output | Who |
|---|---|---|---|
| **Now (M1→M2)** | High-level spec | `docs/specs/<n>-*.md`, status `high-level` | This PR |
| **After M2** | Spec refinement | The spec links its wireframe/prototype frames and ADRs; UI criteria get real routes and accessible names; status `refined`. One docs PR per spec, or a batch | Worker session; the **user approves** (design decisions) |
| **M3** | intake | Reads the issue **and** its spec; ACCEPT only if the spec is `refined` and criteria are verifiable (A3) | Factory (Sonnet) |
| | route | Reviewers and models from risk/surfaces | Script |
| | spec-writer | `factory/jobs/<id>/spec.md`: the **implementation plan** (files, components) derived from the committed spec. Must not change the contract | Factory (Sonnet) |
| | builder → gate → reviewers | Code on `factory/<id>`, `checks.sh`, routed reviewers; ux/ui review on the Vercel preview (A7) | Factory |
| | approver | APPROVE → squash merge; ESCALATE → "Needs you" | Factory (Sonnet), policy §2.3 |
| | after merge | Spec status → `built`; the approver's `Wiki:` line (A14) → a docs issue if a decision was settled | Factory / coordinator |

Required agent changes, all **needs user OK** (this PR doesn't touch `.claude/`):
- `intake.md`: read `docs/specs/<issue>-*.md`; NEEDS-INFO if it's missing or not `refined`.
- `spec-writer.md`: the committed spec's Requirements and Acceptance criteria are binding, and the job spec only adds Context (files) and the implementation plan.
- `approver.md`: ESCALATE when the PR changes `docs/specs/**` (a contract change).

---

## 4. How a spec changes

The committed spec is the **contract**; the GitHub issue mirrors its acceptance criteria; the job's `spec.md` is disposable.

1. **M2 design changes a spec** (a wireframe moves a feature, an ADR changes the data model): a docs PR edits the spec, sets `status: refined`, and adds a line to its **Changes** section (`- 2026-12-03: criteria 2–3 rewritten for the editor wireframe v2 (link)`). The coordinator updates the issue body to match in the same step. The user reviews, because design is their call.
2. **A build discovers the spec is wrong** (contradictory, impossible): the builder writes `STATUS: BLOCKED`, naming the spec line. The job goes to "Needs you". The fix is a spec PR as in step 1, then `/factory` feedback restarts the job.
3. **A build wants to change the contract** (a better criterion, a scope trim): the PR may edit the spec, and the approver must ESCALATE it (rule above). The spec change is merged with the code, so `main` never has code and contract out of step.
4. **Scope moves between issues** (e.g. #12 split at intake): intake records the split; the coordinator creates the follow-up issue and spec and links both.
5. Precedence when they disagree: **spec > issue body > job spec.md**. Intake flags any disagreement as NEEDS-INFO rather than guessing.

---

## 5. Decisions needed from the user

1. **Board** (§1): approve the Projects v2 board, the five columns ("Needs you" replacing "In review"), and the fields. Then the coordinator creates it and the three `factory` labels.  **Done 2026-12-02:** project #2 "Krausenbrew v1" and the three labels created.
2. **Wave 0 before M2** (§2.2): let the factory build #7 and #8 once the package scaffold exists, or keep the factory fully idle until M2 closes?
3. **Approver rules** (§2.3): accept the two narrower escalation rules (calc: fixtures unchanged ⇒ merge; migrations: additive with RLS ⇒ merge), or keep escalating every calc change and migration?
4. **S0** (§2.1): open a scaffold-and-CI issue?
5. **Spec-level questions** that block refinement: #7 IBU methods beyond Tinseth, #12 conflict policy and S2 idle gap, #11 catalogue seeding, #17 strike-water step. Each spec's "Open questions" section has the details.
