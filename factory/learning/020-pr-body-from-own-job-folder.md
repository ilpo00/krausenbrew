---
source: agent-mistake
class: tooling
area: [factory, github]
escape: a builder overwrote PR #122's body with a stale body.md from the shared scratchpad; restored at once
prevention: lesson
why_not_automated: The rule is not enforced in code yet: nothing checks where a builder reads a PR body from.
status: open
refs: [#122]
---
# Builders write PR bodies only from files in their own job folder.

A builder wrote PR #122's body from a stale body.md in the shared scratchpad, replacing the real body with a stale one. It was restored at once. Write PR bodies only from files in the job's own folder or inline.
