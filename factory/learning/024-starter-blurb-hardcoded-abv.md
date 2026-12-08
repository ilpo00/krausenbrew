---
source: agent-mistake
class: invariant-breach
area: [catalog, home]
escape: starterProblems checked blurbs for text shape only, so a hand-written ABV passed H1 and surfaced only when H5 showed it next to the engine's figure
prevention: check:packages/catalog/test/starters.test.ts
status: prevented
refs: [#130, #134, #158]
---
# Starter blurbs state no numbers

The porter's blurb said "Good at 4.8 %" while the engine computes 4.7 % for the same recipe, and the home page showed both on one card. Only the engine computes numbers (invariant 1). `starterProblems` now rejects any digit in a blurb, and the porter blurb no longer carries a figure.
