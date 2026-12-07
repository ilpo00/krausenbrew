---
source: reviewer-finding
class: ux
area: [ui, a11y]
escape: ux reviewer; no automated live-region check
prevention: lesson
why_not_automated: No lint or axe rule in the repo counts role=status regions per message.
status: open
refs: [#81]
---
# One role="status" region per message; don't announce the same thing twice.

Seeded from the hand-written factory/lessons.md, which listed what reviewers sent back more than once. The repo does not record which jobs or findings it came from. #81 still shipped two role="status" regions on read-only brew day (docs/review-later.md row 117).
