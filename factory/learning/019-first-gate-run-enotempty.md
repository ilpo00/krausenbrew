---
source: ci-failure
class: race
area: [factory, gate, npm]
escape: the gate's first run after a build failed with npm ENOTEMPTY; the rerun passed
prevention: lesson
why_not_automated: factory/checks.sh is a protected path, and the proposed check (retry the node_modules removal after a short wait, or have the gate wait for the builder's completion) needs a coordinator change.
status: open
refs: []
---
# The gate's first run after a build fails with npm ENOTEMPTY and the rerun passes; the cause is unconfirmed, so read the failure before acting on it.

In jobs 027, 027, 028, 030 and 031 every first gate run after a build failed this way and every rerun passed. On job 031, npm ci and then the `rm -rf node_modules` fallback in factory/checks.sh both failed on node_modules/next, at a moment when `pgrep -f <job id>` found no process; the builder's completion notification reached the coordinator only after that failure.

The cause is not established. Candidates: the builder agent still active, running commands whose command line does not contain the job id; or a file watcher on the worktree. Source: the coordinator, given to job 031; no other file in the repo records it.
