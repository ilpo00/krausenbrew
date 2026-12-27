---
source: agent-mistake
class: test-gap
area: [recipes, tests]
escape: the e2e test asserted the button visible before clicking, which gave the 300 ms idle commit time to run; found by persona testing
prevention: check:e2e/round-amounts.spec.ts
status: prevented
refs: []
---
# A click is lost when the blur it causes commits something that moves the button: commit before the button appears, and click it at once after leaving the field in a test
