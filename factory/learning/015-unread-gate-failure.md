---
source: coordinator-mistake
class: other
area: [factory, coordinator]
escape: none; job advance does not ask whether checks.md was read
prevention: lesson
why_not_automated: Reading a failure is a judgement step; no check can tell whether the coordinator read checks.md.
status: open
refs: []
---
# Read the gate failure before advancing a job; a build round was spent on a failure the coordinator had not read.

Source: docs/m3/v1-retrospective.md "What did not work" item 6. The repo does not record which job it was.
