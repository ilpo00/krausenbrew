---
source: post-merge-fix
class: tooling
area: [factory, build]
escape: the pre-merge gate failed, but on the environment, not the code
prevention: lesson
why_not_automated: Nothing stops a reviewer writing a scratch page inside the worktree, and checks.sh does not clear .next.
status: open
refs: [#76, #91]
---
# Clear .next before blaming the code: a reviewer's scratch page left stale types that failed #76's pre-merge gate.

Source: docs/m3/factory-qc-2026-12-04.md line 16 and docs/review-later.md row 106 (PR #91).
