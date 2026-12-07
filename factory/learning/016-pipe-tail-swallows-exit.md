---
source: agent-mistake
class: tooling
area: [factory, shell]
escape: none; a pipeline's exit status is the last command's
prevention: lesson
why_not_automated: Agents' ad-hoc shell commands are not linted; set -o pipefail only helps inside scripts.
status: open
refs: []
---
# Never end a check command in | tail: an && chain piped to tail reported success after a step failed.

The repo has no record of where this happened: no job file, review-later row or PR names it. It is seeded from the issue (#114) alone.
