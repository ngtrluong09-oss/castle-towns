import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import test from "node:test";
import {
  HONEYPOT_FIELD,
  buildMime,
  checkRateLimit,
  commentBody,
  corsFor,
  validateComment,
} from "../../src/comment.js";

const ORIGIN = "https://ngtrluong09-oss.github.io";

test("CORS allows only the GitHub Pages origin", () => {
  const ok = corsFor(ORIGIN, ORIGIN);
  assert.equal(ok["Access-Control-Allow-Origin"], ORIGIN);
  assert.equal(ok["Access-Control-Allow-Methods"], "POST, OPTIONS");
  assert.equal(corsFor("https://evil.example", ORIGIN), null);
  assert.equal(corsFor("", ORIGIN), null);
  assert.equal(corsFor(null, ORIGIN), null);
  assert.equal(corsFor(ORIGIN + "/", ORIGIN), null);
});

test("accepts a comment and ignores unknown fields", () => {
  const result = validateComment({
    name: "  Luong ",
    email: "person@example.com",
    message: " 松江の距離について ",
    extra: "nope",
    [HONEYPOT_FIELD]: "   ",
  });
  assert.equal(result.ok, true);
  assert.equal(result.drop, false);
  assert.deepEqual(result.comment, {
    name: "Luong",
    email: "person@example.com",
    message: "松江の距離について",
  });
});

test("requires a message and checks length, email, and types", () => {
  assert.equal(validateComment({ message: "   " }).ok, false);
  assert.equal(validateComment({ message: "x".repeat(2000) }).ok, true);
  assert.equal(validateComment({ message: "x".repeat(2001) }).status, 400);
  assert.equal(validateComment({ name: "n".repeat(121), message: "hi" }).status, 400);
  assert.equal(validateComment({ email: "not-an-email", message: "hi" }).status, 400);
  assert.equal(validateComment({ email: "", message: "hi" }).ok, true);
  assert.equal(validateComment([]).status, 400);
  assert.equal(validateComment({ message: 12 }).status, 400);
});

test("honeypot drops the comment without echoing it", () => {
  const result = validateComment({ name: "bot", message: "buy followers", company: "acme" });
  assert.deepEqual(result, { ok: true, drop: true });
  assert.equal(validateComment({ message: "hi", company: ["x"] }).drop, true);
});

test("header-like name text stays out of the MIME headers", () => {
  const result = validateComment({
    name: "Ann\r\nBcc: evil@example.com",
    email: "ann@example.com",
    message: "Hello\r\nBcc: evil@example.com\n松江",
  });
  assert.equal(result.comment.name, "Ann Bcc: evil@example.com");
  const raw = buildMime({
    from: "noreply@nguyentrungluong.com",
    fromName: "Castle town explorer",
    to: "ngtrluong@gmail.com",
    replyTo: result.comment.email,
    subject: "Castle town explorer comment",
    text: commentBody({ ...result.comment, page: ORIGIN + "/castle-towns/" }),
    now: new Date("2026-12-02T08:16:00Z"),
    messageId: "<test@nguyentrungluong.com>",
  });
  const [headers, body] = raw.split("\r\n\r\n");
  assert.ok(!/^Bcc:/m.test(headers));
  assert.equal(headers.includes("\n"), true); // CRLF only; split keeps no bare LF inside lines
  for (const line of headers.split("\r\n")) assert.equal(line.includes("\n"), false);
  assert.match(headers, /^From: Castle town explorer <noreply@nguyentrungluong.com>/);
  assert.match(headers, /^To: ngtrluong@gmail.com/m);
  assert.match(headers, /^Reply-To: ann@example.com/m);
  assert.match(headers, /^Date: Wed, 02 Dec 2026 08:16:00 \+0000/m);
  const text = Buffer.from(body.replace(/\r\n/g, ""), "base64").toString("utf8");
  assert.match(text, /松江/);
  assert.match(text, /Bcc: evil@example.com/);
  assert.match(text, /Name: Ann Bcc: evil@example.com/);
});

test("non-ascii display names are encoded words", () => {
  const raw = buildMime({
    from: "noreply@nguyentrungluong.com",
    fromName: "城下町",
    to: "ngtrluong@gmail.com",
    subject: "注記",
    text: "ok",
    messageId: "<id@nguyentrungluong.com>",
    now: new Date("2026-12-02T00:00:00Z"),
  });
  assert.match(raw, /From: =\?UTF-8\?B\?/);
  assert.match(raw, /Subject: =\?UTF-8\?B\?/);
  assert.doesNotMatch(raw, /Reply-To:/);
});

test("rate limit allows the configured count, then blocks", async () => {
  const map = new Map();
  const store = {
    async get(key) { return map.has(key) ? map.get(key) : null; },
    async put(key, value) { map.set(key, value); },
  };
  for (let i = 0; i < 5; i++) assert.equal(await checkRateLimit(store, "203.0.113.5", { limit: 5, windowSec: 600 }), false);
  assert.equal(await checkRateLimit(store, "203.0.113.5", { limit: 5, windowSec: 600 }), true);
  assert.equal(await checkRateLimit(store, "203.0.113.9", { limit: 5, windowSec: 600 }), false);
});
