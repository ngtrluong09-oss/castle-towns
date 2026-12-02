/** Comment validation, MIME, CORS, and a small rate-limit counter.
 *  No secrets live here. The honeypot field name must match index.html (`company`). */

export const HONEYPOT_FIELD = "company";
export const MAX_NAME = 120;
export const MAX_EMAIL = 254;
export const MAX_MESSAGE = 2000;
export const MAX_BODY_BYTES = 16 * 1024;

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export function corsFor(requestOrigin, allowedOrigin) {
  if (!requestOrigin || requestOrigin !== allowedOrigin) return null;
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Single-line text. Newlines become spaces so they cannot break MIME headers. */
export function cleanLine(value) {
  return String(value)
    .replace(/[\r\n\u0000]+/g, " ")
    .replace(/[\u0001-\u001F\u007F]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export function cleanMessage(value) {
  return String(value)
    .replace(/\r\n/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

/**
 * @returns {{ ok: true, drop: true } | { ok: true, drop: false, comment: { name: string, email: string, message: string } } | { ok: false, status: number, error: string }}
 */
export function validateComment(input) {
  if (!isPlainObject(input)) return { ok: false, status: 400, error: "Expected a JSON object." };
  const trap = input[HONEYPOT_FIELD];
  if (trap != null && trap !== "" && !(typeof trap === "string" && trap.trim() === "")) {
    return { ok: true, drop: true };
  }
  if (input.name != null && typeof input.name !== "string") return { ok: false, status: 400, error: "Name must be text." };
  if (input.email != null && typeof input.email !== "string") return { ok: false, status: 400, error: "Email must be text." };
  if (typeof input.message !== "string") return { ok: false, status: 400, error: "Message is required." };

  const name = cleanLine(input.name || "");
  const email = cleanLine(input.email || "");
  const message = cleanMessage(input.message);
  if (name.length > MAX_NAME) return { ok: false, status: 400, error: "Name is too long." };
  if (email.length > MAX_EMAIL) return { ok: false, status: 400, error: "Email is too long." };
  if (email && !EMAIL_RE.test(email)) return { ok: false, status: 400, error: "Email is not valid. Leave it blank if you do not want a reply." };
  if (!message) return { ok: false, status: 400, error: "Message is required." };
  if (message.length > MAX_MESSAGE) return { ok: false, status: 400, error: "Message is too long (2,000 characters maximum)." };
  return { ok: true, drop: false, comment: { name, email, message } };
}

export function commentBody({ name, email, message, page }) {
  return [
    "Comment from the castle town explorer",
    "Page: " + page,
    "Name: " + (name || "(not given)"),
    "Email: " + (email || "(not given)"),
    "",
    message,
  ].join("\n");
}

function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function wrapBase64(b64) {
  const lines = [];
  for (let i = 0; i < b64.length; i += 76) lines.push(b64.slice(i, i + 76));
  return lines.join("\r\n");
}

/** RFC 2047 encoded-word, folded so each word stays within 75 characters. */
export function encodeHeader(value) {
  const clean = cleanLine(value);
  if (/^[A-Za-z0-9 .'\-]+$/.test(clean)) return clean;
  const b64 = bytesToBase64(new TextEncoder().encode(clean));
  const size = 60; // =?UTF-8?B? + 60 + ?=  is 72 characters
  const parts = [];
  for (let i = 0; i < b64.length; i += size) parts.push(`=?UTF-8?B?${b64.slice(i, i + size)}?=`);
  return parts.join("\r\n ");
}

export function formatDate(date) {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const d = date instanceof Date ? date : new Date(date);
  const pad = (n) => String(n).padStart(2, "0");
  return `${days[d.getUTCDay()]}, ${pad(d.getUTCDate())} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} +0000`;
}

/** Raw RFC 5322 message. The body is base64 so Japanese text cannot break headers. */
export function buildMime({ from, fromName, to, replyTo, subject, text, now = new Date(), messageId }) {
  const id = messageId || `<${crypto.randomUUID()}@nguyentrungluong.com>`;
  const fromHeader = fromName ? `${encodeHeader(fromName)} <${from}>` : from;
  const headers = [
    `From: ${fromHeader}`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${formatDate(now)}`,
    `Message-ID: ${id}`,
    "MIME-Version: 1.0",
  ];
  if (replyTo) headers.push(`Reply-To: ${replyTo}`);
  headers.push("Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64");
  const b64 = wrapBase64(bytesToBase64(new TextEncoder().encode(text)));
  return headers.join("\r\n") + "\r\n\r\n" + b64 + "\r\n";
}

export async function clientKey(ip) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(ip)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 24);
}

/**
 * Best-effort counter. `store.put` owns the TTL, so the window slides on each accepted comment.
 * Returns true when the caller should reject the request.
 */
export async function checkRateLimit(store, ip, { limit, windowSec }) {
  const key = "c:" + (await clientKey(ip));
  const raw = await store.get(key);
  const n = raw == null || raw === "" ? 0 : Number(raw);
  if (!Number.isFinite(n) || n < 0) {
    await store.put(key, "1", windowSec);
    return false;
  }
  if (n >= limit) return true;
  await store.put(key, String(n + 1), windowSec);
  return false;
}
