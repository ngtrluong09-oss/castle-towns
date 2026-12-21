#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
python3 scripts/generate_seed.py
npx wrangler d1 execute castle-towns-db --local --file=migrations/schema.sql
npx wrangler d1 execute castle-towns-db --local --file=migrations/seed.sql
npx wrangler d1 execute castle-towns-db --local --command "SELECT COUNT(*) AS towns FROM towns;"
