// Live-only mode can go from a bill to a past roll call (#103), and says when notes are RTF (#104).
// Fixtures only: fetch is stubbed, Legistar is never called. The ids are real ones from the archive (Res 0540-2026).
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";

import { handleLiveTool, LIVE_TOOL_DEFS, RTF_NOTE } from "../dist/tools/live.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const json = (body) => new Response(JSON.stringify(body), { status: 200 });

test("get_bill, get_bill_history, then get_votes finds a past roll call, with no other request", async () => {
  const asked = [];
  globalThis.fetch = async (url) => {
    const path = new URL(url).pathname.replace("/v1/nyc", "");
    asked.push(path);
    if (path === "/matters") return json([{ MatterId: 79146, MatterFile: "Res 0540-2026" }]);
    if (path === "/matters/79146/histories")
      return json([{ MatterHistoryId: 440128, MatterHistoryEventId: 22592, MatterHistoryActionName: "Approved, by Council" }]);
    if (path === "/eventitems/440128/votes") return json([{ VotePersonName: "A Member", VoteValueName: "Affirmative", VoteEventItemId: 440128 }]);
    return new Response("not found", { status: 404 });
  };
  const call = async (name, args) => JSON.parse((await handleLiveTool(name, args, "tok")).content[0].text);
  const bill = await call("get_bill", { file_number: "Res 0540-2026" });
  const [action] = await call("get_bill_history", { matter_id: bill.MatterId });
  const votes = await call("get_votes", { event_item_id: action.MatterHistoryId });
  assert.equal(votes[0].VoteValueName, "Affirmative");
  assert.deepEqual(asked, ["/matters", "/matters/79146/histories", "/eventitems/440128/votes"]);
});

test("the descriptions name that id, and warn off the meeting id", () => {
  const text = (name) => LIVE_TOOL_DEFS.find((t) => t.name === name).description;
  assert.match(text("get_bill_history"), /MatterHistoryId to get_votes/);
  assert.match(text("get_votes"), /MatterHistoryId in the live get_bill_history/);
  assert.match(text("get_votes"), /Never a meeting id \(EventId, MatterHistoryEventId\)/);
});

test("RTF in MatterNotes is sent unchanged, with a note; plain notes get none (#104)", async () => {
  const rtf = "{\\rtf1\\ansi By Council Member A}";
  for (const [notes, noted] of [[rtf, true], ["\r\n" + rtf, true], ["Plain words", false], [null, false]]) {
    globalThis.fetch = async () => json([{ MatterId: 1, MatterFile: "Int 0001-2026", MatterNotes: notes }]);
    const res = await handleLiveTool("get_bill", { file_number: "Int 0001-2026" }, "tok");
    assert.equal(JSON.parse(res.content[0].text).MatterNotes, notes);
    assert.equal(res.content.some((c) => c.text === RTF_NOTE), noted);
  }
});
