---
type: decision
status: stable
updated: 2026-11-17
sources: [foundations-md]
tags: [process, documentation, cloud]
---

# Documentation lives in the repo; Obsidian is the reader

Long-term project context lives in `wiki/` (this schema, from liesi), committed with the code. Obsidian opens the repo folder as a vault for reading and editing.

## Why
- Cloud sessions (the primary dev path, driven from a phone) only see the Git repo. A vault outside it would be invisible to them.
- Git gives history and review; Obsidian gives backlinks and graph view.
- Same system as liesi: consistency across projects is itself part of the portfolio story.

## Rules
- Update the wiki when a decision is made or a convention is settled, not per PR.
- Planning documents (phase deliverables) live in `docs/`; the wiki records what they settle. See [[foundations-md]].

Related: [[product-name]].
