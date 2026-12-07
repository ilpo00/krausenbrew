---
source: agent-mistake
class: race
area: [factory, gate, npm]
escape: the gate's first run failed with npm ENOTEMPTY
prevention: lesson
why_not_automated: The gate cannot tell a finished builder from one whose processes still run; the coordinator now waits for job processes before the gate.
status: open
refs: []
---
# Stop every npm, node and dev-server process you started before you report; the gate's npm ci fails on leftovers.

Four times in this factory (jobs 027, 027, 028 and 030) the gate's first run failed with npm ENOTEMPTY because the builder's processes were still running after it sent its report. Source: the coordinator, given to job 031; no file in the repo records it.
