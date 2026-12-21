#!/usr/bin/env bash
# Seed remote D1, then deploy the castle-towns Worker.
# Requires Wrangler credentials for Luong's Cloudflare account.
# Does not touch other Workers (matsue-loop, nguyentrungluong).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
if [[ ! -d node_modules/wrangler ]]; then
  npm install
fi
python3 scripts/generate_seed.py
npx wrangler d1 execute castle-towns-db --remote --file=migrations/schema.sql
npx wrangler d1 execute castle-towns-db --remote --file=migrations/seed.sql
npx wrangler deploy
