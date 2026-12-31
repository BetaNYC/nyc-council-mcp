// passed_date is the Council's approval day, not Legistar's PassedDate (#137). The rows are real ones
// from the index built 2026-12-30, except those marked "made up".
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";

import { CREATE_TABLES } from "../dist/db/schema.js";
import { getBillHistoryLocal, getMatter, recentBills, searchBills } from "../dist/db/queries.js";
import { handleLiveSearch, handleLiveTool, PASSED_DATE_WARNING } from "../dist/tools/live.js";
import { LOCAL_TOOL_DEFS } from "../dist/tools/local.js";
import { nyDateString } from "../dist/dates.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

// [matter_id, file_number, status, PassedDate, enacted, [[action, date]...], expected passed_date]
const MATTERS = [
  [73049, "Int 0481-2024", "Filed (End of Session)", "2025-12-31", null, [
    ["Introduced by Council", "2024-02-28T13:25:00"], ["Laid Over by Committee", "2025-04-29T10:00:00"],
    ["Filed (End of Session)", "2025-12-31T16:33:00"]], null],
  [72178, "Int 1122-2024", "Enacted", "2025-11-08", "2025-11-08", [
    ["Approved by Committee", "2025-10-09T10:00:00"], ["Approved by Council", "2025-10-09T13:30:00"],
    ["Sent to Mayor by Council", "2025-10-09T18:00:00"], ["Returned Unsigned by Mayor", "2025-11-10T15:00:00"]], "2025-10-09"],
  [57823, "Int 1648-2017", "Filed (End of Session)", "2017-12-31", null, [
    ["Approved by Council", "2017-08-09T13:30:00"], ["Sent to Mayor by Council", "2017-08-09T17:00:00"],
    ["Recalled by Council", "2017-08-24T17:00:00"], ["Filed (End of Session)", "2017-12-31T00:17:00"]], null],
  // made up: recalled, then approved again
  [1, "Int 9001-2024", "Enacted", "2024-06-01", "2024-06-01", [
    ["Approved by Council", "2024-03-01T13:30:00"], ["Recalled by Council", "2024-03-20T13:30:00"],
    ["Approved by Council", "2024-05-01T13:30:00"]], "2024-05-01"],
  // made up: recalled and approved again in the same minute, and the reverse; the order in the history decides
  [3, "Int 9003-2024", "Enacted", "2024-06-01", "2024-06-01", [
    ["Recalled by Council", "2024-05-01T13:30:00"], ["Approved by Council", "2024-05-01T13:30:00"]], "2024-05-01"],
  [4, "Int 9004-2024", "Filed", "2024-06-01", null, [
    ["Approved by Council", "2024-05-01T13:30:00"], ["Recalled by Council", "2024-05-01T13:30:00"]], null],
  [77702, "Int 0175-2026", "Vetoed", "2026-04-24", null, [
    ["Approved by Council", "2026-03-26T13:30:00"], ["Vetoed by Mayor", "2026-04-24T15:30:00"]], "2026-03-26"],
  [75210, "Res 0712-2025", "Adopted", "2025-01-23", null, [["Approved, by Council", "2025-01-23T13:30:00"]], "2025-01-23"],
  // made up: an index from before schema 8 still holds the zero date
  [2, "Int 9002-2024", "Committee", "0001-01-01", null, [["Introduced by Council", "2024-02-28T13:25:00"]], null],
];

function corpus() {
  const db = new Database(":memory:");
  db.exec(CREATE_TABLES);
  const bill = db.prepare("INSERT INTO bills (matter_id, file_number, title, status_name, intro_date, passed_date, enact_date, source_json) VALUES (?, ?, 'zebra', ?, ?, ?, ?, '{}')");
  const act = db.prepare("INSERT INTO matter_history (matter_id, event_item_id, action_name, action_date) VALUES (?, ?, ?, ?)");
  let item = 1000; // IDs run backwards: the order of the rows decides a tie, not the ID
  for (const [id, file, status, passed, enacted, actions] of MATTERS) {
    bill.run(id, file, status, nyDateString(), passed, enacted);
    for (const [name, date] of actions) act.run(id, --item, name, date);
  }
  return db;
}

test("passed_date is the latest Council approval not recalled; final_action_date is Legistar's own", () => {
  const db = corpus();
  const lists = [searchBills(db, "zebra"), recentBills(db, { days: 5 })];
  for (const [id, file, , legistar, enacted, actions, passed] of MATTERS) {
    const final = legistar === "0001-01-01" ? null : legistar;
    const m = getMatter(db, { file_number: file });
    assert.equal(m.enact_date, enacted, file);
    assert.deepEqual(getBillHistoryLocal(db, file).history.map((h) => h.action_name), actions.map(([name]) => name), file);
    for (const row of [m, ...lists.map((l) => l.find((r) => r.matter_id === id))]) {
      assert.equal(row.passed_date, passed, file);
      assert.equal(row.final_action_date, final, file);
    }
  }
});

test("the local tools say what the two dates mean", () => {
  for (const name of ["get_matter", "search_legislation", "recent_bills"]) {
    const { description } = LOCAL_TOOL_DEFS.find((t) => t.name === name);
    assert.match(description, /passed_date/, name);
    assert.match(description, /final_action_date/, name);
  }
});

test("live tools send MatterPassedDate as Legistar has it, with a warning; no date, no warning", async () => {
  const calls = [
    () => handleLiveTool("get_bill", { file_number: "Int 0481-2024" }, "t"),
    () => handleLiveTool("list_recent_legislation", {}, "t"),
    () => handleLiveSearch({ query: "internet" }, "t"),
  ];
  for (const date of ["2025-12-31T00:00:00", null]) {
    globalThis.fetch = async () => new Response(JSON.stringify([
      { MatterId: 73049, MatterFile: "Int 0481-2024", MatterIntroDate: "2024-02-28T00:00:00", MatterPassedDate: date },
    ]), { status: 200 });
    for (const call of calls) {
      const res = await call();
      assert.ok(!res.isError);
      const body = JSON.parse(res.content[0].text);
      assert.equal((Array.isArray(body) ? body[0] : body).MatterPassedDate, date);
      assert.match(PASSED_DATE_WARNING, /"Approved by Council" or "Approved, by Council"/); // resolutions use the comma
      assert.equal(res.content.some((c) => c.text === PASSED_DATE_WARNING), date !== null);
      assert.match(res.content.at(-1).text, /^Source: /);
    }
  }
});
