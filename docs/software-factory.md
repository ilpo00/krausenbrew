# Krausenbrew: Software Factory

> Status: **draft for review** · 2026-11-17
> Covers phase 8 of `docs/00-foundations.md` early, so the dev system is understood before it's needed, and gives input to decision **D10**. The factory is **installed but idle**: nothing in it can run until the items marked *blocker* below are done.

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
reviewers (parallel)  code always; ux + ui if it touches UI; security if it touches auth/input
approver (Opus)       APPROVE → sync with main, gate again, gh pr merge
                      ESCALATE → PR marked ready, label factory:needs-human
```

At most `max_rounds` (3) build → gate → review rounds per job, then a human gets it.

### What was installed

| Path | What it is | Runs shell? |
|---|---|---|
| `.claude/skills/factory/SKILL.md` | The `/factory` orchestrator. Spawns agents, calls scripts, writes nothing itself | via scripts |
| `.claude/agents/intake.md` | Fable. No shell. Decides, rescopes, rates risk | no |
| `.claude/agents/spec-writer.md` | Opus. Writes `spec.md` | read-only git |
| `.claude/agents/builder.md` | Opus. Edits code, commits, `git push`, `gh pr create --draft`. **Has a `Stop` hook** that runs `factory/bin/gate --hook` (i.e. `checks.sh`) when the builder finishes | yes |
| `.claude/agents/reviewer-{code,security,ux,ui}.md` | Read the diff, write one verdict file. ux/ui start a dev server and drive `agent-browser` | read-only + dev server |
| `.claude/agents/approver.md` | Opus. APPROVE or ESCALATE | read-only |
| `factory/bin/job` | The only writer of job state. Owns every GitHub side effect: issue comments, labels, `git worktree add`, `gh pr ready/close/merge`, `git push --delete factory/*`. Reads `~/.claude/projects/*/subagents/*.jsonl` to compute cost | **yes** |
| `factory/bin/gate` | Runs `checks.sh` in the job's worktree. Fails any branch that modifies `protected_paths` | yes |
| `factory/bin/route` | Pure lookup in `config.json` | no |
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
- State machine in `factory/bin/job` refuses illegal moves. The gate uses main's copy of `checks.sh`, so a branch can't weaken its own checks.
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
| B1 | **Give Krausenbrew its own git repo + GitHub remote.** `/Users/ilmariv/Krausenbrew` currently sits inside a git repo rooted at `/Users/ilmariv` with no remote. `factory/bin/job` would create worktrees and branches in the *home* repo. `git init` in `Krausenbrew/`, then create the GitHub repo (private per D5) | proposed — needs user OK |
| B2 | **Fix a crash on unknown models.** `cost_usd()` in `factory/bin/job` calls `die()` when a transcript's model isn't in `prices_usd_per_mtok`, and `sync()` (which every `advance` calls) computes cost. `config.json` prices `claude-fable-5-1`, but `model: fable` most likely now resolves to `claude-fable-5-2` (current Fable). If so, the first `advance` after intake fails. Fix: make an unpriced model a warning that counts as $0 (and add current model IDs once prices are confirmed) | proposed — needs user OK (code change to GPL script) |
| B3 | **Claude Code ≥ 2.1.257** for Fable intake. The Mac has 2.1.241. Cloud sessions are presumably current; verify | proposed — needs user OK |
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
| A6 | **State lives in GitHub, not on a disk.** (a) Commit each job's folder (`issue.md`, `intake.md`, `spec.md`, `build.md`, `round-*/`, `decision.md`) to its PR branch under `factory/jobs/<id>/`, so it survives the VM, any worker can resume from the branch, and it merges into `main` as the **portfolio trail** foundations §1 asks for. (b) The Project board's *Status* field mirrors the stage. Remove `/factory/jobs/` from `.gitignore`. Cost stays best-effort: it's read from local transcripts and only covers the session that ran the agents | proposed — needs user OK |
| A7 | **Review on the Vercel preview, not localhost.** ux/ui reviewers (and builder evidence) read the PR's Vercel preview URL from the deployment status (`gh pr checks` / deployments API) and browse it, instead of starting a dev server on port 51xx. Drop `ports`. Keep `agent-browser` only if it's available in the cloud image; otherwise use whatever browser tool cloud sessions have | proposed — needs user OK |
| A8 | **Board instead of dashboard.** Keep `dashboard.html` for Remote Control/local use, but the phone view is the GitHub Project board plus the PR's comments. Every agent file already starts with a `## Summary`. Post that summary as a PR comment at each transition, so the PR reads like the dashboard card | proposed — needs user OK |

### Proposed: backlog conventions

| # | Adaptation | Status |
|---|---|---|
| A9 | **Map stages to board columns.** Backlog = open issue, no `factory` label. **Ready** = `factory` label (intake ACCEPTed, acceptance criteria present). In progress = `intake`…`review`. In review = `approve` / `needs-human` (PR waiting on you). Done = `merged` / `rejected`. `factory:needs-info` sends the card back to Backlog | proposed — needs user OK |
| A10 | **Milestones = phases.** Intake reads the issue's milestone and REJECTs (or parks) work for a phase whose predecessor gate isn't met. The coordinator only starts workers for the current milestone | proposed — needs user OK |
| A11 | **Issue form** `.github/ISSUE_TEMPLATE/task.yml` with required *Acceptance criteria* (each: behaviour + how to verify) and `area:`/`type:`/`size:` dropdowns. Makes the Ready rule cheap to satisfy from a phone | proposed — needs user OK |

### Proposed: wiki as long-term context

| # | Adaptation | Status |
|---|---|---|
| A12 | **Root `CLAUDE.md`** (foundations §7 names CLAUDE.md; the factory accepts either it or AGENTS.md). Add INSTALL.md's "Software factory" section, adapted to A5–A8, plus: "read `wiki/index.md` first; `wiki/AGENTS.md` is the wiki's schema". Note the name clash: liesi keeps its schema in `wiki/AGENTS.md`, so the *root* file should be `CLAUDE.md` to avoid two AGENTS.md files with different jobs | proposed — needs user OK (repo skeleton is the coordinator's call) |
| A13 | **Spec-writer cites the wiki.** Context section must name the `wiki/decisions/` and `wiki/concepts/` pages the change rests on. The code reviewer fails a change that contradicts one (the approver already escalates it, A2) | proposed — needs user OK |
| A14 | **Wiki step after merge, not per PR.** The approver's `decision.md` gets a `Wiki:` line: `none`, or the decision/convention this job settled. If not `none`, the coordinator opens a `type:docs` issue to record it under the liesi schema (keeps the rule "update the wiki when a decision is made, not on every PR") | proposed — needs user OK |

### Proposed: using it in the design phases

| # | Adaptation | Status |
|---|---|---|
| A15 | **Docs mode (optional, before phase 8).** Phases 1–7 produce documents, not code, but they could flow through the same issue → PR → review loop. `checks.sh` would become a wiki lint (frontmatter present, `[[wikilinks]]` resolve, every page in `index.md`). The code reviewer would review docs for sources and contradictions, and the approver would always ESCALATE. That would exercise the cloud/coordinator plumbing (A5–A8) on safe work long before app code exists. Otherwise the factory stays fully idle until phase 8 | proposed — needs user OK |
| A16 | **Merge policy while trust is built.** Upstream auto-merges whatever the approver APPROVEs. Proposal: approver always ESCALATEs for the first ~10 jobs (one-line switch in `approver.md`), then auto-merge only `risk: low` with no `ui`/`security` surface, behind branch protection that requires the Vercel check | proposed — needs user OK |
| A17 | **GPL notice.** The factory files are GPLv3. If the repo goes public (D5), keep the licence with them: add `factory/LICENSE` (the upstream GPL text) and a header note. App code is separate and unaffected unless it's derived from these files | proposed — needs user OK |

---

## 4. What I'd create on GitHub (not created)

Once B1 is approved:

- **Repo** `krausenbrew` (private until pilot, per D5). Default branch `main`, branch protection: PR required, Vercel preview check required.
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

1. **Own repo now (B1)?** Can I `git init` Krausenbrew as its own repo and create the private GitHub repo, or does that wait for D1 (name/trademark check)?
2. **D10, v1 retrospective:** what from your v1 factory worked or failed? In particular, did you run one orchestrator with subagents (as upstream does) or separate sessions per job? That decides A5.
3. **Job trail in `main` (A6)?** OK to commit each job's intake/spec/build/review/decision files into the repo as the portfolio trail, or would you rather keep them only as PR comments?
4. **Docs mode (A15)?** Run phases 1–7 through the factory loop now (docs only, always escalated), or keep it fully idle until phase 8?
5. **Merge policy (A16)?** Escalate everything at first, or allow auto-merge for low-risk changes from day one?
6. **Fable at intake:** it can bill to usage credits depending on your plan. Keep Fable, or run intake on Opus?
