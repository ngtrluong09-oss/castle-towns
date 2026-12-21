import { EmailMessage } from "cloudflare:email";
import {
  MAX_BODY_BYTES,
  buildMime,
  checkRateLimit,
  commentBody,
  corsFor,
  validateComment,
} from "./comment.js";

const DEFAULT_ORIGIN = "https://ngtrluong09-oss.github.io";
const DEFAULT_FROM = "noreply@nguyentrungluong.com";
const DEFAULT_TO = "ngtrluong@gmail.com";

function json(status, body, cors) {
  const headers = { "Content-Type": "application/json; charset=utf-8" };
  if (cors) Object.assign(headers, cors);
  return new Response(JSON.stringify(body), { status, headers });
}

function log(fields) {
  console.log(JSON.stringify({ event: "comment", ...fields }));
}

async function readLimited(request) {
  const declared = Number(request.headers.get("Content-Length") || "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return { error: 413 };
  if (!request.body) return { text: "" };
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      try { await reader.cancel(); } catch { /* already closed */ }
      return { error: 413 };
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    buf.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { text: new TextDecoder().decode(buf) };
}

function cacheStore() {
  return caches.open("castle-towns-comments").then((cache) => ({
    async get(key) {
      const hit = await cache.match(new Request(`https://rate-limit.invalid/v1/${key}`));
      return hit ? hit.text() : null;
    },
    async put(key, value, ttlSec) {
      const body = String(value);
      await cache.put(
        new Request(`https://rate-limit.invalid/v1/${key}`),
        new Response(body, {
          headers: {
            "Cache-Control": `public, max-age=${Math.max(1, Math.round(ttlSec))}`,
            "Content-Type": "text/plain",
            "Content-Length": String(new TextEncoder().encode(body).byteLength),
          },
        }),
      );
    },
  }));
}

function kvStore(kv) {
  return {
    async get(key) { return kv.get(key); },
    async put(key, value, ttlSec) {
      await kv.put(key, String(value), { expirationTtl: Math.max(60, Math.round(ttlSec)) });
    },
  };
}

async function limited(env, request) {
  const max = Number(env.RATE_LIMIT ?? "5");
  const windowSec = Number(env.RATE_WINDOW_SEC ?? "600");
  if (!Number.isFinite(max) || max <= 0) return false;
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  try {
    const store = env.COMMENTS_KV ? kvStore(env.COMMENTS_KV) : await cacheStore();
    return await checkRateLimit(store, ip, {
      limit: max,
      windowSec: Number.isFinite(windowSec) && windowSec > 0 ? windowSec : 600,
    });
  } catch (err) {
    log({ outcome: "rate_limit_fail_open", message: err instanceof Error ? err.message : String(err) });
    return false;
  }
}

function pageFrom(request, origin) {
  const ref = request.headers.get("Referer") || "";
  try {
    const url = new URL(ref);
    if (url.origin === origin) return url.href.replace(/[\r\n]/g, "").slice(0, 500);
  } catch { /* no referrer */ }
  return origin + "/";
}

function allowedOrigin(request, env) {
  const self = new URL(request.url).origin;
  const configured = String(env.ALLOWED_ORIGIN || DEFAULT_ORIGIN).trim() || DEFAULT_ORIGIN;
  const origin = request.headers.get("Origin");
  if (!origin) return self;
  if (origin === self) return origin;
  if (origin === configured) return origin;
  try {
    const host = new URL(origin).hostname;
    if (host === "localhost" || host === "127.0.0.1") return origin;
  } catch { /* ignore */ }
  return null;
}

async function handle(request, env, cors, allowed) {
  if (!cors) {
    log({ outcome: "forbidden_origin" });
    return json(403, { ok: false, error: "Origin not allowed." }, null);
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") {
    return json(405, { ok: false, error: "Use POST." }, { ...cors, Allow: "POST, OPTIONS" });
  }
  const type = (request.headers.get("Content-Type") || "").toLowerCase();
  if (!type.startsWith("application/json")) {
    return json(415, { ok: false, error: "Content-Type must be application/json." }, cors);
  }

  const body = await readLimited(request);
  if (body.error) return json(413, { ok: false, error: "Comment is too large." }, cors);
  let input;
  try {
    input = JSON.parse(body.text);
  } catch {
    return json(400, { ok: false, error: "Invalid JSON." }, cors);
  }

  const parsed = validateComment(input);
  if (!parsed.ok) {
    log({ outcome: "invalid" });
    return json(parsed.status, { ok: false, error: parsed.error }, cors);
  }
  if (await limited(env, request)) {
    log({ outcome: "rate_limited" });
    return json(429, { ok: false, error: "Too many comments from this network. Try again later, or use email." }, cors);
  }
  if (parsed.drop) {
    log({ outcome: "dropped" });
    return json(200, { ok: true }, cors);
  }

  const from = cleanAddress(env.EMAIL_FROM, DEFAULT_FROM);
  const to = cleanAddress(env.EMAIL_TO, DEFAULT_TO);
  const fromName = String(env.EMAIL_FROM_NAME || "Castle town explorer").replace(/[\r\n]+/g, " ").trim() || "Castle town explorer";
  const { name, email, message } = parsed.comment;
  const text = commentBody({ name, email, message, page: pageFrom(request, allowed) });
  const raw = buildMime({
    from,
    fromName,
    to,
    replyTo: email || "",
    subject: "Castle town explorer comment",
    text,
  });
  try {
    if (!env.EMAIL || typeof env.EMAIL.send !== "function") {
      throw new Error("EMAIL binding is not configured");
    }
    const messageId = await env.EMAIL.send(new EmailMessage(from, to, raw));
    log({ outcome: "sent", bytes: message.length, id: messageId && messageId.messageId ? messageId.messageId : undefined });
    return json(200, { ok: true }, cors);
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? err.code : undefined;
    log({ outcome: "send_failed", code: code || null, message: err instanceof Error ? err.message : String(err) });
    return json(502, { ok: false, error: "Could not send the comment." }, cors);
  }
}

function cleanAddress(value, fallback) {
  const raw = String(value || "").trim();
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(raw) ? raw : fallback;
}

export async function handleComment(request, env) {
  const allowed = allowedOrigin(request, env);
  const cors = allowed ? corsFor(request.headers.get("Origin") || allowed, allowed) || {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  } : null;
  try {
    return await handle(request, env, cors, allowed || new URL(request.url).origin);
  } catch (err) {
    log({ outcome: "error", message: err instanceof Error ? err.message : String(err) });
    return json(500, { ok: false, error: "Could not send the comment." }, cors);
  }
}
