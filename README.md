# 城下町アトラス · Castle town explorer

Cloudflare Worker + D1 app. The browser loads a thin front-end from `public/` and asks `/api/*` for filtered lists, chart points, summary statistics, and one-town detail. The full dataset and scoring stay in D1.

## Local development

```sh
npm install
npm run db:local          # schema + seed into local D1
npx wrangler dev --local --ip 127.0.0.1 --port 8787
```

Or `npm run dev`, which seeds local D1 and starts Wrangler.

Open http://127.0.0.1:8787/

## Data

- `data/castle_towns.json`: 223 rows built from `data/castle_towns_v2.csv` by `build_data.py`.
- `migrations/schema.sql` and `migrations/seed.sql`: generated from that JSON by `python3 scripts/generate_seed.py`.
- The public site does not ship `castle_towns.json`. CSV / sources / stats downloads are served from D1 at `/api/export/*`.

## API

| Endpoint | Purpose |
| --- | --- |
| `GET /api/facets` | Status counts, prefectures, Matsue reference, chart bounds |
| `GET /api/towns` | Filtered, searched, and sorted list plus summary for the current selection |
| `GET /api/summary` | Summary statistics for the same filters |
| `GET /api/towns/lookup?town=` | Resolve `municipal_code` or `city_ascii` to a row id |
| `GET /api/towns/:id` | Full detail for one town, including citation fields |
| `GET /api/method` | Sources and headline bootstrap statistics |
| `GET /api/export/castle_towns_v2.csv` | CSV download reconstructed from D1 |
| `GET /api/export/sources_v2.csv` | Sources download |
| `GET /api/export/stats_v2.json` | Headline statistics download |
| `POST /api/comment` | Contact / comment form (mailto fallback if mail is unavailable) |

`GET /api/towns` query parameters: `station=main\|central`, `x=population\|density\|area`, `cmp=pop\|density\|band`, `former=0`, `statuses=ruins,jinya`, `pref=`, `q=`, `sort=`, `dir=1\|-1`.

URL state on the page is unchanged: `?station=central`, `?x=density\|area`, `?color=matsue&cmp=pop\|density\|band`, `?former=0`, `?jinya=0`, `?town=<municipal_code>`.

## Deploy

Requires Wrangler credentials for the Cloudflare account that owns D1 `castle-towns-db` (`8b015421-c41e-451d-8abb-00bd162c689d`). This Worker is named `castle-towns`. Do not deploy or edit `matsue-loop` or `nguyentrungluong`.

```sh
npm install
python3 scripts/generate_seed.py
npx wrangler d1 execute castle-towns-db --remote --file=migrations/schema.sql
npx wrangler d1 execute castle-towns-db --remote --file=migrations/seed.sql
npx wrangler deploy
```

Or `npm run deploy`. Comment mail still needs Email Routing on `nguyentrungluong.com`; see `worker/README.md`.
