---
source: agent-mistake
class: tooling
area: [factory, shell]
escape: A builder ran pgrep -fl to find its test run and the output carried the shell's Upstash token
prevention: lesson
why_not_automated: Needs a tool-call hook; the builder instructions now forbid it
status: open
refs: []
---
# Find your own process by its port: a process listing with arguments or environment prints secrets into the transcript
