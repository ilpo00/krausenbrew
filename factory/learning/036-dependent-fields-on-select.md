---
source: agent-mistake
class: missing-requirement
area: [ui, recipes]
escape: Editor tests changed a hop's use without checking the time it carried over
prevention: check:app/recipes/[id]/recipe-view-hop-use.test.tsx
status: prevented
refs: [#324]
---
# When a select changes what another field means, set that field in the same edit and remount its input
