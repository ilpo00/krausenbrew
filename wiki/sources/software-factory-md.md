---
type: source
status: draft
updated: 2026-11-17
sources: []
tags: [process, agents, cloud]
---

# docs/software-factory.md

Source: `docs/software-factory.md`, ingested 2026-11-17. Status draft: most adaptations await the user's OK.

The zazencodes Software Factory v2 (GPLv3), installed at project level and idle. Pipeline: intake → spec → build → gate → reviewers → approver. The main gap is that it assumes one local orchestrator with state on disk; proposals A5–A8 move it to a coordinator + per-issue cloud workers, with state in GitHub. A12–A14 connect it to this wiki.

Pages it informs: [[docs-in-repo]].
