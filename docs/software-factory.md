# Krausenbrew: Software Factory

## How it runs (2026-12-27)

The orchestrator is the session that runs `/factory`; `.claude/skills/factory/SKILL.md` is the contract and `factory/bin/job` the only writer of job state.

| Step | Who | What | Leaves the line when |
|---|---|---|---|
| Intake | `intake` (Haiku) | accepts, rescopes, rates risk and surfaces | NEEDS-INFO, REJECT |
| Spec | `spec-writer` (Sonnet) | numbered acceptance criteria | over the cost cap |
| Build | `builder` (Sonnet; high effort on high risk) | code, tests, draft PR, `build.md` | BLOCKED |
| Gate | `factory/bin/gate` | `checks.sh`, criteria trace, fail-on-base, lesson rule, protected paths, then both CI checks | FAIL goes back to the builder, then to a person after `max_rounds` |
| Review | paused (2026-12-05) | `config.json` routes no reviewers; the verifier is not a stage | |
| Decide | `job decide` | escalates high risk, the security surface, `escalate_paths`, owner decisions in `build.md`, a missing Proof | ESCALATE |
| Merge | `job merge` | syncs with `main`, gates, waits for CI, syncs again if `main` moved, squash merges | conflict, red gate or CI |

Limits: 2 jobs at once, 2 build rounds, $6 a job (`factory/config.json`, `factory/bin/job`). Models are pinned in `.claude/agents/*.md`. `main` accepts only a PR that is up to date with it. Details and the defect ledger: [features/software-factory.md](features/software-factory.md). Retrospective: [m4/factory-retrospective.md](m4/factory-retrospective.md).

## History: the adoption plan (2026-11-17 to 21)

Everything below is the plan as written then. Its models, stages and "idle" state are superseded by the section above.

> Status: draft, decisions folded in. Covers phase 8 of `docs/00-foundations.md` early and gives input to decision D10.
> **v1 backlog (2026-11-22):** how the factory tracks and builds issues #7–#18 is in [factory-workflow.md](factory-workflow.md); one high-level spec per issue is in [specs/](specs/README.md).

## 0. Decisions (user, 2026-11-21)

| Question | Decision | Consequence here |
|---|---|---|
| Own repo | Done: `ilpo00/krausenbrew` (private) | B1 closed. `merge_method` set to `squash` |
| D10, v1 retrospective | v1 was only tried briefly; no long-run lessons | A5 (coordinator/workers) is designed fresh, not ported |
| Job trail in `main` | **No.** `main` gets only tested, documented commits; features live on branches | A6 changed: job files stay off `main` (see A6) |
| Docs mode | **Idle.** Order: high-level plan → design sprint (prototype + wireframes first) → then code | A15 declined for now. The factory stays idle through the design sprint |
| Merge policy | **Auto-merge low-risk; the user approves high-risk** (e.g. auth). Target ~95% autonomy | A16 applied: approver merges `low`/`medium`, escalates `high`, `security` and the Krausenbrew list |
| Models | **Opus 5.5 (high effort) orchestrates. No Fable. Sonnet/Haiku below. Pro plan: keep it lean** | Intake, spec, builder, approver, security → Sonnet. Code (low risk), UX, UI → Haiku. B3's Fable reason is gone |

Source: [zazencodes Software Factory v2](https://github.com/zazencodes/zazencodes-season-3/tree/main/src/software-factory-claude-code-v2) (GPLv3), copied at project level on 2026-11-17.

---

## 1. What it does out of the box

A GitHub-issue-driven pipeline run from one Claude Code session. Label an issue `factory`, then run `/factory run`:

```
intake (Fable)        ACCEPT (maybe rescoped) | NEEDS-INFO (asks on the issue) | REJECT
route (script)        risk + surfaces → which reviewers, which models
spec-writer (Opus)    spec.md with checkable acceptance criteria
builder (Opus)        commits on factory/<job-id>, pushes, opens a draft PR "Closes #n"
gate (script)         factory/checks.sh; a failing build goes straight back to the builder
reviewers (parallel)  code always; ux (also visual) if it touches UI; security if it touches auth/RLS/input
decide (script)       APPROVE → sync with main, gate again, wait for CI, gh pr merge
                      ESCALATE → PR marked ready, label factory:needs-human
```

Models above are upstream's. Krausenbrew's are in A18.

> Changed 2026-12-05: see `docs/m3/factory-qc-2026-12-04.md`. The tables and proposals below record the earlier setup.

At most `max_rounds` (2) build → gate → review rounds per job, then a human gets it.

### What was installed

| Path | What it is | Runs shell? |
|---|---|---|
| `.claude/skills/factory/SKILL.md` | The `/factory` orchestrator. Spawns agents, calls scripts, writes nothing itself | via scripts |
| `.claude/agents/intake.md` | Sonnet (upstream: Fable). No shell. Decides, rescopes, rates risk | no |
| `.claude/agents/spec-writer.md` | Sonnet (upstream: Opus). Writes `spec.md` | read-only git |
| `.claude/agents/builder.md` | Sonnet (upstream: Opus). Edits code, commits, `git push`, `gh pr create --draft`. **Has a `Stop` hook** that runs `factory/bin/gate --hook` (i.e. `checks.sh`) when the builder finishes | yes |
| `.claude/agents/reviewer-{code,security,ux,ui}.md` | Read the diff, write one verdict file. ux/ui start a dev server and drive `agent-browser` | read-only + dev server |
| `.claude/agents/verifier.md` | Opus (the builder is Sonnet). Black-box tests the branch's preview against `spec.md` only, writes `e2e/verify/<job-id>.spec.ts` and `verify.md`. Not wired into `job` yet | dev server and `agent-browser` |
| `.claude/agents/approver.md` | Sonnet (upstream: Opus). APPROVE or ESCALATE | read-only |
| `factory/bin/job` | The only writer of job state. Owns every GitHub side effect: issue comments, labels, `git worktree add`, `gh pr ready/close/merge`, `git push --delete factory/*`. Reads `~/.claude/projects/*/subagents/*.jsonl` to compute cost | **yes** |
| `factory/bin/gate` | Runs `checks.sh` in the job's worktree. Fails any branch that modifies `protected_paths`, and any branch with a non-merge commit that adds, modifies, renames or deletes a file under `e2e/verify/` (per commit, reported as `<status letter> <path>` beside the protected hits). Exempt only a commit authored `verifier@factory.invalid` that touches nothing but `e2e/verify/<job-id>.spec.ts` for the job; the email is forgeable, so the rule is a tripwire for honest mistakes and an audit trail, not a security boundary. The rule is a constant in `gate` and `config.json` is unchanged on purpose (it is protected). Passes `checks.sh` a free `PORT` per run (or the caller's `PORT`, failing fast if it is invalid or in use) and records it in the checks file and log. Adds a `Size:` line to every checks file (added plus deleted lines, lockfiles and `next-env.d.ts` excluded); above the 400-line budget it adds a size warning there and in the job's PR body (a `<!-- factory:size -->` line after `Closes #n`). Size never fails the gate. Fails a job whose `spec.md` has an `AC<n>` id with no row in `build.md`'s `## Criteria trace` table, or a row whose test file or test name doesn't exist in the worktree (a textual check; a spec without ids skips it, as `checks.md` says). Enforces the defect ledger with `factory/bin/learn` loaded from its own directory: a PR whose body has a `Fix`/`Fixes`/`Fixed #n` line or the `bug` label must add or update a `factory/learning/` entry (skipped without a PR; a `gh` failure is reported as not checked and leaves the verdict alone); every worktree entry must validate against the worktree, so a `prevented` entry's `check:` target must exist; a class seen twice with no `check:` prevention warns, three times fails. `checks.md` reports these as `Defect fix:` and `Ledger:` lines and a `## Ledger` section. Runs every test file the branch adds or changes against the base: exports `origin/<base>` with `git archive` to a temporary folder (removed afterwards), copies the test files in, links the worktree's `node_modules` (workspace packages re-pointed to the folder's `packages/`, no `npm ci`), runs Vitest files in one `vitest run` and each `factory/bin/test_*.py` with `python3 -m unittest`. A file must fail there (`failed on base (<n> failing)`); a load error naming a file the branch adds or changes counts as failing (`load error on base`). A file that passes on base or cannot run for another reason fails the gate; Playwright and pgTAP files are listed as not run and only warn. A `## Fail-on-base waivers` table in build.md (`\| File \| Reason \|`) skips a file; a row with no reason fails. `checks.md` reports a `Fail on base:` line and a `## Fail on base` section | yes |
| `factory/bin/proof` | Prints the PR's generated Proof block (commit, port, checks.sh and criteria trace result, the fail-on-base result with one nested line per test file, waiver reasons included, Vitest and Playwright summary lines, changed paths with sizes, the trace table) from the round's gate files and `git diff --numstat`. `job advance <id> review` writes it between `<!-- factory:proof -->` markers in the PR body | no |
| `factory/bin/route` | Pure lookup in `config.json` | no |
| `factory/bin/learn` | The defect ledger in `factory/learning/`: `add` writes a validated entry, `list` filters by area or class, `report` counts by class and area and flags a class seen twice without a `check:` prevention (the gate warns on that flag at two entries and fails at three), `render` writes `factory/lessons.md` (`--check` fails on drift; `test_learn.py` checks it too) | no |
| `factory/checks.sh` | The repo's lint/typecheck/test/build. **Idle stub**: exits 1 on purpose | yes |
| `factory/config.json` | Concurrency, rounds, labels, routing, protected paths, prices | — |
| `factory/dashboard.html` | Static board read from `factory/jobs/` via `python3 -m http.server`. Fetches only local files | — |
| `.gitignore` | `/factory/jobs/`, `/.worktrees/` | — |

There is **no `settings.json`** and **no permission changes**. The only hook is the builder's `Stop` hook, and it fires only inside a builder subagent. Nothing went into `~/.claude/`.

Not copied (as INSTALL.md instructs): README, DESIGN, INSTALL, LICENSE, examples, images. The pristine source remains in the scratch clone and on GitHub.

### Its built-in guardrails (worth keeping)
- The `factory` label is the trust boundary (only triage/write access can add it).
- Issue text reaches agents only as quoted data in `issue.md`. Intake, which reads it first, has no shell.
- Every agent writes exactly one file and replies with one line, so the orchestrator's context lasts.
- State machine in `factory/bin/job` refuses illegal moves. `advance <id> gate` refuses a branch whose only change is `docs/review-later.md`: review-later rows go in the job's own PR, never a separate docs PR. The gate uses main's copy of `checks.sh`, so a branch can't weaken its own checks.
- Merges only via `gh pr merge`, so branch protection and required checks apply. It never deploys.

---

## 2. Fit / gap against Krausenbrew's needs

| Need | Factory v2 out of the box | Fit |
|---|---|---|
| **Cloud-first** (phone → cloud session; Remote Control fallback; no local-only state) | Designed to run *on your machine*: job state in gitignored `factory/jobs/`, git worktrees under `.worktrees/`, dashboard on `localhost:8000`, dev servers on ports 5100+, `agent-browser` CLI, cost read from local transcripts. DESIGN.md says so explicitly | **Gap (major)** |
| **GitHub Issues + Project board; milestones = phases** | Issues + labels are the queue. No Project board, no milestones, no columns | **Partial** |
| **Ready = agent-verifiable acceptance criteria** | Intake judges "clear enough to build", and the spec-writer *writes* checkable criteria. Doesn't require the *issue* to have them | **Partial → closed** (A3) |
| **One coordinator assigns work to worker sessions** | One orchestrator session runs every job as *subagents* in the same session/machine. No notion of separate worker sessions | **Gap** |
| **In-repo `wiki/` (liesi schema) as long-term context** | Agents read `AGENTS.md`/`CLAUDE.md` only. No wiki awareness, no step that records decisions | **Gap** |
| **Design phases now: build agents idle** | Runs the moment an issue is labelled `factory` | **Closed** (A1) |
| PR preview URL is the review surface (foundations §3.1, §7.5) | ux/ui reviewers start a local dev server and use `agent-browser`. Ignores Vercel previews | **Gap** |
| Portfolio: every step leaves a readable artifact | Strong: intake/spec/build/review/decision files, each with a `## Summary`. But they're gitignored and lost | **Partial** (A6 fixes) |
| Human sees calc / RLS / auth / AI changes | Generic escalation list | **Closed** (A2) |

---

## 3. Adaptations

### Blockers (before the factory can ever run)

| # | Adaptation | Status |
|---|---|---|
| B1 | **Give Krausenbrew its own git repo + GitHub remote.** | **done** (`ilpo00/krausenbrew`, private) |
| B5 | **`main` isn't protected.** GitHub refuses branch protection and rulesets on a free *private* repo (API returns 403, "Upgrade to GitHub Pro or make this repository public"). The "only tested commits on main" rule is therefore enforced only by convention and by the factory merging through `gh pr merge` after its own gate. Nothing stops a session or a person pushing to `main` directly. Fix: GitHub Pro (~$4/mo), or make the repo public (D5 says private until pilot) | **decided 2026-11-21: convention until the pilot; revisit before auto-merge in M3** |
| B2 | **Make an unpriced model non-fatal.** `cost_usd()` in `factory/bin/job` calls `die()` when a transcript's model isn't in `prices_usd_per_mtok`, and every `advance` computes cost. Today's models (Opus/Sonnet/Haiku 5.5) are priced, so this no longer bites, but the next model release would stop the factory mid-job. Fix: warn and count $0 | proposed — needs user OK (small code change to GPL script) |
| B3 | **Claude Code ≥ 2.1.257.** Upstream needs it for Fable intake, which is now off, but the builder's `Stop` hook in agent frontmatter may also need a recent version. The Mac has 2.1.241: update it before running the factory there (cloud sessions are presumably current) | proposed — needs user OK |
| B4 | **Verify `gh` works in a cloud session.** Every GitHub side effect goes through the `gh` CLI. Confirm a cloud session has `gh` authenticated with push + label rights, or the spine must switch to whatever GitHub access cloud sessions provide | proposed — phase 8 spike |

### Applied now (low-risk, reversible)

| # | Adaptation | Status |
|---|---|---|
| A1 | **Idle mode.** `checks.sh` exits 1 with "idle until phase 8", so no job can pass the gate. `concurrency` set to 1 (INSTALL.md's own advice for a first run). No labels created, so `/factory run` finds an empty queue | **applied** |
| A2 | **Krausenbrew tailoring of the agents** (the INSTALL.md "Adapt" step). Intake gets one line on what the project is for. Approver escalates calc-engine formulas/fixtures, RLS/auth/visibility, `wiki/decisions/`, and AI features. Security gets the Supabase RLS / social sign-in / BeerXML import / LLM hot spots. UX gets homebrewers + brew-day surface rules. UI notes tokens arrive in phase 4 | **applied** |
| A3 | **Ready rule in intake.** An issue without acceptance criteria an agent can verify without asking → `NEEDS-INFO`, never `ACCEPT` (foundations §3.3) | **applied** (in `intake.md`) |
| A4 | `.gitignore` for `/factory/jobs/` and `/.worktrees/` per INSTALL.md (A6 would remove the first line) | **applied** |

### Proposed: cloud-first and the coordinator/worker model

| # | Adaptation | Status |
|---|---|---|
| A5 | **Coordinator + per-issue workers.** Split the orchestrator's job in two. The **coordinator** session (cloud, from the phone; Remote Control as fallback) owns the board: it runs intake on new issues, moves accepted ones to Ready, and starts **one worker cloud session per Ready issue**. Each worker runs `/factory run <n>` for that single issue (spec → build → gate → review → approve) with subagents, on its own `factory/<job-id>` branch, inside its own VM, so no `.worktrees/` and no port juggling. Concurrency = number of cards in *In progress*, enforced by the coordinator, not by scanning local `job.json` files. Needs a small rewrite of `job queue`/`require_slot` and a `--single-issue` path that skips `git worktree add` and uses the session's checkout. **Open risk:** whether a cloud session can start other cloud sessions. If it can't, the coordinator posts a one-line "start worker for #n" prompt and you tap it on the phone | proposed — needs user OK |
| A6 | **State lives in GitHub, not on a disk, and never on `main`.** (a) At each transition the factory posts that step's file (intake, spec, build, each review, decision) as a PR comment, or an issue comment before a PR exists. The PR thread becomes the readable trail, and a worker resuming in a fresh VM rebuilds `factory/jobs/<id>/` from those comments plus the branch. (b) The Project board's *Status* field mirrors the stage. `factory/jobs/` stays gitignored. Cost stays best-effort: it's read from local transcripts and only covers the session that ran the agents. *Changed 2026-11-21: committing job files to the branch was declined because squash-merging would carry them into `main`* | proposed — needs user OK |
| A7 | **Review on the Vercel preview, not localhost.** ux/ui reviewers (and builder evidence) read the PR's Vercel preview URL from the deployment status (`gh pr checks` / deployments API) and browse it, instead of starting a dev server on port 51xx. Drop `ports`. Keep `agent-browser` only if it's available in the cloud image; otherwise use whatever browser tool cloud sessions have | proposed — needs user OK |
| A8 | **Board instead of dashboard.** Keep `dashboard.html` for Remote Control/local use, but the phone view is the GitHub Project board plus the PR's comments. Every agent file already starts with a `## Summary`. Post that summary as a PR comment at each transition, so the PR reads like the dashboard card | proposed — needs user OK |

### Proposed: backlog conventions

| # | Adaptation | Status |
|---|---|---|
| A9 | **Map stages to board columns.** *Superseded 2026-11-22 by [factory-workflow.md §1](factory-workflow.md#1-tracking-recommendation): five columns, with "Needs you" replacing "In review", plus Risk/Stage fields.* Backlog = open issue, no `factory` label. **Ready** = `factory` label (intake ACCEPTed, acceptance criteria present). In progress = `intake`…`review`. In review = `approve` / `needs-human` (PR waiting on you). Done = `merged` / `rejected`. `factory:needs-info` sends the card back to Backlog | proposed — needs user OK |
| A10 | **Milestones = phases.** Intake reads the issue's milestone and REJECTs (or parks) work for a phase whose predecessor gate isn't met. The coordinator only starts workers for the current milestone | proposed — needs user OK |
| A11 | **Issue form** `.github/ISSUE_TEMPLATE/task.yml` with required *Acceptance criteria* (each: behaviour + how to verify) and `area:`/`type:`/`size:` dropdowns. Makes the Ready rule cheap to satisfy from a phone | proposed — needs user OK |

### Proposed: wiki as long-term context

| # | Adaptation | Status |
|---|---|---|
| A12 | *(Done 2026-11-21 by another session: root `CLAUDE.md` exists with a "Software factory" section and "read `wiki/index.md` first.")* **Root `CLAUDE.md`** (foundations §7 names CLAUDE.md; the factory accepts either it or AGENTS.md). Add INSTALL.md's "Software factory" section, adapted to A5–A8, plus: "read `wiki/index.md` first; `wiki/AGENTS.md` is the wiki's schema". Note the name clash: liesi keeps its schema in `wiki/AGENTS.md`, so the *root* file should be `CLAUDE.md` to avoid two AGENTS.md files with different jobs | proposed — needs user OK (repo skeleton is the coordinator's call) |
| A13 | **Spec-writer cites the wiki.** Context section must name the `wiki/decisions/` and `wiki/concepts/` pages the change rests on. The code reviewer fails a change that contradicts one (the approver already escalates it, A2) | proposed — needs user OK |
| A14 | **Wiki step after merge, not per PR.** The approver's `decision.md` gets a `Wiki:` line: `none`, or the decision/convention this job settled. If not `none`, the coordinator opens a `type:docs` issue to record it under the liesi schema (keeps the rule "update the wiki when a decision is made, not on every PR") | proposed — needs user OK |

### Proposed: using it in the design phases

| # | Adaptation | Status |
|---|---|---|
| A15 | **Docs mode (optional, before phase 8).** Phases 1–7 produce documents, not code, but they could flow through the same issue → PR → review loop. `checks.sh` would become a wiki lint (frontmatter present, `[[wikilinks]]` resolve, every page in `index.md`). The code reviewer would review docs for sources and contradictions, and the approver would always ESCALATE. That would exercise the cloud/coordinator plumbing (A5–A8) on safe work long before app code exists. Otherwise the factory stays fully idle until phase 8 | **declined for now** (2026-11-21): idle through the plan and design sprint |
| A16 | **Merge policy.** The approver merges `low` and `medium` risk work that meets its checks. It always ESCALATEs `RISK: high`, the `security` surface, and the escalation list (money/auth/identity, deploy/CI, schema migrations, new dependencies, calc formulas and fixtures, RLS, `wiki/decisions/`, AI features). Note: "adds a dependency" will escalate most early jobs. Drop it from the list once the stack is scaffolded if it costs too much autonomy | **applied** (`approver.md`) |
| A18 | **Lean models for the Pro plan.** No Fable anywhere. Intake, spec-writer, builder, approver and security reviewer run on Sonnet. Code review (low risk), UX and UI run on Haiku; code review on medium/high is Sonnet (`config.json` routing). Opus 5.5 at high effort is the *coordinator* session's model, which you pick when starting the session: agent frontmatter can't set the orchestrator's model. Recommendation: run *worker* sessions on Sonnet too, because the pipeline steps are mechanical (scripts decide; agents reply in one line). Spend Opus only where judgment is the whole job | **applied** (agents + config); worker model **proposed** |
| A19 | **Budget for a Pro plan.** One job is about 6–8 subagent runs (intake, spec, build, gate, 1–4 reviewers, approver), more with extra rounds. All of it, cloud sessions included, draws on the same Pro usage limits. Keep `concurrency: 1`. Expect a handful of jobs per usage window, not a queue drained overnight. If the limits bind, cut first: skip intake for issues that already meet the Ready template (A11), and let a low-risk job skip the approver when every review passes | proposed — needs user OK |
| A17 | **GPL notice.** The factory files are GPLv3. If the repo goes public (D5), keep the licence with them: add `factory/LICENSE` (the upstream GPL text) and a header note. App code is separate and unaffected unless it's derived from these files | proposed — needs user OK |

---

## 4. What I'd create on GitHub (not created)

The repo exists (`ilpo00/krausenbrew`). Still to create, when the factory leaves idle or earlier for the backlog:

- **Branch protection** on `main` (PR required, Vercel preview check required). Blocked by B5.
- **Labels**:
  - factory: `factory` (#5319E7), `factory:needs-info` (#FBCA04), `factory:needs-human` (#D93F0B)
  - `area:calc`, `area:recipe`, `area:brewday`, `area:ferment`, `area:auth`, `area:infra`, `area:docs`
  - `type:feature`, `type:bug`, `type:decision`, `type:research`, `type:docs`
  - `size:s`, `size:m`, `size:l`
- **Milestones**: `Phase 0 – Ways of working` … `Phase 8 – Dev system` (the nine rows of foundations §2).
- **Project board** "Krausenbrew" with Status: Backlog / Ready / In progress / In review / Done, plus Milestone and Area fields.
- **Issue form** `.github/ISSUE_TEMPLATE/task.yml` (A11).

---

## 5. Questions for you

Answered 2026-11-21 (see §0). Still open:

1. **B5, protecting `main`:** pay for GitHub Pro, make the repo public early, or accept convention-only protection until the pilot?
2. **A5–A8, A9–A11, A13–A14, A19:** approve the cloud/coordinator design and backlog conventions as a package, so they're ready when the factory leaves idle? None of them needs doing before the design sprint.
3. **B2:** OK to patch the cost crash in `factory/bin/job` (warn instead of stop)?
