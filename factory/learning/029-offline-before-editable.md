---
source: agent-mistake
class: race
area: [e2e, recipe]
escape: PR 297 shows the server body read-only while it reads a fresh row; the test waited only for a computed value, and signed-in e2e skips without Supabase
prevention: check:e2e/water.spec.ts
status: prevented
refs: [#297]
---
# In e2e, wait for the field to be editable before cutting the network: a value on screen may be the read-only server copy
