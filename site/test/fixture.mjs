// A small hand-made index for the site's tests (nyc-council-mcp #112), made with the MCP's own schema
// (dist/db/schema.js, so run `npm run build` at the repo root first), and a built site from it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { build } from "../build.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { CREATE_TABLES } = await import(path.join(HERE, "../../dist/db/schema.js"));

/** The clock every test builds with: 2026-12-10, 06:00 New York time. */
export const NOW = new Date("2026-12-10T11:00:00Z");

export const STATE = {
  archive_commit: "f9248f2f",
  archive_commit_date: "2026-12-05T00:02:53Z",
  last_indexed_at: "2026-12-10T09:30:17.123Z",
  schema_version: "7",
};

export function makeDb(file) {
  const db = new Database(file);
  db.exec(CREATE_TABLES);
  const st = db.prepare("INSERT OR REPLACE INTO index_state (key, value) VALUES (?, ?)");
  for (const [k, v] of Object.entries(STATE)) st.run(k, v);

  const bill = db.prepare(`INSERT INTO bills (matter_id, file_number, title, type_name, status_name, body_name, intro_date,
    passed_date, enact_date, sponsor_names, source_json) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  const src = (o) => JSON.stringify(o);
  bill.run(101, "Int 0001-2024", "A Local Law in relation to bike lanes", "Introduction", "Enacted", "Committee on Transportation",
    "2024-02-08", "2024-03-25", "2024-03-25", "Ana Ruiz, Ben Lee",
    src({ Text: "Section 1. Bike lanes shall be protected.\n\nSection 2. This local law takes effect immediately.", Summary: "Protects bike lanes.", Version: "B", LocalLaw: "2024/048" }));
  bill.run(102, "Res 0005-2024", "Resolution <script>alert(1)</script> & calling on the State", "Resolution", "Committee", "Committee on Health",
    "2024-03-01", null, null, "Ben Lee", src({ Text: "", Summary: "" }));
  // Two bills with one file number (it happens in the archive): each gets its own page.
  bill.run(103, "T2024-0001", "A pre-considered item", "Introduction", "Filed", null, null, null, null, null, src({}));
  bill.run(104, "T2024-0001", "Another item with the same number", "Introduction", "Failed", null, "2023-05-01", null, null, null, src({}));

  db.prepare("INSERT INTO people (person_id, full_name) VALUES (?, ?)").run(1, "Ana Ruiz");
  db.prepare("INSERT INTO people (person_id, full_name) VALUES (?, ?)").run(2, "Ben Lee");

  const ev = db.prepare("INSERT INTO events (event_id, date, time, body_name, location, agenda_status, source_json) VALUES (?,?,?,?,?,?,?)");
  ev.run(9001, "2024-03-25", "1:30 PM", "City Council", "Council Chambers - City Hall", "Final",
    src({ InSiteURL: "https://legistar.council.nyc.gov/MeetingDetail.aspx?LEGID=9001&GID=61&G=X" }));
  ev.run(9002, "2026-12-11", "10:00 AM", "Committee on Health", "250 Broadway", "Final", src({}));
  ev.run(9003, "2026-12-09", "10:00 AM", "Committee on Finance", "250 Broadway", "Final", src({}));
  ev.run(9004, "2027-01-20", "", "Committee on Transportation", "City Hall", "Deferred", src({ InSiteURL: "https://evil.example/x" }));

  const item = db.prepare("INSERT INTO event_items (event_item_id, event_id, matter_id, file_number, title, action_name) VALUES (?,?,?,?,?,?)");
  item.run(501, 9001, 101, "Int 0001-2024", "A Local Law in relation to bike lanes", "Approved by Council");
  item.run(502, 9002, 102, "Res 0005-2024", "Resolution calling on the State", "Hearing");
  item.run(503, 9002, null, null, "Roll call", null);

  const h = db.prepare("INSERT INTO matter_history (matter_id, event_item_id, action_name, action_date, body_name, event_id, passed_flag) VALUES (?,?,?,?,?,?,?)");
  h.run(101, 500, "Hearing Held by Committee", "2024-02-20T10:00:00", "Committee on Transportation", null, null);
  h.run(101, 499, "Approved by Committee", "2024-03-20T10:00:00", "Committee on Transportation", null, "Pass");
  h.run(101, 501, "Approved by Council", "2024-03-25T13:30:00", "City Council", 9001, "Pass");

  const v = db.prepare("INSERT INTO votes (event_item_id, person_id, person_name, vote_value, matter_id) VALUES (?,?,?,?,?)");
  v.run(501, 1, "Ana Ruiz", "Affirmative", 101);
  v.run(501, 2, "Ben Lee", "Negative", 101);
  v.run(499, 1, "Ana Ruiz", "Affirmative", 101);
  v.run(499, 2, "Ben Lee", "Absent", 101);

  db.prepare("INSERT INTO matter_attachments (matter_id, attachment_id, name, link, sort) VALUES (?,?,?,?,?)")
    .run(101, 1, "Committee Report", "https://legistar.council.nyc.gov/View.ashx?M=F&ID=1", 1);
  db.close();
}

/** Legistar's API was down when the fixture copy was made (the edge's "Access Denied" 403), at NOW. */
export const LEGISTAR_DOWN = {
  status: "down",
  checked_at: NOW.toISOString(),
  http_status: 403,
  url: "https://webapi.legistar.com/v1/nyc/bodies?$top=1",
  reason: 'the Legistar API\'s edge network answered HTTP 403 "Access Denied", before reading any token',
};

/** Build the fixture site into a new temporary folder. Returns { out, stats, tmp }. */
export function buildFixtureSite({ legistar = LEGISTAR_DOWN } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "council-site-"));
  const dbFile = path.join(tmp, "fixture.db");
  makeDb(dbFile);
  const out = path.join(tmp, "site");
  const stats = build({ db: dbFile, out, now: NOW, log: () => {}, legistar });
  return { out, stats, tmp, dbFile };
}

/** Every .html file under dir, relative paths. */
export function htmlFiles(dir) {
  const found = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".html")) found.push(path.relative(dir, p));
    }
  };
  walk(dir);
  return found.sort();
}
