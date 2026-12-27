---
source: agent-mistake
class: missing-requirement
area: [recipes, brew-day]
escape: Starters and new recipes stored a null mash time and no test asserted the step title they produce; found by persona testing
prevention: check:lib/batch/brew-day.test.ts
status: prevented
refs: []
---
# Text a brew-day step needs must have a default in every path that creates a recipe, not only when the brewer types it
