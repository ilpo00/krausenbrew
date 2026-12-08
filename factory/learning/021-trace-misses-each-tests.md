---
source: agent-mistake
class: test-gap
area: [factory]
escape: the trace matcher's unit tests used only plain it()/test() titles
prevention: check:factory/bin/test_gate.py
status: prevented
refs: [#115, #146, #147]
---
# Match parametrised test titles (it.each, test.each) in the criteria trace

The #115 trace check looked only for it/test/describe called directly with a string, so jobs 036 and 037 failed the gate although every traced test existed as it.each(...)(title) or test.each`...`(title). Fixed in factory/bin/gate; DeclaresEachTest covers both forms.
