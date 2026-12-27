---
source: agent-mistake
class: wrong-assumption
area: [ui, e2e]
escape: The signed-in e2e test skips in the gate and passed on macOS with 2 px to spare; only CI on Linux showed the wrap
prevention: check:e2e/nav-v2.spec.ts
status: prevented
refs: [#304]
---
# A one-row layout measured with macOS fonts can wrap on Linux: check 360 px in a Linux browser, with the longest label the row can show
