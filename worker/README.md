# castle-towns-comments

Cloudflare Worker that receives a comment from the castle town explorer and emails it to `ngtrluong@gmail.com`. This directory is source only. Nothing here is deployed by the static site, and the repository has no API tokens or other secrets.

The site posts JSON to the Worker URL stored in `COMMENT_ENDPOINT` at the top of `app.js`. Until that constant is set, or if the Worker errors, the page falls back to a prefilled `mailto:ngtrluong@gmail.com` link.

## What it does

- Accepts `POST` JSON (`name`, `email`, `message`, honeypot `company`) and `OPTIONS` preflight.
- CORS allows only `https://ngtrluong09-oss.github.io` (`ALLOWED_ORIGIN`). The path `/castle-towns/` is not part of the origin.
- Requires a message of 1–2000 characters. Name (120) and email are optional. A non-empty honeypot is discarded and answered with `{ "ok": true }` so a bot cannot tell.
- Rate limit: 5 accepted comments per 10 minutes per IP, best effort, using the [Cache API](https://developers.cloudflare.com/workers/runtime-apis/cache/) (`caches.open`). Counts stay in the datacenter that handled the request and can exceed the cap under concurrency. Set `RATE_LIMIT = "0"` to turn this off. If a `COMMENTS_KV` binding exists, the Worker uses that instead.
- Builds a UTF-8 `text/plain` MIME message by hand (base64 body, encoded-word headers) and sends it with the Email Routing [`send_email`](https://developers.cloudflare.com/workers/wrangler/configuration/#email-bindings) binding (`EmailMessage` from `cloudflare:email`). The binding can send only to `destination_address` and only from `allowed_sender_addresses`.

`EMAIL_TO` and `destination_address` must be the same address. `EMAIL_FROM` and `allowed_sender_addresses` must be the same address. Change the sender by editing both in `wrangler.toml`.

## Deploy

Do this in the Cloudflare account that owns `nguyentrungluong.com`. Wrangler will ask that account to log in; do not paste an API token into the repo or into `wrangler.toml`. A shell `CLOUDFLARE_API_TOKEN` is fine if you already have one outside the repo.

1. Enable Email Routing on `nguyentrungluong.com`. In the Cloudflare dashboard open the zone, then **Email** → **Email Routing** → **Enable**. The sender `noreply@nguyentrungluong.com` is an address on that zone. It does not need its own mailbox. The domain has to be allowed to send (Email Routing on, and the sender domain onboarded for Email Sending if the dashboard asks).
2. Verify `ngtrluong@gmail.com` as a destination. Under Email Routing → **Destination addresses**, add `ngtrluong@gmail.com` and open the confirmation email. The `send_email` binding will refuse an unverified destination.
3. From this directory, deploy:

   ```sh
   npx wrangler@4 deploy
   ```

4. Copy the `https://castle-towns-comments.<account>.workers.dev` URL Wrangler prints into `COMMENT_ENDPOINT` in `app.js` (include `https://`, no trailing path required). Commit that constant to the Pages site. Leave `LINKEDIN_URL` empty until you have a profile URL; an empty string hides the link.

`wrangler deploy` publishes the Worker named `castle-towns-comments`. It does not change GitHub Pages. Re-run the same command after later edits.

### Optional KV rate limit

The Cache API limiter needs no extra resources. For one counter across datacenters:

```sh
npx wrangler@4 kv namespace create COMMENTS_KV
```

Put the printed id in `wrangler.toml` (an id is not a secret; still do not commit tokens):

```toml
[[kv_namespaces]]
binding = "COMMENTS_KV"
id = "<id from the command above>"
```

Then `npx wrangler@4 deploy` again. The Worker uses KV when the binding is present and the Cache API otherwise.

## Local checks

```sh
npm test
npx wrangler@4 dev
```

`wrangler dev` simulates the Worker. Mail is delivered only when the `EMAIL` binding can reach Email Routing (a deployed Worker, or `wrangler dev --remote`). The page treats a failed send as a mailto fallback, which you can try by leaving `COMMENT_ENDPOINT` empty.
