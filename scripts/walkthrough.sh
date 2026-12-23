#!/bin/sh
# One-command loopback walkthrough for client-admin-portal (Project 12).
# Binds strictly to 127.0.0.1 and requires zero sibling repositories.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
server=""

stop() {
  if [ -n "$server" ] && kill -0 "$server" 2>/dev/null; then
    kill -TERM "$server" 2>/dev/null || true
    wait "$server" 2>/dev/null || true
  fi
  server=""
}
trap 'stop' EXIT
trap 'stop; trap - EXIT; exit 130' INT
trap 'stop; trap - EXIT; exit 143' TERM

cd "$root"
if [ ! -d node_modules ]; then
  npm ci --ignore-scripts --no-audit --no-fund
fi
if [ ! -f dist/index.html ]; then
  npm run build >/dev/null
fi

for arg in "$@"; do
  if [ "$arg" = "--smoke" ]; then
    exec node tools/walkthrough-server.mjs "$@"
  fi
done

node tools/walkthrough-server.mjs "$@" &
server=$!
status=0
wait "$server" || status=$?
server=""
exit "$status"
