// The Legistar check at build time, and the notice it writes (nyc-council-mcp #112). Offline: a fake
// fetch and a frozen clock. The outage rule is PR #113's; the edge page is #113's fixture, copied.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkLegistar, isDown, isEdgeAccessDenied, notChecked, LEGISTAR_CHECK_URL } from "../lib/legistar-check.mjs";
import { staleNotice, sourceFacts, nyShortMinute } from "../lib/render.mjs";
import { buildFixtureSite, htmlFiles, NOW, STATE } from "./fixture.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EDGE = fs.readFileSync(path.join(HERE, "fixtures/edge-403-access-denied.html"), "utf8");
const clock = () => NOW; // 2026-12-10T11:00Z = 6:00 a.m. in New York
const reply = (status, body = "") => async () => new Response(body, { status });
const calls = [];
const spy = (fn) => async (url, init) => { calls.push({ url, init }); return fn(url, init); };

test("#113's rule: the edge's HTML Access Denied 403 is down; a 403 from Legistar itself is not", () => {
  assert.ok(isEdgeAccessDenied(EDGE));
  assert.ok(isDown({ status: 403, body: EDGE }));
  assert.ok(!isDown({ status: 403, body: '{"Message":"Token is required"}' }));
  assert.ok(!isEdgeAccessDenied("<p>Access Denied</p>"));
});

test("#113's rule: no answer, a timeout and a 5xx are down; 2xx and other 4xx are answers", () => {
  assert.ok(isDown({ status: null }));
  assert.ok(isDown({ status: 200, timedOut: true }));
  for (const s of [500, 502, 503, 504]) assert.ok(isDown({ status: s }), s);
  for (const s of [200, 400, 401, 404, 429]) assert.ok(!isDown({ status: s }), s);
});

test("the edge 403 page → down, at the frozen clock's time, with one GET and no token", async () => {
  calls.length = 0;
  const r = await checkLegistar({ fetch: spy(reply(403, EDGE)), clock });
  assert.equal(r.status, "down");
  assert.equal(r.http_status, 403);
  assert.equal(r.checked_at, "2026-12-10T11:00:00.000Z");
  assert.match(r.reason, /Access Denied/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, LEGISTAR_CHECK_URL);
  assert.doesNotMatch(calls[0].url, /token/i);
  assert.ok(calls[0].init.signal, "has a timeout");
});

test("a 503 → down (no retry); a network error → down; a timeout → down", async () => {
  calls.length = 0;
  assert.equal((await checkLegistar({ fetch: spy(reply(503)), clock })).status, "down");
  assert.equal(calls.length, 1, "one GET, no retry");
  const net = await checkLegistar({ fetch: async () => { throw new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } }); }, clock });
  assert.deepEqual([net.status, net.http_status], ["down", null]);
  assert.match(net.reason, /ENOTFOUND/);
  const slow = await checkLegistar({ fetch: async () => { throw new DOMException("timed out", "TimeoutError"); }, clock });
  assert.equal(slow.status, "down");
  assert.match(slow.reason, /did not answer within 10 seconds/);
});

test("any other answer from Legistar → up: 200, 404, or a 403 that is not the edge page", async () => {
  assert.equal((await checkLegistar({ fetch: reply(200, "[]"), clock })).status, "up");
  assert.equal((await checkLegistar({ fetch: reply(404, "{}"), clock })).status, "up");
  assert.equal((await checkLegistar({ fetch: reply(403, '{"Message":"no"}'), clock })).status, "up");
});

test("when the check cannot decide, it says not checked, never a guess", async () => {
  assert.equal((await checkLegistar({ fetch: null, clock })).status, "not checked");
  assert.equal((await checkLegistar({ fetch: async () => ({}), clock })).status, "not checked");
  const unreadable = { status: 403, text: async () => { throw new Error("broken"); } };
  assert.equal((await checkLegistar({ fetch: async () => unreadable, clock })).status, "not checked");
});

test("the notice when down, word for word, shown without JavaScript", () => {
  const facts = { ...sourceFacts(STATE), legistar: { status: "down", checked_at: NOW.toISOString() } };
  assert.equal(nyShortMinute(NOW), "Dec 10, 2026, 6:00 a.m.");
  const h = staleNotice(facts);
  const text = h.replace(/<[^>]+>/g, "");
  assert.equal(text, "When this copy was made (Dec 10, 2026, 6:00 a.m.), the Council's Legistar API could not be reached. " +
    "The archive this copy is built from was last updated on December 4, 2026. Legistar may have newer records.");
  assert.match(h, /^<div class="stale" data-legistar="down">/, "not hidden");
});

test("the notice when up says so, and stays hidden until site.js finds the archive old", () => {
  const h = staleNotice({ ...sourceFacts(STATE), legistar: { status: "up", checked_at: NOW.toISOString() } });
  assert.match(h, /When this copy was made \(<time datetime="2026-12-10T11:00:00\.000Z">Dec 10, 2026, 6:00 a\.m\.<\/time>\), the Council's Legistar API could be reached\./);
  assert.match(h, /data-legistar="up" hidden>/);
});

test("the notice when not checked says not checked", () => {
  const h = staleNotice({ ...sourceFacts(STATE), legistar: notChecked() });
  assert.match(h, /Whether the Council's Legistar API could be reached when this copy was made was not checked\./);
  assert.match(h, /data-legistar="not checked" hidden>/);
  assert.doesNotMatch(h, /could not be reached\.|could be reached\. The/);
});

const site = buildFixtureSite();
const plain = buildFixtureSite({ legistar: notChecked() });
after(() => { fs.rmSync(site.tmp, { recursive: true, force: true }); fs.rmSync(plain.tmp, { recursive: true, force: true }); });

test("build-stats.json records the check: status, time and why", () => {
  const s = JSON.parse(fs.readFileSync(path.join(site.out, "build-stats.json"), "utf8"));
  assert.equal(s.legistar.status, "down");
  assert.equal(s.legistar.checked_at, "2026-12-10T11:00:00.000Z");
  assert.equal(s.legistar.http_status, 403);
  const p = JSON.parse(fs.readFileSync(path.join(plain.out, "build-stats.json"), "utf8"));
  assert.equal(p.legistar.status, "not checked");
  assert.equal(p.legistar.checked_at, null);
});

test("every page carries the notice, once, above main", () => {
  for (const p of htmlFiles(site.out)) {
    const h = fs.readFileSync(path.join(site.out, p), "utf8");
    assert.equal(h.match(/class="stale"/g).length, 1, p);
    assert.match(h, /the Council's Legistar API could not be reached/, p);
    assert.ok(h.indexOf('class="stale"') < h.indexOf("<main"), p);
  }
});
