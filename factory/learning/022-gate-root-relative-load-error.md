---
source: agent-mistake
class: test-gap
area: [factory]
escape: blames_branch was tested only with relative and @/ import specifiers
prevention: check:factory/bin/test_gate.py
status: prevented
refs: [#131, #149]
---
# Blame root-relative load errors on branch files

Vitest reports an unresolved `@/app/x` import as `Cannot find module '/app/x'`, root-relative with a leading slash. The fail-on-base check did not match that to the branch's new `app/x.tsx`, so job 038 failed the gate although its new tests failed on base for the right reason. Fixed in factory/bin/gate; the load-error test now covers the root-relative form.
