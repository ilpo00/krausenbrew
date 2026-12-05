#!/usr/bin/env bash
# The repo's checks: the same commands as .github/workflows/ci.yml. Exit 0 only
# when the branch is fit to review. Runs in the job's worktree; non-interactive.
set -euo pipefail

npm ci --prefer-offline --no-audit --no-fund || { rm -rf node_modules; npm ci --prefer-offline --no-audit --no-fund; }
npm run lint
npm run typecheck
npm test
npm run test:golden
rm -rf .next
npm run build
npx playwright install chromium
npm run test:e2e
