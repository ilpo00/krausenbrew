#!/usr/bin/env bash
# The repo's checks. Exit 0 only when the branch is fit to review.
#
# The gate runs this script from the main checkout with the job's worktree as
# the working directory. Keep it fast, deterministic and non-interactive: no
# watch modes, no prompts, nothing that rewrites files.
#
# KRAUSENBREW: the factory is installed but IDLE. We are in the design phases
# (docs/00-foundations.md §2) and there is no app code, so there is nothing to
# check yet. This script fails on purpose so no job can pass the gate. Replace
# it in phase 8 with the real commands (expected shape, per foundations §7):
#
#   npm ci --prefer-offline
#   npm run lint
#   npm run typecheck
#   npm test -- --run
#   npm run build
set -euo pipefail

echo "Krausenbrew factory is idle until phase 8 (docs/software-factory.md). No checks configured." >&2
exit 1
