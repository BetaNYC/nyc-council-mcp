// Fixes from the office-hub bench, loop 1 (2026-12-23). Offline: fetch is stubbed, the index is
// built in memory or from a temp archive. Never calls Legistar.

import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";

import { clearLegistarDown } from "../dist/legistar.js";
import { handleLiveTool } from "../dist/tools/live.js";
import { handleLocalTool, LOCAL_TOOL_DEFS } from "../dist/tools/local.js";
import { sourceNote } from "../dist/tools/local-source.js";
import { recentBills, aggregateBills, getMatter, searchBills } from "../dist/db/queries.js";
import { buildIndex } from "../dist/db/indexer.js";
import { CREATE_TABLES, SCHEMA_VERSION } from "../dist/db/schema.js";
import { nyDateString } from "../dist/dates.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; clearLegistarDown(); });

const DAY = 24 * 60 * 60 * 1000;
const today = nyDateString();
const daysFromNow = (n) => nyDateString(new Date(Date.now() + n * DAY));

function memDb() {
  const db = new Database(":memory:");
  db.exec(CREATE_TABLES);
  return db;
}

const texts = (res) => res.content.map((c) => c.text).join("\n");

// --- (1) list_recent_legislation must not call a future-dated item "recent" ---------------

test("list_recent_legislation asks Legistar only for matters introduced on or before today", async () => {
  let asked = "";
  globalThis.fetch = async (url) => {
    asked = String(url);
    return new Response("[]", { status: 200 });
  };
  await handleLiveTool("list_recent_legislation", { limit: 2 }, "tok");
  const filter = new URL(asked).searchParams.get("$filter");
  assert.equal(filter, `MatterIntroDate le datetime'${today}'`);
});

test("list_recent_legislation drops a future-dated matter even if Legistar sends one", async () => {
  const rows = [
    { MatterId: 1, MatterFile: "T2026-3041", MatterIntroDate: `${daysFromNow(48)}T00:00:00` },
    { MatterId: 2, MatterFile: "Int 0500-2026", MatterIntroDate: `${today}T00:00:00` },
  ];
  globalThis.fetch = async () => new Response(JSON.stringify(rows), { status: 200 });
  const res = await handleLiveTool("list_recent_legislation", { limit: 2 }, "tok");
  assert.ok(!res.isError, texts(res));
  assert.deepEqual(JSON.parse(res.content[0].text).map((m) => m.MatterFile), ["Int 0500-2026"]);
});

test("recent_bills (and the list_recent_legislation fallback that uses it) leaves out future intro dates", () => {
  const db = memDb();
  const ins = db.prepare("INSERT INTO bills (matter_id, file_number, title, intro_date, source_json) VALUES (?, ?, 't', ?, '{}')");
  ins.run(1, "T2026-3041", daysFromNow(48));
  ins.run(2, "Int 0500-2026", daysFromNow(-3));
  ins.run(3, "Int 0499-2026", today);
  assert.deepEqual(recentBills(db, { days: 365 }).map((b) => b.file_number), ["Int 0499-2026", "Int 0500-2026"]);
});

// --- (2) an unknown id or name must not look like a real empty answer -----------------------

test("get_event_bills says when the event id is not in the local index", () => {
  const res = handleLocalTool("get_event_bills", { event_id: 999999, limit: 2 }, memDb());
  assert.ok(!res.isError);
  assert.equal(JSON.parse(res.content[0].text).total, 0);
  assert.match(texts(res), /No meeting with event_id 999999 is in the local index/);
});

test("get_event_bills on a known meeting with no items gives no not-found note", () => {
  const db = memDb();
  db.prepare("INSERT INTO events (event_id, date, body_name, source_json) VALUES (5, '2026-12-01', 'Committee on Finance', '{}')").run();
  const res = handleLocalTool("get_event_bills", { event_id: 5 }, db);
  assert.equal(res.content.length, 1, texts(res));
});

function sponsorDb() {
  const db = memDb();
  db.prepare("INSERT INTO people (person_id, full_name) VALUES (1, 'Christopher Marte'), (2, 'Gale A. Brewer')").run();
  db.prepare("INSERT INTO bills (matter_id, file_number, title, source_json) VALUES (10, 'Int 0001-2026', 't', '{}')").run();
  db.prepare("INSERT INTO sponsors (matter_id, person_id, is_primary) VALUES (10, 1, 1), (10, 2, 0)").run();
  return db;
}

test("co_sponsors says when no council member matches the name (a misspelling is not 'no co-sponsors')", () => {
  const res = handleLocalTool("co_sponsors", { member_name: "Christoper Marte", limit: 3 }, sponsorDb());
  assert.deepEqual(JSON.parse(res.content[0].text), []);
  assert.match(texts(res), /No council member in the local index matches "Christoper Marte"/);
});

test("co_sponsors on a real name still answers as before", () => {
  const res = handleLocalTool("co_sponsors", { member_name: "Christopher Marte" }, sponsorDb());
  assert.deepEqual(JSON.parse(res.content[0].text).map((r) => r.person_name), ["Gale A. Brewer"]);
  assert.equal(res.content.length, 1);
});

function votesDb() {
  const db = memDb();
  db.prepare("INSERT INTO bills (matter_id, file_number, title, source_json) VALUES (55, 'Int 0349-2024', 't', '{}')").run();
  db.prepare("INSERT INTO votes (event_item_id, person_id, person_name, vote_value, matter_id) VALUES (100, 7, 'Carmen De La Rosa', 'Affirmative', 55)").run();
  return db;
}

test("get_voting_record says when no recorded voter matches the name", () => {
  const res = handleLocalTool("get_voting_record", { member_name: "Carmen De La Rossa" }, votesDb());
  assert.deepEqual(JSON.parse(res.content[0].text), []);
  assert.match(texts(res), /No council member in the local index's roll calls matches "Carmen De La Rossa"/);
});

for (const tool of ["vote_breakdown", "get_bill_history", "get_bill_hearings"]) {
  test(`${tool} says when the file number is not in the local index`, () => {
    const res = handleLocalTool(tool, { file_number: "Int 9999-2024" }, votesDb());
    assert.ok(!res.isError, texts(res));
    assert.match(texts(res), /No matter with file number "Int 9999-2024" is in the local index/);
  });
  test(`${tool} on a known matter gives no not-found note`, () => {
    const res = handleLocalTool(tool, { file_number: "Int 0349-2024" }, votesDb());
    assert.doesNotMatch(texts(res), /No matter with file number/);
  });
}

test("get_bill_hearings with a bare number that matches a matter points to the type-prefixed number", () => {
  const res = handleLocalTool("get_bill_hearings", { file_number: "0349-2024" }, votesDb());
  assert.match(texts(res), /type-prefixed/);
  assert.match(texts(res), /Int 0349-2024/);
});

test("get_bill_attachments: an empty list says it does not confirm the matter exists", async () => {
  globalThis.fetch = async () => new Response("[]", { status: 200 });
  const res = await handleLiveTool("get_bill_attachments", { matter_id: 9999999 }, "tok");
  assert.ok(!res.isError);
  assert.deepEqual(JSON.parse(res.content[0].text), []);
  assert.match(texts(res), /does not confirm that matter 9999999 exists/);
});

test("get_bill_attachments with attachments answers as before, with no note", async () => {
  const rows = [{ MatterAttachmentId: 1, MatterAttachmentName: "Committee Report", MatterAttachmentHyperlink: "https://example.test/a", MatterAttachmentBinary: null }];
  globalThis.fetch = async () => new Response(JSON.stringify(rows), { status: 200 });
  const res = await handleLiveTool("get_bill_attachments", { matter_id: 1 }, "tok");
  assert.doesNotMatch(texts(res), /does not confirm/);
  assert.equal(JSON.parse(res.content[0].text)[0].MatterAttachmentName, "Committee Report");
});

// --- (3) the archive's 0001-01-01 "no date" must be null ------------------------------------

test("the index stores the archive's zero date (0001-01-01T00:00:00Z) as null, and keeps real dates", async () => {
  const root = mkdtempSync(join(tmpdir(), "council-zero-date-"));
  try {
    const write = (rel, obj) => {
      const abs = join(root, rel);
      mkdirSync(join(abs, ".."), { recursive: true });
      writeFileSync(abs, JSON.stringify(obj));
    };
    const matter = (id, file, passed, enacted) => ({
      ID: id, File: file, Title: "t", TypeName: "Introduction", StatusName: "Committee", BodyName: "Committee on Housing and Buildings",
      IntroDate: "2026-01-29T00:00:00Z", PassedDate: passed, EnactmentDate: enacted, Sponsors: [], History: [],
    });
    write("introduction/2026/0233.json", matter(233, "Int 0233-2026", "0001-01-01T00:00:00Z", "0001-01-01T00:00:00Z"));
    write("introduction/2025/0100.json", matter(100, "Int 0100-2025", "2025-06-05T00:00:00Z", "2025-06-20T00:00:00Z"));
    const dbPath = join(root, "index.db");
    await buildIndex({ archiveRoot: root, dbPath, full: true });
    const db = new Database(dbPath, { readonly: true });
    const rows = db.prepare("SELECT file_number, intro_date, passed_date, enact_date FROM bills ORDER BY matter_id").all();
    db.close();
    assert.deepEqual(rows, [
      { file_number: "Int 0100-2025", intro_date: "2026-01-29", passed_date: "2025-06-05", enact_date: "2025-06-20" },
      { file_number: "Int 0233-2026", intro_date: "2026-01-29", passed_date: null, enact_date: null },
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the schema version moved past 7, so an index built with zero dates is rebuilt", () => {
  assert.ok(SCHEMA_VERSION >= 8);
});

// --- (4) vote_breakdown's documented example must work ---------------------------------------

test("vote_breakdown and get_bill_hearings describe a type-prefixed file number, not an ambiguous bare one", () => {
  for (const name of ["vote_breakdown", "get_bill_hearings"]) {
    const def = LOCAL_TOOL_DEFS.find((t) => t.name === name);
    const said = `${def.description} ${def.inputSchema.properties.file_number.description}`;
    assert.doesNotMatch(said, /'0001-2024'/, name);
    assert.match(said, /'Int \d{4}-\d{4}'/, name);
  }
});

// --- (5) aggregate_bills by committee: Withdrawn is not a committee --------------------------

test("aggregate_bills by committee counts committees only and lists other bodies apart", () => {
  const db = memDb();
  const ins = db.prepare("INSERT INTO bills (matter_id, file_number, title, body_name, source_json) VALUES (?, ?, 't', ?, '{}')");
  ins.run(1, "Int 0001-2026", "Committee on Finance");
  ins.run(2, "Int 0002-2026", "Committee on Finance");
  ins.run(3, "Int 0003-2026", "Withdrawn");
  ins.run(4, "Int 0004-2026", "City Council");
  const out = aggregateBills(db, "committee");
  assert.deepEqual(out.results, [{ label: "Committee on Finance", count: 2 }]);
  assert.deepEqual(out.not_committees, [{ label: "City Council", count: 1 }, { label: "Withdrawn", count: 1 }]);
  // The other groupings keep their old shape.
  assert.equal(aggregateBills(db, "status").not_committees, undefined);
});

// --- loop 2: an index built before these fixes must not leak old values ----------------------

test("aggregate_bills by committee trims names, so an older index's two spellings are one committee", () => {
  const db = memDb();
  const ins = db.prepare("INSERT INTO bills (matter_id, file_number, title, body_name, source_json) VALUES (?, ?, 't', ?, '{}')");
  ins.run(1, "Int 0001-2026", "Committee on Cultural Affairs ");
  ins.run(2, "Int 0002-2026", "Committee on Cultural Affairs");
  assert.deepEqual(aggregateBills(db, "committee").results, [{ label: "Committee on Cultural Affairs", count: 2 }]);
});

test("a zero date still in an older index is answered as null", () => {
  const db = memDb();
  db.prepare(
    "INSERT INTO bills (matter_id, file_number, title, intro_date, passed_date, enact_date, source_json) VALUES (1, 'Int 0233-2026', 'housing', ?, '0001-01-01', '0001-01-01', '{}')"
  ).run(today);
  db.exec("INSERT INTO bills_fts (rowid, file_number, title) SELECT rowid, file_number, title FROM bills WHERE NOT EXISTS (SELECT 1 FROM bills_fts WHERE bills_fts MATCH 'housing')");
  assert.equal(recentBills(db, { days: 5 })[0].final_action_date, null);
  assert.equal(searchBills(db, "housing")[0].final_action_date, null);
  const m = getMatter(db, { file_number: "Int 0233-2026" });
  assert.equal(m.final_action_date, null);
  assert.equal(m.enact_date, null);
  assert.equal(m.intro_date, today);
});

// --- loop 3: an empty answer from an index that does not cover the days asked --------------------

test("recent_bills says when the index was built before the whole window", () => {
  const db = memDb();
  const set = (at) => db.prepare("INSERT OR REPLACE INTO index_state (key, value) VALUES ('last_indexed_at', ?)").run(at);
  set(`${daysFromNow(-7)}T12:00:00Z`);
  const said = texts(handleLocalTool("recent_bills", { days: 5 }, db));
  assert.match(said, /last built .* before these days began .* cannot show/);
  assert.match(said, /list_recent_legislation/);
  assert.doesNotMatch(texts(handleLocalTool("recent_bills", { days: 10 }, db)), /cannot show/);
  set(`${today}T12:00:00Z`);
  assert.doesNotMatch(texts(handleLocalTool("recent_bills", { days: 5 }, db)), /cannot show/);
});

test("an empty upcoming_events answer does not claim a live check of the calendar", () => {
  const db = memDb();
  const at = new Date();
  assert.doesNotMatch(sourceNote(db, { hasLive: true, empty: true, tool: "upcoming_events", liveCheckedAt: at }), /is the live Legistar value/);
  assert.match(sourceNote(db, { hasLive: true, empty: true, tool: "upcoming_events", liveCheckedAt: at }), /live calendar was not searched/);
  assert.match(sourceNote(db, { hasLive: true, empty: false, tool: "upcoming_events", liveCheckedAt: at }), /is the live Legistar value/);
});
