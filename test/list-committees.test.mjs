// list_committees (#118): trimmed names, committees only, the JSON first and the source line a
// separate content item, and the same numbers as the old row-by-row join.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";

import { CREATE_TABLES } from "../dist/db/schema.js";
import { listCommittees } from "../dist/db/queries.js";
import { handleLocalTool } from "../dist/tools/local.js";
import { buildIndex } from "../dist/db/indexer.js";

const CULTURAL = "Committee on Cultural Affairs, Libraries and International Intergroup Organizations";

function fixtureDb() {
  const db = new Database(":memory:");
  db.exec(CREATE_TABLES);
  let id = 0;
  const bill = (body) =>
    db.prepare("INSERT INTO bills (matter_id, file_number, title, body_name, source_json) VALUES (?, ?, 't', ?, '{}')")
      .run(++id, `Int ${id}-2026`, body);
  const event = (body) =>
    db.prepare("INSERT INTO events (event_id, date, body_name, source_json) VALUES (?, '2026-01-01', ?, '{}')")
      .run(++id, body);
  // The body names are as Legistar sends them, trailing space and all.
  bill(CULTURAL + " "); bill(CULTURAL + " "); bill(CULTURAL);
  event(CULTURAL + " "); event(CULTURAL);
  bill("Committee on Finance");
  bill("Subcommittee on Zoning and Franchises"); event("Subcommittee on Zoning and Franchises");
  bill("Withdrawn"); bill("Withdrawn");
  bill("City Planning Commission");
  bill("City Council"); event("City Council");
  bill("Committee of the Whole");
  bill("Parks, Recreation, Cultural Affairs, and International Intergroup Relations"); // a real 1998-2001 committee with no "committee" in its name
  event("Brooklyn Delegation of the New York City Council "); // events only, and not a committee
  bill(null);
  return db;
}

test("a trailing space does not split or survive in a committee name", () => {
  const rows = listCommittees(fixtureDb());
  assert.ok(rows.every((r) => r.body_name === r.body_name.trim()), JSON.stringify(rows));
  const cultural = rows.filter((r) => r.body_name === CULTURAL);
  assert.equal(cultural.length, 1, "the spaced and unspaced names are one committee");
  assert.equal(cultural[0].bill_count, 3);
  assert.equal(cultural[0].event_count, 2);
});

test("only committees are listed: no Withdrawn, no City Planning Commission, no City Council; a committee without the word is kept", () => {
  const names = listCommittees(fixtureDb()).map((r) => r.body_name).sort();
  assert.deepEqual(names, [
    CULTURAL,
    "Committee of the Whole",
    "Committee on Finance",
    "Parks, Recreation, Cultural Affairs, and International Intergroup Relations",
    "Subcommittee on Zoning and Franchises",
  ].sort());
});

test("committees with no meeting have event_count 0, and the list is ordered by bill_count", () => {
  const rows = listCommittees(fixtureDb());
  assert.equal(rows.find((r) => r.body_name === "Committee on Finance").event_count, 0);
  assert.equal(rows[0].body_name, CULTURAL);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].bill_count >= rows[i].bill_count);
});

test("the tool answer is JSON in its own content item; the source line is a separate item", () => {
  const res = handleLocalTool("list_committees", {}, fixtureDb());
  assert.ok(Array.isArray(JSON.parse(res.content[0].text)), "the first item parses as JSON on its own");
  assert.equal(res.content.length, 1, "handleLocalTool adds nothing; the server appends the source line as its own item");
});

test("the build trims body names in bills, events and history", async () => {
  const root = mkdtempSync(join(tmpdir(), "committees118-"));
  mkdirSync(join(root, "introduction/2024"), { recursive: true });
  mkdirSync(join(root, "events/2024"), { recursive: true });
  writeFileSync(join(root, "introduction/2024/0001.json"), JSON.stringify({
    ID: 1, File: "Int 0001-2024", Name: "n", Title: "t", TypeName: "Introduction", StatusName: "Filed",
    BodyName: CULTURAL + " ", IntroDate: "2024-02-01T00:00:00",
    History: [{ ID: 10, Date: "2024-02-01T13:30:00Z", Action: "Referred to Comm by Council", BodyName: CULTURAL + " ", EventID: 5 }],
  }));
  writeFileSync(join(root, "events/2024/5.json"), JSON.stringify({
    ID: 5, Date: "2024-02-01T00:00:00", BodyName: CULTURAL + " ", Location: "x", AgendaStatusName: "Final",
  }));
  const dbPath = join(root, "index.db");
  await buildIndex({ archiveRoot: root, dbPath, full: true });
  const db = new Database(dbPath, { readonly: true });
  try {
    assert.equal(db.prepare("SELECT body_name FROM bills").get().body_name, CULTURAL);
    assert.equal(db.prepare("SELECT body_name FROM events").get().body_name, CULTURAL);
    assert.equal(db.prepare("SELECT body_name FROM matter_history").get().body_name, CULTURAL);
  } finally {
    db.close();
  }
});
