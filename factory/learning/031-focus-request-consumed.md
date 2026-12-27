---
source: agent-mistake
class: race
area: [recipe, e2e]
escape: Component tests always flushed effects right after their own render and always found the element; the loss showed only as a flaky signed-in e2e
prevention: check:app/recipes/[id]/recipe-editor-focus.test.tsx
status: prevented
refs: [#299]
---
# Keep a focus request until its target exists, and apply it only after a render made after the request
