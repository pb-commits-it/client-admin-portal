#!/bin/sh
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname -- "$0")/.."
python3 scripts/check_workflows.py
test "$(npm --version)" = "11.6.0"
if [ ! -d node_modules ]; then
  npm ci --ignore-scripts --no-audit --no-fund
fi
npm run check
if [ -x scripts/walkthrough.sh ]; then
  ./scripts/walkthrough.sh --smoke
fi
rm -rf dist .build
printf '%s\n' PASS
