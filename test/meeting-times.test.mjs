// Meeting times (#107): the local index dropped every meeting's time of day.
//
// The jehiah/nyc_legislation archive has no Time field on an event. It folds
// the time into Date as New York local time with its offset
// ("2026-11-19T13:30:00-05:00"). The indexer read event.Time (always absent)
// and cut Date to 10 characters, so events.time was NULL for all 17,587
// meetings, and upcoming_events, search_events and get_bill_hearings answered
// with no time.
//
// Fixtures in test/fixtures/archive-events/ are real archive files, copied
// unchanged from jehiah/nyc_legislation at f9248f2f (2026-12-05). The expected
// times are Legistar's own EventTime for the same meetings, recorded by the
// 2026-11-19 live check (test/live-check-fixes.test.mjs): 22545 "1:30 PM",
// 22881 "10:00 AM", 22858 "9:30 AM". 22567 (July, -04:00) has no recorded live
// value; its archive file name (2026-07-09_11_00_…) says 11:00.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, copyFileSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import Database from "better-sqlite3";
import { buildIndex, archiveEventTime } from "../dist/db/indexer.js";
import { SCHEMA_VERSION } from "../dist/db/schema.js";
import {
  upcomingEvents,
  searchEvents,
  getBillHearings,
  getEventBills,
  TIME_NOT_LISTED,
} from "../dist/db/queries.js";
import { summarizeHearing } from "../dist/legistar.js";
import { nyDateString } from "../dist/dates.js";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "archive-events");
const fixture = (id) => {
  const name = readdirSync(FIXTURES).find((f) => f.endsWith(`_${id}.json`));
  return JSON.parse(readFileSync(join(FIXTURES, name), "utf8"));
};

async function built() {
  const root = mkdtempSync(join(tmpdir(), "legistar-times-"));
  mkdirSync(join(root, "events", "2026"), { recursive: true });
  for (const f of readdirSync(FIXTURES)) copyFileSync(join(FIXTURES, f), join(root, "events", "2026", f));
  const dbPath = join(root, "t.db");
  await buildIndex({ archiveRoot: root, dbPath, full: true });
  return { root, dbPath };
}

test("archiveEventTime reads the time Legistar shows from the archive's Date, without converting it", () => {
  assert.equal(archiveEventTime(fixture(22545)), "1:30 PM");
  assert.equal(archiveEventTime(fixture(22881)), "10:00 AM");
  assert.equal(archiveEventTime(fixture(22858)), "9:30 AM");
  // Summer (-04:00): still the clock as written, not shifted to UTC or by an hour.
  assert.equal(archiveEventTime(fixture(22567)), "11:00 AM");
});

test("archiveEventTime: midnight, a bare date or no Date is 'not listed' (null), never a guessed time", () => {
  const real = fixture(22545);
  assert.equal(archiveEventTime({ ...real, Date: "2026-11-19T00:00:00-05:00" }), null);
  assert.equal(archiveEventTime({ ...real, Date: "2026-11-19" }), null);
  assert.equal(archiveEventTime({ ...real, Date: undefined }), null);
  // Only New York's two offsets are trusted; any other offset, or none, is not listed.
  assert.equal(archiveEventTime({ ...real, Date: "2026-11-19T13:30:00Z" }), null);
  assert.equal(archiveEventTime({ ...real, Date: "2026-11-19T13:30:00+00:00" }), null);
  assert.equal(archiveEventTime({ ...real, Date: "2026-11-19T13:30:00-08:00" }), null);
  assert.equal(archiveEventTime({ ...real, Date: "2026-11-19T13:30:00" }), null);
  assert.equal(archiveEventTime({ ...real, Date: "2026-07-09T11:00:00-04:00" }), "11:00 AM");
  // Noon and 12:xx stay PM.
  assert.equal(archiveEventTime({ ...real, Date: "2026-11-19T12:00:00-05:00" }), "12:00 PM");
  // A Time field, if the archive ever writes one, wins.
  assert.equal(archiveEventTime({ ...real, Time: "2:00 PM" }), "2:00 PM");
});

test("the index stores each meeting's time", async () => {
  const { dbPath } = await built();
  const db = new Database(dbPath, { readonly: true });
  const rows = db.prepare("SELECT event_id, date, time FROM events ORDER BY event_id").all();
  db.close();
  assert.deepEqual(rows, [
    { event_id: 22545, date: "2026-11-19", time: "1:30 PM" },
    { event_id: 22567, date: "2026-07-09", time: "11:00 AM" },
    { event_id: 22858, date: "2026-11-20", time: "9:30 AM" },
    { event_id: 22881, date: "2026-11-19", time: "10:00 AM" },
  ]);
});

test("get_bill_hearings, get_event_bills and search_events carry the meeting time", async () => {
  const { dbPath } = await built();
  const db = new Database(dbPath, { readonly: true });

  const hearings = getBillHearings(db, "Int 0582-2026");
  assert.ok(hearings.length > 0);
  for (const h of hearings) {
    assert.equal(h.event_id, 22858);
    assert.equal(h.date, "2026-11-20");
    assert.equal(h.time, "9:30 AM");
  }

  const page = getEventBills(db, 22858);
  assert.equal(page.date, "2026-11-20");
  assert.equal(page.time, "9:30 AM");
  assert.equal(page.body_name, "Committee on Fire and Emergency Management");

  const unknown = getEventBills(db, 1);
  assert.equal(unknown.date, null);
  assert.equal(unknown.time, null);

  const found = searchEvents(db, "immigration");
  assert.deepEqual(found.map((e) => [e.event_id, e.time]), [[22881, "10:00 AM"]]);
  db.close();
});

test("upcoming_events gives times, orders a day by the clock, and says when a time is not listed", async () => {
  const { dbPath } = await built();
  // Move the real meetings into the window (today and tomorrow, NY). Only the
  // date changes; each meeting keeps its real time.
  const db = new Database(dbPath);
  const today = nyDateString();
  const tomorrow = nyDateString(new Date(Date.now() + 24 * 60 * 60 * 1000));
  db.prepare("UPDATE events SET date = ? WHERE event_id IN (22545, 22881)").run(today);
  db.prepare("UPDATE events SET date = ?, time = NULL WHERE event_id = 22858").run(tomorrow);

  const rows = upcomingEvents(db, { days: 3 });
  db.close();
  assert.deepEqual(
    rows.map((r) => [r.event_id, r.time]),
    [
      // "10:00 AM" sorts after "1:30 PM" as text; by the clock it comes first.
      [22881, "10:00 AM"],
      [22545, "1:30 PM"],
      [22858, TIME_NOT_LISTED],
    ]
  );
  assert.equal(TIME_NOT_LISTED, "time not listed");
});

test("upcoming_events cuts to the limit after ordering by the clock, keeping a day's earliest meeting", async () => {
  const { dbPath } = await built();
  const db = new Database(dbPath);
  const today = nyDateString();
  // 22545 (1:30 PM) has the lower event ID; 22881 (10:00 AM) is earlier by the clock.
  db.prepare("UPDATE events SET date = ? WHERE event_id IN (22545, 22881)").run(today);
  const rows = upcomingEvents(db, { days: 1, limit: 1 });
  db.close();
  assert.deepEqual(rows.map((r) => [r.event_id, r.time]), [[22881, "10:00 AM"]]);
});

test("an index built before times were read rebuilds once and gains them", async () => {
  const { root, dbPath } = await built();
  const db = new Database(dbPath);
  db.prepare("UPDATE events SET time = NULL").run();
  db.prepare("UPDATE index_state SET value = '6' WHERE key = 'schema_version'").run();
  db.close();

  await buildIndex({ archiveRoot: root, dbPath }); // incremental: the schema bump forces full
  const after = new Database(dbPath, { readonly: true });
  const times = after.prepare("SELECT time FROM events ORDER BY event_id").all().map((r) => r.time);
  const version = after.prepare("SELECT value FROM index_state WHERE key = 'schema_version'").get().value;
  after.close();
  assert.deepEqual(times, ["1:30 PM", "11:00 AM", "9:30 AM", "10:00 AM"]);
  assert.equal(version, String(SCHEMA_VERSION));
  assert.equal(SCHEMA_VERSION, 7);
});

test("get_upcoming_hearings summary: the day alone, the New York time, and 'time not listed' when blank", () => {
  // Shapes as Legistar returned them on 2026-11-19 (test/live-check-fixes.test.mjs).
  const stated = { EventId: 22545, EventDate: "2026-11-19T00:00:00", EventTime: "1:30 PM", EventBodyName: "City Council", EventItems: [] };
  const s = summarizeHearing(stated);
  assert.equal(s.EventDate, "2026-11-19");
  assert.equal(s.EventTime, "1:30 PM");
  assert.equal(summarizeHearing({ ...stated, EventTime: null }).EventTime, "time not listed");
  assert.equal(summarizeHearing({ ...stated, EventTime: "  " }).EventTime, "time not listed");
});

test("search_events orders same-day meetings by the clock, puts no listed time last, and cuts limit after sorting (#102)", async () => {
  const { dbPath } = await built();
  const db = new Database(dbPath);
  // Both 22858 (Committee on Fire...) and 22881 (Committee on Immigration) match "committee".
  // 22858 has the lower event_id; give it the later time on the same day.
  db.prepare("UPDATE events SET date = '2026-11-19', time = '1:30 PM' WHERE event_id = 22858").run();
  db.prepare("UPDATE events SET date = '2026-11-19', time = '10:00 AM' WHERE event_id = 22881").run();

  assert.deepEqual(
    searchEvents(db, "committee").map((r) => [r.event_id, r.time]),
    [
      [22881, "10:00 AM"],
      [22858, "1:30 PM"],
    ]
  );

  // A limit that splits the day keeps the earliest meeting by the clock, not the lowest event_id.
  assert.deepEqual(
    searchEvents(db, "committee", { limit: 1 }).map((r) => [r.event_id, r.time]),
    [[22881, "10:00 AM"]]
  );

  // A meeting with no listed time goes last on its day.
  db.prepare("UPDATE events SET time = NULL WHERE event_id = 22858").run();
  assert.deepEqual(
    searchEvents(db, "committee").map((r) => [r.event_id, r.time]),
    [
      [22881, "10:00 AM"],
      [22858, TIME_NOT_LISTED],
    ]
  );

  // Across days, newest day still comes first.
  db.prepare("UPDATE events SET date = '2026-11-20', time = '1:30 PM' WHERE event_id = 22858").run();
  assert.deepEqual(
    searchEvents(db, "committee").map((r) => [r.event_id, r.date, r.time]),
    [
      [22858, "2026-11-20", "1:30 PM"],
      [22881, "2026-11-19", "10:00 AM"],
    ]
  );
  db.close();
});

test("get_bill_hearings orders newest day first, by the clock within a day, with no listed time last (#102)", async () => {
  const { dbPath } = await built();
  const db = new Database(dbPath);
  // Link one real agenda item from each of the 4 indexed meetings to one bill.
  db.prepare(
    "UPDATE event_items SET file_number = 'Int 9999-2026' WHERE event_item_id IN (SELECT MIN(event_item_id) FROM event_items GROUP BY event_id)"
  ).run();
  // Put 22545 (1:30 PM), 22881 (10:00 AM), and 22567 (no time) on 2026-11-19; keep 22858 on 2026-11-20.
  db.prepare("UPDATE events SET date = '2026-11-19', time = NULL WHERE event_id = 22567").run();

  const rows = getBillHearings(db, "Int 9999-2026");
  db.close();
  assert.deepEqual(
    rows.map((r) => [r.event_id, r.date, r.time]),
    [
      [22858, "2026-11-20", "9:30 AM"],
      [22881, "2026-11-19", "10:00 AM"],
      [22545, "2026-11-19", "1:30 PM"],
      [22567, "2026-11-19", TIME_NOT_LISTED],
    ]
  );
});
