---
source: agent-mistake
class: tooling
area: [factory, shell]
escape: An edit script with relative paths ran in the user's main checkout
prevention: lesson
why_not_automated: Nothing stops a shell script from writing outside the worktree without a sandbox
status: open
refs: []
---
# A script that edits files takes absolute worktree paths: the shell may not be where you think
