---
type: decision
status: stable
updated: 2026-12-05
sources: [software-factory-md]
tags: [process, verification, pull-requests, factory, code-style]
---

# Every PR carries proof; the user runs verification; code justifies itself by proof, not comments

Every pull request includes a **Proof** section: what was done and how its impact was proven, with evidence a reader can re-run or check. Verification is the most important step, and for now the user runs it on every PR. Code comments are kept to the absolute minimum; a comment never justifies a change, proof does.

## Context
The factory was planned for about 95 % autonomy with an approver that merges low- and medium-risk work by itself ([[software-factory-md]], `docs/factory-workflow.md` §2.3). The user's top product risk is miscalculation ([[m1-plan]]), and trust in the agents' output has not been earned yet. A reviewer's PASS is an opinion; proof is evidence.

## Decision (2026-12-02, the user's hard rule)
1. **Proof in every PR.** The PR body has `## Proof` with:
   - **What changed**, in one to three lines.
   - **How it was proven**: the exact commands run and their relevant output (test counts, golden-fixture diffs, before/after numbers), screenshots or the preview URL with the route and steps for UI, and which acceptance criterion each piece of evidence covers.
   - **How to verify**: steps the user can follow to check it themselves.
   A PR without proof is not reviewable and is not merged.
2. **The user verifies, at the beginning.** Every PR waits for the user's verification before merge; nothing auto-merges. The factory's approver always ESCALATEs. The user relaxes this explicitly, by changing this record, once proof has been reliable over enough PRs.
3. **Minimal comments.** Comment only what the code cannot say (a non-obvious external constraint, a unit at an API boundary). No comments that explain, defend or narrate a change. Rationale goes in the PR's proof, settled decisions in `wiki/decisions/`.

## Relaxed 2026-12-03 (the user)
The user wrote: "You have a permission to work with the software factory and merge all PRs. Work until we have a working v1 application. Document unsure decisions so I can back at those."

- **Rule 2 is relaxed until v1 works.** The approver applied a merge policy: it merges `low` and `medium` risk work that passes. Work it ESCALATEs (high risk, security surface, the escalation list) goes to the coordinator session, which reads the diff and the proof and merges it when it holds up.
- **2026-12-05 (the user):** the approver agent is replaced by a rule, `factory/bin/job decide`: it merges when the gate and every review passed, risk is not high, no security surface, no path in `config.json` `escalate_paths` changed and the builder left no judgment calls. `job merge` waits for the required CI checks. The repository is public.
- **Rule 1 and rule 3 stand.** No proof, no merge, whoever merges.
- **The user verifies afterwards.** Every judgment call a session makes without the user goes into `docs/review-later.md`: what was decided, what else was possible, and which PR it landed in. That is the user's list to come back to.
- Rule 2 comes back, or stays relaxed, by the user changing this record after v1.


- `.github/pull_request_template.md` carries the Proof section.
- `.claude/agents/builder.md` writes the Proof section into the PR; `reviewer-code.md` fails missing proof and justifying comments.
- The autonomy forecast in `docs/factory-workflow.md` §2.3 is superseded: M3 runs at 0 % auto-merge until the user relaxes rule 2.
- Applies to every PR, human or agent, docs or code. For docs-only PRs, proof is what was checked (links, sources, consistency with ADRs).

Related: [[calc-engine-owns-the-numbers]], [[grainfather-as-oracle]], [[phase-0-decisions]].
