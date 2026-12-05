// Run: node --experimental-strip-types --test web/lib/whatsappPayload.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore -- explicit .ts extension is needed by Node's type stripping
import { parsePayload } from "./whatsappPayload.ts";

const want = { From: "whatsapp:+447700900123", Body: "what if 90 days", NumMedia: 1, MediaUrl0: "https://api.twilio.com/m/1", MediaContentType0: "audio/ogg" };

test("form-urlencoded (Twilio) payload", () => {
  const raw = new URLSearchParams({ ...want, NumMedia: "1" }).toString();
  const p = parsePayload("application/x-www-form-urlencoded; charset=UTF-8", raw);
  assert.ok(p.ok);
  assert.equal(p.kind, "form");
  assert.deepEqual(p.fields, want);
  assert.equal(p.params.From, want.From);
});

test("JSON payload with lowercase/snake_case variants", () => {
  const raw = JSON.stringify({ from: want.From, body: want.Body, numMedia: 1, media_url_0: want.MediaUrl0, mediaContentType0: "audio/ogg" });
  const p = parsePayload("application/json", raw);
  assert.ok(p.ok);
  assert.equal(p.kind, "json");
  assert.deepEqual(p.fields, want);
});

test("bad JSON and unknown content type are labelled errors", () => {
  const bad = parsePayload("application/json", "{nope");
  assert.ok(!bad.ok);
  assert.equal(bad.status, 400);
  const unknown = parsePayload("text/plain", "hi");
  assert.ok(!unknown.ok);
  assert.equal(unknown.status, 415);
  assert.match(unknown.error, /unsupported content-type: text\/plain/);
});
