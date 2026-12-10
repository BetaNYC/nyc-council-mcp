// When Legistar can't be reached, the live tools answer from the local index and say so (#111).
//
// On 2026-12-10 at 09:57 ET the Legistar API answered 403 "Access Denied" (an Akamai edge page,
// HTML, served before any token is read) and its website failed TLS. The live tools failed while
// the local index still had a copy from 04:30 that morning. Now a live tool with a local equivalent
// tries Legistar once, with a short timeout, and on an outage answers from the index: it says
// Legistar could not be reached, when it was tried (New York time), and the date of the copy, then
// the local source line. A "not found" or a bad token is a true answer and never falls back.
//
// Offline: every Legistar request is a fetch mock, and the clock is frozen at 2026-12-10 09:57 ET.
// test/fixtures/legistar-down/edge-403-access-denied.html is the real edge page (one GET with no
// token, 2026-12-10). index-rows.json is real rows from the office index of 2026-12-10, copied by
// scripts/legistar-down-fixture.mjs.

import { test, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Database from "better-sqlite3";

import {
  clearLegistarDown,
  isEdgeAccessDenied,
  isLegistarDown,
  LegistarError,
  LEGISTAR_DOWN_MEMORY_MS,
  LEGISTAR_DOWN_TIMEOUT_MS,
} from "../dist/legistar.js";
import { liveToolAnswer } from "../dist/server.js";
import { CREATE_TABLES } from "../dist/db/schema.js";
import { LOCAL_ANSWER_FOR } from "../dist/tools/legistar-down.js";

const FIXTURES = new URL("./fixtures/legistar-down/", import.meta.url);
const EDGE_403 = readFileSync(new URL("edge-403-access-denied.html", FIXTURES), "utf8");
const ROWS = JSON.parse(readFileSync(new URL("index-rows.json", FIXTURES), "utf8"));
const TOKEN = "tok-SECRET-123";
// 2026-12-10 09:57 New York time (EST, UTC-5), when the outage was seen.
const NOW = new Date("2026-12-10T14:57:00Z");
const TRIED = "2026-12-10 09:57 EST (New York time)";
const COPY = "built 2026-12-10 04:30 EST (New York time)";

function fixtureDb() {
  const db = new Database(":memory:");
  db.exec(CREATE_TABLES);
  for (const [table, rows] of Object.entries(ROWS)) {
    for (const row of rows) {
      const cols = Object.keys(row);
      db.prepare(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).run(
        ...cols.map((c) => row[c])
      );
    }
  }
  return db;
}

const realFetch = globalThis.fetch;
let calls;
/** Every Legistar request answers with `respond()`; `calls` counts them and keeps their timeouts. */
function legistar(respond) {
  calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), signal: init?.signal });
    return respond();
  };
}
const networkError = () => { throw new TypeError("fetch failed"); };
const timeout = () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); };
const status = (code, body = "", type = "text/html") => () => new Response(body, { status: code, headers: { "content-type": type } });

beforeEach(() => {
  mock.timers.enable({ apis: ["Date"], now: NOW });
  clearLegistarDown();
});
afterEach(() => {
  mock.timers.reset();
  globalThis.fetch = realFetch;
  clearLegistarDown();
});

const texts = (res) => res.content.map((c) => c.text);

/** A fallback answer: JSON first, the notice next to last, the local source line last. */
function assertFromIndex(res, localTool, reason) {
  assert.notEqual(res.isError, true, texts(res).join("\n"));
  const t = texts(res);
  JSON.parse(t[0]);
  const notice = t[t.length - 2];
  assert.ok(notice.startsWith(`Legistar could not be reached when this server tried it at ${TRIED} (`), notice);
  assert.ok(notice.includes(reason), notice);
  assert.ok(notice.includes(`BetaNYC's local copy of the Council's records (${COPY})`), notice);
  assert.ok(notice.includes(`the local tool ${localTool}`), notice);
  const source = t[t.length - 1];
  assert.match(source, /^BetaNYC modified this data: .*As of 2026-12-10T09:30:17\.123Z .*Official record: NYC Council Legistar/);
  assert.match(source, /jehiah\/nyc_legislation@f9248f2f/);
  assert.doesNotMatch(source, /Fetched from the source/);
  for (const x of t) assert.ok(!x.includes(TOKEN), "no token in the answer");
}

// ---------------------------------------------------------------------------
// Which failures mean "Legistar is down"
// ---------------------------------------------------------------------------

test("the real edge page is recognized; a 403 that is not it is not", () => {
  assert.equal(isEdgeAccessDenied(EDGE_403), true);
  assert.equal(isEdgeAccessDenied("{}"), false);
  assert.equal(isEdgeAccessDenied(""), false);
  assert.equal(isEdgeAccessDenied("<html><title>Something else</title></html>"), false);
  assert.equal(isLegistarDown(new LegistarError("x", 403, EDGE_403)), true);
  assert.equal(isLegistarDown(new LegistarError("x", 403, "{}")), false);
  assert.equal(isLegistarDown(new LegistarError("x", 401, "")), false);
  assert.equal(isLegistarDown(new LegistarError("x", 404, "")), false);
  assert.equal(isLegistarDown(new LegistarError("x", 429, "")), false);
  assert.equal(isLegistarDown(new LegistarError("x", 200, null)), false, "an unreadable reply is an answer");
  assert.equal(isLegistarDown(new LegistarError("x", 503, "")), true);
  assert.equal(isLegistarDown(new LegistarError("x", null, null)), true);
  assert.equal(isLegistarDown(new LegistarError("x", null, null, true)), true);
  assert.equal(isLegistarDown(new Error("x")), false);
});

const KINDS = [
  ["a network error", networkError, "Could not reach the Legistar API (fetch failed)"],
  ["a timeout", timeout, `The Legistar API did not answer within ${LEGISTAR_DOWN_TIMEOUT_MS / 1000} seconds`],
  ["a 5xx", status(503, "Service Unavailable"), "The Legistar API answered HTTP 503"],
  ["the edge's 403 Access Denied page", status(403, EDGE_403), `the Legistar API's edge network answered HTTP 403 "Access Denied", before reading any token`],
];

for (const [kind, respond, reason] of KINDS) {
  test(`${kind}: get_bill answers from get_matter, with one try`, async () => {
    legistar(respond);
    const res = await liveToolAnswer("get_bill", { file_number: "Res 0540-2026" }, TOKEN, fixtureDb());
    assertFromIndex(res, "get_matter", reason);
    const m = JSON.parse(res.content[0].text);
    assert.equal(m.file_number, "Res 0540-2026");
    assert.equal(m.matter_id, 79146);
    assert.equal(calls.length, 1, "one try: no retry");
  });
}

// ---------------------------------------------------------------------------
// Each tool's local answer
// ---------------------------------------------------------------------------

test("every live tool with a local answer is listed, and get_bill_attachments is not", () => {
  assert.deepEqual(Object.keys(LOCAL_ANSWER_FOR).sort(), [
    "get_bill", "get_committee", "get_council_member", "get_upcoming_hearings", "get_votes",
    "list_recent_legislation", "search_legislation_live",
  ]);
});

test("search_legislation_live answers from search_legislation", async () => {
  legistar(status(403, EDGE_403));
  const res = await liveToolAnswer("search_legislation_live", { query: "contract budget", order: "date_asc" }, TOKEN, fixtureDb());
  assertFromIndex(res, "search_legislation", "Access Denied");
  const rows = JSON.parse(res.content[0].text);
  assert.ok(rows.some((r) => r.file_number === "Res 0540-2026"));
  assert.ok(texts(res).some((x) => x.includes("order='date_asc' was not applied")));
});

test("list_recent_legislation answers from recent_bills, newest first", async () => {
  legistar(status(403, EDGE_403));
  const res = await liveToolAnswer("list_recent_legislation", { limit: 3 }, TOKEN, fixtureDb());
  assertFromIndex(res, "recent_bills", "Access Denied");
  const rows = JSON.parse(res.content[0].text);
  assert.equal(rows.length, 3);
  for (const r of rows) assert.equal(r.intro_date, "2026-12-03");
});

test("get_upcoming_hearings answers from upcoming_events, and says where the agendas are", async () => {
  legistar(status(403, EDGE_403));
  const res = await liveToolAnswer("get_upcoming_hearings", { days_ahead: 7 }, TOKEN, fixtureDb());
  assertFromIndex(res, "upcoming_events", "Access Denied");
  const rows = JSON.parse(res.content[0].text);
  assert.ok(rows.length > 0);
  for (const r of rows) assert.equal(r.date, "2026-12-10");
  assert.ok(texts(res).some((x) => x.includes("get_event_bills")));
  assert.equal(calls.length, 1, "no agenda requests after the list failed");
});

test("get_council_member answers from the index's people, district and terms, with the curated block", async () => {
  legistar(status(403, EDGE_403));
  const res = await liveToolAnswer("get_council_member", { name: "Julie Won" }, TOKEN, fixtureDb());
  assertFromIndex(res, "get_member_roles", "Access Denied");
  const [p] = JSON.parse(res.content[0].text);
  assert.equal(p.person_id, 7816);
  assert.equal(p.full_name, "Julie Won");
  assert.equal(p.district, 26);
  assert.ok(p.terms.length > 0);
  assert.ok("curated" in p);
  // The source line also names the City's terms file.
  assert.match(texts(res).at(-1), /City Council Members \(1999 to Present\)/);
});

test("get_committee answers from committee_roster", async () => {
  legistar(status(403, EDGE_403));
  const res = await liveToolAnswer("get_committee", { name: "Technology" }, TOKEN, fixtureDb());
  assertFromIndex(res, "committee_roster", "Access Denied");
  const [c] = JSON.parse(res.content[0].text);
  assert.equal(c.body_name, "Committee on Technology");
  assert.equal(c.members.length, 5);
});

test("get_votes answers from vote_breakdown for the agenda item's matter", async () => {
  legistar(status(403, EDGE_403));
  const res = await liveToolAnswer("get_votes", { event_item_id: 440128 }, TOKEN, fixtureDb());
  assertFromIndex(res, "vote_breakdown", "Access Denied");
  const out = JSON.parse(res.content[0].text);
  assert.equal(out.file_number, "Res 0540-2026");
  assert.equal(out.roll_calls.length, 1);
  assert.equal(out.roll_calls[0].event_item_id, 440128);
  assert.equal(out.roll_calls[0].body_name, "City Council");
});

test("get_votes for an agenda item the index cannot map says so", async () => {
  legistar(status(403, EDGE_403));
  const res = await liveToolAnswer("get_votes", { event_item_id: 1 }, TOKEN, fixtureDb());
  assertFromIndex(res, "vote_breakdown", "Access Denied");
  assert.deepEqual(JSON.parse(res.content[0].text).roll_calls, []);
  assert.ok(texts(res).some((x) => x.includes("no matter for agenda item 1")));
});

test("a file number the copy does not have stays an error, with the notice", async () => {
  legistar(status(403, EDGE_403));
  const res = await liveToolAnswer("get_bill", { file_number: "Int 9999-2026" }, TOKEN, fixtureDb());
  assert.equal(res.isError, true);
  assert.match(texts(res).join("\n"), /No matter with file number "Int 9999-2026" in the local index/);
  assert.match(texts(res).join("\n"), /Legistar could not be reached/);
});

// ---------------------------------------------------------------------------
// No local answer
// ---------------------------------------------------------------------------

test("get_bill_attachments says Legistar is down and points to the local tools", async () => {
  legistar(status(403, EDGE_403));
  const res = await liveToolAnswer("get_bill_attachments", { matter_id: 79146 }, TOKEN, fixtureDb());
  assert.equal(res.isError, true);
  const t = texts(res).join("\n");
  assert.ok(t.startsWith(`Error: Legistar is down: it could not be reached when this server tried it at ${TRIED} (`), t);
  assert.match(t, /Access Denied/);
  assert.match(t, /get_matter/);
  assert.doesNotMatch(t, /<HTML>/i, "the edge page itself is not repeated");
});

test("without a local index, a live tool says Legistar is down", async () => {
  legistar(networkError);
  const res = await liveToolAnswer("get_bill", { file_number: "Res 0540-2026" }, TOKEN, null);
  assert.equal(res.isError, true);
  assert.match(texts(res)[0], /^Error: Legistar is down: .*Could not reach the Legistar API/);
});

// ---------------------------------------------------------------------------
// Never fall back for a true answer
// ---------------------------------------------------------------------------

test("a real 'not found' does not fall back", async () => {
  legistar(() => new Response("[]", { status: 200, headers: { "content-type": "application/json" } }));
  const res = await liveToolAnswer("get_bill", { file_number: "Res 0540-2026" }, TOKEN, fixtureDb());
  assert.notEqual(res.isError, true);
  assert.equal(res.content[0].text, "No bill found with file number Res 0540-2026.");
  assert.ok(!texts(res).join("\n").includes("could not be reached"));
  assert.match(texts(res).at(-1), /Fetched from the source for this answer at 2026-12-10 09:57 EST/);
});

test("an HTTP 404 does not fall back", async () => {
  legistar(status(404, ""));
  const res = await liveToolAnswer("get_votes", { event_item_id: 440128 }, TOKEN, fixtureDb());
  assert.equal(res.isError, true);
  assert.match(texts(res)[0], /HTTP 404.*Check the id or file number/);
  assert.doesNotMatch(texts(res)[0], /could not be reached|Legistar is down/);
});

for (const [kind, respond] of [
  ["401", status(401, "", "application/json")],
  ["403 that is not the edge page", status(403, "{}", "application/json")],
]) {
  test(`a bad token (${kind}) does not fall back`, async () => {
    legistar(respond);
    const res = await liveToolAnswer("get_bill", { file_number: "Res 0540-2026" }, TOKEN, fixtureDb());
    assert.equal(res.isError, true);
    assert.match(texts(res)[0], /Check that LEGISTAR_TOKEN is a valid Legistar API token/);
    assert.doesNotMatch(texts(res)[0], /could not be reached|Legistar is down/);
    // And nothing is remembered: the next call tries Legistar.
    await liveToolAnswer("get_bill", { file_number: "Res 0540-2026" }, TOKEN, fixtureDb());
    assert.equal(calls.length, 2);
  });
}

// ---------------------------------------------------------------------------
// One try, a short timeout, and a short memory
// ---------------------------------------------------------------------------

test("with a local index, the live call gets the short timeout and no retry", async () => {
  legistar(status(503, ""));
  await liveToolAnswer("get_committee", { name: "Technology" }, TOKEN, fixtureDb());
  assert.equal(calls.length, 1);
  assert.equal(LEGISTAR_DOWN_TIMEOUT_MS, 10_000);
});

test("a Legistar that never answers times out within the short timeout, and the tool falls back", async () => {
  // A stub that never answers: it only ends when the request's AbortSignal fires.
  calls = [];
  globalThis.fetch = (url, init) => {
    calls.push({ url: String(url), signal: init?.signal });
    return new Promise((_, reject) => {
      init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
    });
  };
  const SHORT_MS = 50; // a small injected timeout, so the test does not wait 10 s
  // AbortSignal.timeout's timer does not keep Node running, and nothing else would while the stub
  // waits; this timer does, so the test runner does not end before the timeout fires.
  const keepAlive = setTimeout(() => {}, 5_000);
  const t0 = performance.now();
  const res = await liveToolAnswer("get_bill", { file_number: "Res 0540-2026" }, TOKEN, fixtureDb(), SHORT_MS)
    .finally(() => clearTimeout(keepAlive));
  const took = performance.now() - t0;
  assert.ok(took < SHORT_MS + 2_000, `gave up after ${took} ms`);
  assert.equal(calls.length, 1, "one try");
  assert.equal(calls[0].signal.aborted, true);
  assert.equal(calls[0].signal.reason.name, "TimeoutError");
  assertFromIndex(res, "get_matter", `The Legistar API did not answer within ${SHORT_MS / 1000} seconds`);
});

test("a timeout falls back but is not remembered: the next call tries Legistar", async () => {
  const db = fixtureDb();
  legistar(timeout);
  await liveToolAnswer("get_bill", { file_number: "Res 0540-2026" }, TOKEN, db);
  assert.equal(calls.length, 1);
  const res = await liveToolAnswer("get_committee", { name: "Technology" }, TOKEN, db);
  assert.equal(calls.length, 2, "slow is not down: Legistar is tried again");
  assertFromIndex(res, "committee_roster", "did not answer within");
});

for (const [kind, respond] of [["a 503", status(503, "")], ["the edge page", status(403, EDGE_403)], ["a network error", networkError]]) {
  test(`after ${kind}, a tool with no local answer still tries Legistar, with its retries`, async () => {
    const db = fixtureDb();
    legistar(respond);
    await liveToolAnswer("get_bill", { file_number: "Res 0540-2026" }, TOKEN, db);
    assert.equal(calls.length, 1);
    // Legistar is back, but first limits the rate once: get_bill_history retries (a 0 s wait).
    let n = 0;
    legistar(() =>
      n++ === 0
        ? new Response("", { status: 429, headers: { "retry-after": "0" } })
        : new Response("[]", { status: 200, headers: { "content-type": "application/json" } })
    );
    const res = await liveToolAnswer("get_bill_history", { matter_id: 79146 }, TOKEN, db);
    assert.equal(calls.length, 2, "tried for real, and retried");
    assert.notEqual(res.isError, true, texts(res).join("\n"));
    assert.doesNotMatch(texts(res).join("\n"), /Legistar is down|could not be reached/);
  });
}

test("after an outage, calls skip Legistar for a while, then try again", async () => {
  const db = fixtureDb();
  legistar(status(403, EDGE_403));
  await liveToolAnswer("get_bill", { file_number: "Res 0540-2026" }, TOKEN, db);
  assert.equal(calls.length, 1);

  // A minute later: no request, and the answer still names the time Legistar was tried.
  mock.timers.setTime(NOW.getTime() + 60_000);
  const res = await liveToolAnswer("get_committee", { name: "Technology" }, TOKEN, db);
  assert.equal(calls.length, 1, "no request while Legistar is remembered as down");
  assertFromIndex(res, "committee_roster", "found down moments before");
  // A tool with no local answer is not skipped: it tries Legistar, which still sends the edge page.
  const att = await liveToolAnswer("get_bill_attachments", { matter_id: 79146 }, TOKEN, db);
  assert.equal(calls.length, 2, "get_bill_attachments tries Legistar for real");
  assert.match(texts(att)[0], /Legistar is down/);
  assert.doesNotMatch(texts(att)[0], /found down moments before/);

  // After the memory runs out (it restarted with that last try), Legistar is tried again, and
  // an answer ends the memory.
  mock.timers.setTime(NOW.getTime() + 60_000 + LEGISTAR_DOWN_MEMORY_MS);
  legistar(() => new Response("[]", { status: 200, headers: { "content-type": "application/json" } }));
  const back = await liveToolAnswer("get_bill", { file_number: "Res 0540-2026" }, TOKEN, db);
  assert.equal(calls.length, 1);
  assert.equal(back.content[0].text, "No bill found with file number Res 0540-2026.");
  await liveToolAnswer("get_bill", { file_number: "Res 0540-2026" }, TOKEN, db);
  assert.equal(calls.length, 2);
});
