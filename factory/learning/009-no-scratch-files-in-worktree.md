---
source: reviewer-finding
class: tooling
area: [factory]
escape: the gate, only once a scratch file breaks the build
prevention: lesson
why_not_automated: Agents write files with their own tools; nothing checks the worktree for untracked scratch files.
status: open
refs: [#76]
---
# Write no scratch pages or files inside the worktree.

Seeded from the hand-written factory/lessons.md, which listed what reviewers sent back more than once. The repo does not record which jobs or findings it came from. #76's pre-merge gate failed on stale .next types from a reviewer's scratch page (docs/review-later.md row 106).
