// Build test/fixtures/legistar-down/index-rows.json from a real local index (#111).
// Usage: node scripts/legistar-down-fixture.mjs ~/legistar/legistar.db
// Copies a few real rows per table: one adopted resolution with its roll calls, the five newest
// matters, the meetings on and after 2026-12-10, the Committee on Technology's members and their
// terms. Each bill's source_json keeps only the fields the index reads (Summary, Version,
// LocalLaw, and Text cut to 2,000 characters), so the fixture stays small.
import Database from "better-sqlite3";
import { writeFileSync } from "node:fs";

const db = new Database(process.argv[2], { readonly: true, fileMustExist: true });
const all = (sql, ...p) => db.prepare(sql).all(...p);
const VOTED = 79146; // Res 0540-2026, roll calls 440111 (committee) and 440128 (Council)
const DAY = "2026-12-10";

const matterIds = [VOTED, ...all("SELECT matter_id FROM bills ORDER BY intro_date DESC, matter_id DESC LIMIT 5").map((r) => r.matter_id)];
const q = (ids) => ids.map(() => "?").join(",");
const bills = all(`SELECT matter_id, file_number, title, type_name, status_name, body_name, intro_date, passed_date, enact_date, sponsor_names, source_json FROM bills WHERE matter_id IN (${q(matterIds)})`, ...matterIds)
  .map((b) => {
    const s = JSON.parse(b.source_json);
    const keep = { Summary: s.Summary ?? "", Version: s.Version ?? "", LocalLaw: s.LocalLaw ?? "", Text: String(s.Text ?? "").slice(0, 2000) };
    return { ...b, source_json: JSON.stringify(keep) };
  });
const trimEvent = (e) => ({ ...e, source_json: JSON.stringify({ EventId: e.event_id, EventBodyName: e.body_name }) });
const upcoming = all("SELECT event_id, date, time, body_name, location, agenda_status, source_json FROM events WHERE date >= ? ORDER BY date, time, event_id LIMIT 8", DAY).map(trimEvent);
const voteEvents = all("SELECT event_id, date, time, body_name, location, agenda_status, source_json FROM events WHERE event_id IN (22592, 22597)").map(trimEvent);
const committee = "Committee on Technology";
const roster = all("SELECT * FROM office_records WHERE body_name = ? AND (start IS NULL OR start <= ?) AND (end IS NULL OR end >= ?)", committee, DAY, DAY);
const personIds = [...new Set(roster.map((r) => r.person_id))];
const rows = {
  index_state: all("SELECT key, value FROM index_state WHERE key <> 'archive_root'"),
  bills,
  matter_attachments: all(`SELECT * FROM matter_attachments WHERE matter_id IN (${q(matterIds)})`, ...matterIds),
  events: [...voteEvents, ...upcoming],
  event_items: all("SELECT * FROM event_items WHERE event_item_id IN (440111, 440128)"),
  votes: all("SELECT * FROM votes WHERE matter_id = ?", VOTED),
  matter_history: all("SELECT * FROM matter_history WHERE matter_id = ?", VOTED),
  people: all(`SELECT * FROM people WHERE person_id IN (${q(personIds)})`, ...personIds),
  office_records: all(`SELECT * FROM office_records WHERE person_id IN (${q(personIds)})`, ...personIds),
  member_terms: all(`SELECT * FROM member_terms WHERE person_id IN (${q(personIds)})`, ...personIds),
};
writeFileSync("test/fixtures/legistar-down/index-rows.json", JSON.stringify(rows, null, 1) + "\n");
console.log(Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.length])));
