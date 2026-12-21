#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
if [[ ! -d node_modules/wrangler ]]; then
  npm install
fi
bash scripts/seed-local.sh
npx wrangler dev --local --ip 127.0.0.1 --port 8787
