---
source: user-feedback
class: ux
area: [recipe, batch, outbox]
escape: tests pinned the unsaved result for a pending recipe, so refusing looked intended; found by persona testing
prevention: check:app/recipes/[id]/recipe-editor-reading.test.tsx
status: prevented
refs: [#323]
---
# An action that needs the server's copy sends the save and waits; it never refuses and tells the user to wait for a status
