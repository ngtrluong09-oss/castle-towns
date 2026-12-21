# Contact / comment form

The castle town explorer now deploys as one Cloudflare Worker named `castle-towns` (repo root `wrangler.toml`). The comment form posts to same-origin `POST /api/comment`. Validation, honeypot, rate limiting, and Email Routing send still live in `src/comment.js` and `src/comments.js`.

Until mail can be sent, or if the Worker returns an error, the page falls back to a prefilled `mailto:ngtrluong@gmail.com` link.

## What it does

- Accepts `POST` JSON (`name`, `email`, `message`, honeypot `company`) and `OPTIONS` preflight.
- Same-origin requests from the Worker site are allowed. Cross-origin requests are allowed only from `ALLOWED_ORIGIN` (`https://ngtrluong09-oss.github.io`) or localhost.
- Requires a message of 1–2000 characters. Name (120) and email are optional. A non-empty honeypot is discarded and answered with `{ "ok": true }` so a bot cannot tell.
- Rate limit: 5 accepted comments per 10 minutes per IP, best effort, using the Cache API. Set `RATE_LIMIT = "0"` to turn this off. If a `COMMENTS_KV` binding exists, the Worker uses that instead.
- Builds a UTF-8 `text/plain` MIME message and sends it with the Email Routing `send_email` binding.

`EMAIL_TO` and `destination_address` must be the same address. `EMAIL_FROM` and `allowed_sender_addresses` must be the same address.

## Deploy

Do this in the Cloudflare account that owns `nguyentrungluong.com`. Do not paste an API token into the repo or into `wrangler.toml`.

1. Enable Email Routing on `nguyentrungluong.com`.
2. Verify `ngtrluong@gmail.com` as a destination.
3. From the repo root, seed D1 and deploy the `castle-towns` Worker (see the root README). Do not deploy `matsue-loop` or `nguyentrungluong`.

## Local checks

```sh
npm test
npm run db:local
npx wrangler dev --local
```

Mail is delivered only when the `EMAIL` binding can reach Email Routing (a deployed Worker, or `wrangler dev --remote`). A failed send uses the mailto fallback.
