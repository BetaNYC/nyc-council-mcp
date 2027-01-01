// City Council press releases (#147): the read, the plain text, and the press_releases tool.
// test/fixtures/press-releases.json holds six real posts from council.nyc.gov/press, read 2027-01-01.
// No test here uses the network.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

import { CREATE_TABLES, DROP_DATA_TABLES } from "../dist/db/schema.js";
import { htmlToText, readPress } from "../dist/press.js";
import { betanycTools, localToolAnswer } from "../dist/server.js";

const POSTS = JSON.parse(readFileSync(new URL("fixtures/press-releases.json", import.meta.url), "utf8"));
const NOW = new Date("2027-01-01T13:24:13Z");
const clone = (v) => JSON.parse(JSON.stringify(v));

/** A stand-in for the press site. `posts` can be changed between reads. */
function site(posts = clone(POSTS), perPage = 2) {
  const s = {
    posts, asked: [], waits: [], answer: null,
    sleep: async (ms) => void s.waits.push(ms),
    fetch: async (url, init) => {
      const q = new URL(url).searchParams;
      s.asked.push({ q, init });
      const odd = s.answer?.(s.asked.length, q);
      if (odd) return odd;
      const hit = s.posts.filter((p) => p.modified > (q.get("modified_after") ?? ""));
      const size = Math.min(Number(q.get("per_page")), perPage);
      const page = Number(q.get("page") ?? 1);
      return new Response(JSON.stringify(hit.slice((page - 1) * size, page * size)), {
        headers: { "x-wp-total": String(hit.length), "x-wp-totalpages": String(Math.ceil(hit.length / size)) },
      });
    },
  };
  return s;
}
function newDb() {
  const db = new Database(":memory:");
  db.exec(CREATE_TABLES);
  return db;
}
async function loaded() {
  const db = newDb();
  const s = site();
  await readPress(db, { ...s, now: NOW });
  return { db, s };
}
const dump = (db) => JSON.stringify([
  db.prepare("SELECT * FROM press_releases ORDER BY id").all(),
  db.prepare("SELECT rowid, * FROM press_fts ORDER BY rowid").all(),
  db.prepare("SELECT value FROM index_state WHERE key = 'press_read_at'").get(),
]);
const ask = (db, args) => localToolAnswer("press_releases", args, db, null);
const rows = (res) => JSON.parse(res.content[0].text);

// ------------------------------------------------------------------ the read

test("the first read saves every release, one page at a time, 10 seconds apart, with a named agent", async () => {
  const db = newDb();
  const s = site();
  const r = await readPress(db, { ...s, now: NOW });
  assert.deepEqual(r, { full: true, read: 6, added: 6, held: 6, requests: 3 });
  assert.deepEqual(s.waits, [10_000, 10_000]);
  for (const { init } of s.asked) assert.equal(init.headers["User-Agent"], "BetaNYC-civic-data/1.0");
});

test("a second read asks only for what changed, and adds nothing twice", async () => {
  const { db, s } = await loaded();
  const r = await readPress(db, { ...s, now: new Date("2027-01-02T09:30:00Z") });
  assert.deepEqual(r, { full: false, read: 0, added: 0, held: 6, requests: 2 });
  assert.equal(s.asked[3].q.get("modified_after"), "2026-12-29T13:24:13", "three days before the last read");
  assert.equal(db.prepare("SELECT COUNT(*) FROM press_fts").pluck().get(), 6);
});

test("a new release is added and an edited one replaced, in the search too", async () => {
  const { db, s } = await loaded();
  const edited = s.posts.find((p) => p.id === 551);
  Object.assign(edited, { modified: "2027-01-01T20:00:00", content: { rendered: "<p>Zebras only.</p>" } });
  s.posts.push({ ...clone(edited), id: 4000, date: "2027-01-01T18:00:00", link: "https://council.nyc.gov/press/2027/01/01/4000/" });
  const r = await readPress(db, { ...s, now: new Date("2027-01-02T09:30:00Z") });
  assert.deepEqual([r.full, r.read, r.added, r.held], [false, 2, 1, 7]);
  assert.deepEqual(rows(await ask(db, { query: "zebras" })).map((x) => x.id), [4000, 551]);
  assert.equal(rows(await ask(db, { query: "parking garages" })).length, 2, "the title still matches");
  assert.equal(rows(await ask(db, { query: "unconscionable" })).length, 0, "the old text is gone from the search");
});

test("when the site's count does not match this copy, everything is read again", async () => {
  const { db, s } = await loaded();
  // Ten more releases, so one removal is under the 10% that refuses a read.
  for (let i = 0; i < 10; i++) s.posts.push({ ...clone(s.posts[1]), id: 5000 + i, modified: "2027-01-01T20:00:00" });
  await readPress(db, { ...s, now: new Date("2027-01-02T09:30:00Z") });
  s.posts.splice(1, 1);
  const r = await readPress(db, { ...s, now: new Date("2027-01-10T09:30:00Z") });
  assert.deepEqual([r.full, r.held], [true, 15]);
  assert.match((await ask(db, { release: "551" })).content[0].text, /No press release matches/);
});

test("a bad read writes nothing, and the old copy keeps its date", async () => {
  const json = (body, total = 6) => new Response(JSON.stringify(body), { headers: { "x-wp-total": String(total), "x-wp-totalpages": "1" } });
  const bad = {
    403: () => new Response("no", { status: 403 }),
    429: () => new Response("slow down", { status: 429 }),
    redirect: () => new Response(null, { status: 302, headers: { location: "https://example.org/" } }),
    "a web page": () => new Response("<html>Are you a robot?</html>", { headers: { "x-wp-total": "6", "x-wp-totalpages": "1" } }),
    "no count": () => new Response("[]"),
    "a short list": () => json(POSTS.slice(0, 2)),
    "a changed shape": () => json([{ id: 1, title: "x" }], 1),
    "an emptied site": () => json([], 0),
    "a shrunken site": () => json(POSTS.slice(0, 2), 2),
  };
  for (const [name, answer] of Object.entries(bad)) {
    const { db, s } = await loaded();
    const before = dump(db);
    const first = s.asked.length;
    s.answer = answer;
    await assert.rejects(readPress(db, { ...s, full: true, now: new Date("2027-01-02T09:30:00Z") }), name);
    assert.equal(s.asked.length, first + 1, `${name}: no second try`);
    assert.equal(dump(db), before, name);
  }
  // A failure on a later page of the very first read leaves no half copy.
  const db = newDb();
  const s = site();
  s.answer = (n) => (n === 2 ? bad[403]() : null);
  await assert.rejects(readPress(db, { ...s, now: NOW }), /HTTP 403/);
  assert.match((await ask(db, {})).content[0].text, /No press releases are saved on this server yet/);
});

test("the server's own tables leave press releases out, and a rebuild keeps them", async () => {
  // mcp.beta.nyc opens the index from a read-only folder: making a new table there stops the server.
  assert.doesNotMatch(CREATE_TABLES, /press/i);
  const { db } = await loaded();
  const before = dump(db);
  db.exec(DROP_DATA_TABLES);
  db.exec(CREATE_TABLES);
  assert.equal(dump(db), before);
});

test("the press command says when there is no index", () => {
  const cli = fileURLToPath(new URL("../dist/index.js", import.meta.url));
  const none = join(mkdtempSync(join(tmpdir(), "council-press-")), "none.db");
  const run = spawnSync(process.execPath, [cli, "press", "--db", none], { encoding: "utf8" });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /No index at .*none\.db/);
});

test("the press command refuses --db with no path, and flags it does not have", () => {
  const cli = fileURLToPath(new URL("../dist/index.js", import.meta.url));
  const cwd = mkdtempSync(join(tmpdir(), "council-press-"));
  for (const args of [["--db", "--full"], ["--db"], ["--db", ""], ["--full", "--db"], ["--ful"]]) {
    const run = spawnSync(process.execPath, [cli, "press", ...args], { encoding: "utf8", cwd, env: { ...process.env, LEGISTAR_DB_PATH: "" } });
    assert.equal(run.status, 1, args.join(" "));
    assert.match(run.stderr, /^Error: .*(--db|--ful)/, args.join(" "));
    assert.doesNotMatch(run.stderr, /No index at/, args.join(" "));
  }
  assert.deepEqual(readdirSync(cwd), [], "no file is made");
});

// ------------------------------------------------------------------ plain text

test("HTML becomes plain text, with links kept", () => {
  assert.equal(
    htmlToText('<p><strong>A&nbsp;B</strong> &#8220;c&#8221; &amp;lt;<br />d</p>\n<ul class="x">\n<li>one</li>\n<li><em>two</em></li>\n</ul><!-- no --><script>x()</script>'),
    "A B “c” &lt;\nd\n- one\n- two"
  );
  assert.equal(htmlToText("<table><tr><td>1</td><td>2</td></tr><tr><td>3</td><td>4</td></tr></table>"), "1 | 2\n\n3 | 4");
  assert.equal(
    htmlToText('see <a target="_blank" href="https://legistar.council.nyc.gov/LegislationDetail.aspx?ID=1&amp;GUID=A(B)"><em>Int. 1</em> </a>now'),
    "see [Int. 1](https://legistar.council.nyc.gov/LegislationDetail.aspx?ID=1&GUID=A%28B%29) now"
  );
  assert.equal(htmlToText('<a href="/budget/">b</a> <a href="javascript:x()">j</a> <a href="https://a.b/"></a>'), "[b](https://council.nyc.gov/budget/) j");
});

test("tags inside a link do not split its words", async () => {
  const href = 'href="https://legistar.council.nyc.gov/x"';
  assert.equal(htmlToText(`<a ${href}>Int. <em>518</em>-A</a>`), "[Int. 518-A](https://legistar.council.nyc.gov/x)");
  assert.equal(htmlToText(`<a ${href}><strong>Introduction 1119</strong></a><strong>-A</strong>, by`), "[Introduction 1119](https://legistar.council.nyc.gov/x)-A, by");
  assert.equal(htmlToText(`<a ${href}>Click<br />here</a>`), "[Click here](https://legistar.council.nyc.gov/x)");
  const db = newDb();
  const post = { ...clone(POSTS[1]), content: { rendered: `<p>The <a ${href}>Int. <em>518</em>-A</a> vote</p>` } };
  await readPress(db, { ...site([post]), now: NOW });
  assert.equal(rows(await ask(db, { query: '"518-A"' })).length, 1);
});

test("an address never shows in an excerpt, even when the link's words have a bracket", async () => {
  const db = newDb();
  const html = '<p>of <a href="https://www.nytimes.com/a.html"><em>reasonably feel[ing] threatened or fear[ing] for&#8230;safety</em></a> here <a href="#_ftn1"><sup>[1]</sup></a>.</p>';
  await readPress(db, { ...site([{ ...clone(POSTS[1]), content: { rendered: html } }]), now: NOW });
  for (const args of [{}, { query: "threatened" }]) {
    assert.equal(rows(await ask(db, args))[0].excerpt, "of reasonably feel[ing] threatened or fear[ing] for…safety here [1].");
  }
  assert.deepEqual(rows(await ask(db, { query: "nytimes" })), []);
  assert.match(rows(await ask(db, { release: "551" })).text, /\]\(https:\/\/www\.nytimes\.com\/a\.html\)/);
});

test("a tag the Council left open does not swallow the words after it", async () => {
  const { db } = await loaded();
  assert.match(rows(await ask(db, { release: "9" })).text, /would allow users to:\n- track the status of their absentee application and ballot;\n- view/);
});

// ------------------------------------------------------------------ the tool

test("by month, newest first", async () => {
  const { db } = await loaded();
  const got = rows(await ask(db, { from: "2026-12-01", to: "2026-12-31" }));
  assert.deepEqual(got.map((r) => [r.id, r.date]), [[3460, "2026-12-21"], [3435, "2026-12-13"]]);
  assert.equal(got[0].title, "New York City Council to Hold Oversight Hearing Examining Safety in Subway System");
  assert.equal(got[0].link, "https://council.nyc.gov/press/2026/12/21/3460/");
  assert.deepEqual(rows(await ask(db, { from: "2026-12-13", to: "2026-12-13" })).map((r) => r.id), [3435], "both days count");
});

test("releases on one day come latest first, whatever their ids", async () => {
  const db = newDb();
  const on = (id, date) => ({ ...clone(POSTS[1]), id, date, link: `https://council.nyc.gov/press/${id}/` });
  await readPress(db, { ...site([on(1, "2026-12-10T09:00:00"), on(2, "2026-12-10T17:30:00"), on(3, "2026-12-10T12:00:00"), on(4, "2026-12-10T12:00:00")]), now: NOW });
  for (const args of [{}, { query: "garages" }, { from: "2026-12-10", to: "2026-12-10" }]) {
    assert.deepEqual(rows(await ask(db, args)).map((r) => r.id), [2, 4, 3, 1]);
  }
});

test("a release opens by its own link, with or without the last slash on either side", async () => {
  const db = newDb();
  const at = (id, link) => ({ ...clone(POSTS[1]), id, link });
  const links = { 1: "https://council.nyc.gov/press/2026/12/10/one", 2: "https://council.nyc.gov/press/2026/12/10/two/", 3: "https://council.nyc.gov/press/?p=3" };
  await readPress(db, { ...site(Object.entries(links).map(([id, l]) => at(Number(id), l))), now: NOW });
  for (const [id, link] of Object.entries(links)) assert.equal(rows(await ask(db, { release: link })).id, Number(id), link);
  assert.equal(rows(await ask(db, { release: `${links[1]}/` })).id, 1);
  assert.equal(rows(await ask(db, { release: links[2].slice(0, -1) })).id, 2);
});

test("only quotes, or a NUL character, never reach SQLite as a broken query", async () => {
  const { db } = await loaded();
  for (const query of ['""', '"   "', '"" ""', "\0", '"\0"']) {
    const res = await ask(db, { query });
    assert.ok(!res.isError, JSON.stringify(query));
    assert.deepEqual(rows(res), []);
    assert.match(res.content[1].text, /^No press release matches/);
  }
  assert.deepEqual(rows(await ask(db, { query: "Delivery\0Protection" })).map((r) => r.id), rows(await ask(db, { query: "Delivery Protection" })).map((r) => r.id));
  for (const tool of ["search_legislation", "search_events"]) {
    for (const query of ["a\0b", '"a\0b"', "\0"]) assert.ok(!(await localToolAnswer(tool, { query }, db, null)).isError, `${tool} ${JSON.stringify(query)}`);
  }
});

test("by words, in the title or the text, with or without accents", async () => {
  const { db } = await loaded();
  const [hit, ...more] = rows(await ask(db, { query: '"Delivery Protection Act" caban' }));
  assert.equal(hit.id, 3435);
  assert.equal(more.length, 0);
  assert.doesNotMatch(hit.excerpt, /https?:/);
  assert.deepEqual(rows(await ask(db, { query: "amazon", to: "2026-01-01" })), []);
});

test("one release in full, by id or link, with its bill links", async () => {
  const { db } = await loaded();
  for (const release of ["3435", 3435, "https://council.nyc.gov/press/2026/12/13/3435/", "http://www.council.nyc.gov/press/2026/12/13/3435?x=1"]) {
    const one = rows(await ask(db, { release }));
    assert.equal(one.id, 3435, String(release));
    assert.ok(one.text.includes("[Introduction 518-A](https://nyc.legistar.com/LegislationDetail.aspx?ID=7879110&GUID=BDDD32F1-1178-492D-80F2-205845356FD2)"));
    assert.ok(one.text.endsWith("###"));
    assert.doesNotMatch(one.text, /<\/?[a-z]|&[a-z#]+\d*;/i);
  }
  const image = await ask(db, { release: "1881" });
  assert.match(image.content[1].text, /This release has no text/);
});

test("no results, bad dates and mixed arguments each get a plain answer", async () => {
  const { db } = await loaded();
  const none = await ask(db, { query: "zebra spaceship" });
  assert.deepEqual(rows(none), []);
  assert.match(none.content[1].text, /^No press release matches\. This copy has 6 releases, dated \d{4}-\d{2}-\d{2} to 2026-12-21\./);
  for (const [args, says] of [
    [{ from: "2026-02-30" }, /from is not a real date/],
    [{ to: "December 2026" }, /to must be YYYY-MM-DD/],
    [{ from: "2026-12-31", to: "2026-12-01" }, /is after to/],
    [{ release: "99999" }, /No press release matches "99999"/],
    [{ release: "3435", query: "x" }, /release alone/],
    [{ query: " " }, /query is empty/],
    [{ words: "x" }, /does not accept 'words'/],
  ]) {
    const res = await ask(db, args);
    assert.equal(res.isError, true, JSON.stringify(args));
    assert.match(res.content[0].text, says);
  }
});

test("every answer says whose account it is, links the source and gives the date last read", async () => {
  const { db } = await loaded();
  for (const args of [{}, { release: "3435" }, { query: "zebra" }]) {
    const [first, second] = (await ask(db, args)).content.at(-1).text.split("\n");
    assert.match(first, /^BetaNYC modified this data: .* As of 2027-01-01T13:24:13\.000Z .* https:\/\/council\.nyc\.gov\/press\/$/);
    assert.equal(second, "This is the Council's own account, not independent reporting.");
  }
  const about = betanycTools({ db, hasLive: false, version: "0.0.0" }).call("about_data", { topic: "press" });
  assert.equal(about.structuredContent.sources[0].as_of, "2027-01-01T13:24:13.000Z");
});
