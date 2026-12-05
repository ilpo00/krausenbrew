# Factory lessons

What reviewers have sent back more than once. Builders and spec writers read
this. The coordinator adds a line when a finding repeats; keep it short.

- After an action removes or replaces the focused element, move focus to a
  sensible place and test it.
- One `role="status"` region per message; don't announce the same thing twice.
- Check 390 px width: nothing overflows, targets stay tappable.
- Never show "Saved" while an edit is staged, pending or unacknowledged.
- A test must fail on the old code. Prove it once and say so in build.md.
- Read-only state needs its own look: disabled styling and why it is disabled.
- Amounts: never format a positive value as 0; handle very small numbers.
- Same-tab navigation releases document locks; server-rendered data may be stale.
- Write no scratch pages or files inside the worktree.
