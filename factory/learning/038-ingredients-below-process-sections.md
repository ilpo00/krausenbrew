---
source: agent-mistake
class: missing-requirement
area: [ui, recipes]
escape: The new-look editor reused v1's section order and no test or review checked how far down the ingredients start
prevention: check:app/recipes/[id]/recipe-view-lines.test.tsx
status: prevented
refs: [#325]
---
# A restyled page must put what the user came to change near the top at phone width, not keep the old section order
