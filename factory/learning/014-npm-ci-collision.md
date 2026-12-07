---
source: ci-failure
class: race
area: [factory, gate, npm]
escape: none; checks.sh retries npm ci once
prevention: lesson
why_not_automated: checks.sh retries npm ci after removing node_modules (PR #52), which hides the collision rather than preventing it; nothing checks that the builder's npm has stopped.
status: open
refs: [#52]
---
# Never run npm ci in a worktree while another npm runs there: the gate's and the builder's collided with ENOTEMPTY.

Source: docs/review-later.md row 34 (seen on #12 and #13) and docs/m3/v1-retrospective.md "What did not work" item 6 (three times; the builder's final notification arrives after its report).
