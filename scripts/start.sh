#!/usr/bin/env bash
# Production-style start (used by the Constellation launcher): build the UI when it is missing or older than its
# sources, then serve UI + API from one process on 127.0.0.1:5720, with the API also on 5721 for the contract.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -d node_modules ] || npm ci --no-audit --no-fund
newer_source() { find web src wings bridge \( -name node_modules -o -path web/dist \) -prune -o -type f -newer web/dist/index.html -print | head -n 1; }
if [ ! -f web/dist/index.html ] || [ -n "$(newer_source)" ]; then npx vite build --config web/vite.config.ts >/dev/null; fi
export WITNESS_PORT="${API_PORT:-${WITNESS_PORT:-5721}}"
WEB="${WEB_PORT:-${WITNESS_WEB_PORT:-5720}}"
node src/server/main.ts & API=$!
trap 'kill $API 2>/dev/null || true' EXIT INT TERM
APIP="$WITNESS_PORT"
WITNESS_PORT="$WEB" API_PORT="$APIP" node src/server/proxy.ts
