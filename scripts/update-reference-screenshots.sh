#!/usr/bin/env bash
# Re-renders the reference city screenshot baselines on Linux (PRD decision 27), inside the
# Playwright Docker image, so they match CI. Run from the repository root:
#
#   docker run --rm -v "$PWD:/work" -w /work mcr.microsoft.com/playwright:v1.65.1-noble \
#     bash scripts/update-reference-screenshots.sh
#
# It builds the site in a scratch copy (so the host's node_modules are untouched), serves it, and
# writes the new baselines back into e2e/__screenshots__.
set -euo pipefail
WORK=$(mktemp -d)
tar --exclude=node_modules --exclude=dist --exclude=.git --exclude=.claude -cf - . | tar -xf - -C "$WORK"
cd "$WORK"
corepack enable >/dev/null 2>&1 || npm install -g pnpm@12 >/dev/null
CI=1 pnpm install --frozen-lockfile
pnpm build
pnpm exec playwright test e2e/reference.spec.ts --update-snapshots --workers=1
mkdir -p /work/e2e/__screenshots__
cp -R e2e/__screenshots__/. /work/e2e/__screenshots__/
