// The site build (nyc-council-mcp #112), offline, on the hand-made index in fixture.mjs, with a frozen clock.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { buildFixtureSite, htmlFiles, makeDb, NOW, STATE } from "./fixture.mjs";
import { build } from "../build.mjs";
import { siteSize, LIMIT_MB } from "../check-size.mjs";
import { billSlug, jumpKey, fmtDay, statusIntent, esc } from "../lib/render.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(HERE, "../..");
const { out, stats, tmp } = buildFixtureSite();
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const pages = htmlFiles(out);
const read = (rel) => fs.readFileSync(path.join(out, rel), "utf8");

test("a page for every bill and every meeting, plus the lists, About and 404", () => {
  assert.equal(stats.billPages, 4);
  assert.equal(stats.meetingPages, 4);
  for (const p of ["index.html", "404.html", "about/index.html", "meetings/index.html", "meetings/2024/index.html",
    "bills/index.html", "bills/2024/index.html", "bills/undated/index.html",
    "bills/int-0001-2024/index.html", "bills/res-0005-2024/index.html", "meeting/9001/index.html"]) {
    assert.ok(pages.includes(p), `missing ${p}`);
  }
});

test("two bills with one file number get two pages", () => {
  assert.ok(pages.includes("bills/t2024-0001-103/index.html"));
  assert.ok(pages.includes("bills/t2024-0001-104/index.html"));
});

test("every page has the one source box: unofficial, BetaNYC modified this copy, the commit, both dates, the official record", () => {
  for (const p of pages) {
    const h = read(p);
    const box = h.slice(h.indexOf('<aside class="source"'), h.indexOf("</aside>") + 8);
    const text = box.replace(/<[^>]+>/g, "").replace(/\n+/g, "\n").trim();
    assert.equal(text, [
      "Where this comes from",
      "Unofficial. BetaNYC modified this copy. It is built from jehiah/nyc_legislation@f9248f2f, a mirror of the Council's Legistar records. " +
        "We trim committee names and role titles, leave out rows with no ID, and shorten most dates to the day.",
      "Archive last updated: December 4, 2026, 7:02 p.m.",
      "This copy built: December 10, 2026, 4:30 a.m.",
      "Times are New York time.",
      "For the official record, use the Council's Legistar.",
    ].join("\n"), p);
    assert.match(box, /<strong>Unofficial\. BetaNYC modified this copy\.<\/strong>/, p);
    assert.match(box, /href="https:\/\/github\.com\/jehiah\/nyc_legislation\/commit\/f9248f2f"/, p);
    assert.match(box, /<time datetime="2026-12-05T00:02:53\.000Z">/, p);
    assert.match(box, /<time datetime="2026-12-10T09:30:17\.123Z">/, p);
    assert.match(box, /<a class="official" href="https:\/\/legistar\.council\.nyc\.gov\//, p);
    // One box, at the bottom: no separate "Unofficial" line any more (Noel, 2026-12-10).
    assert.doesNotMatch(h, /class="unofficial"/, p);
    assert.ok(h.indexOf('<aside class="source"') > h.indexOf("</main>"), p);
  }
});

test("a bill's official link is its own Legistar page; a meeting's is its own, or the calendar", () => {
  assert.match(read("bills/int-0001-2024/index.html"), /class="official" href="https:\/\/legistar\.council\.nyc\.gov\/gateway\.aspx\?M=L&amp;ID=101"/);
  assert.match(read("meeting/9001/index.html"), /class="official" href="https:\/\/legistar\.council\.nyc\.gov\/MeetingDetail\.aspx\?LEGID=9001/);
  // A link to any other host is never passed on.
  const m = read("meeting/9004/index.html");
  assert.doesNotMatch(m, /evil\.example/);
  assert.match(m, /class="official" href="https:\/\/legistar\.council\.nyc\.gov\/Calendar\.aspx"/);
});

test("never looks official: no State headers or footers, no State fonts, no NYSDS from a CDN", () => {
  const BANNED = ["nys-unavheader", "nys-unavfooter", "nys-globalheader", "nys-globalfooter", "Proxima", "D Sari", "Oswald",
    "nysds-fonts", "jsdelivr.net", "unpkg.com", "gc.zgo.at", "noindex"];
  for (const p of pages) {
    const h = read(p);
    for (const b of BANNED) assert.ok(!h.includes(b), `${p} has ${b}`);
    assert.match(h, /<title>[^<]* — NYC Council Record<\/title>/, p);
    assert.match(h, /alt="BetaNYC"/, p);
  }
  for (const f of ["site.css", "site.js", "search.js", "upcoming.js"]) {
    const s = fs.readFileSync(path.join(out, "assets", f), "utf8");
    for (const b of BANNED.slice(0, 7)) assert.ok(!s.includes(b), `${f} has ${b}`);
  }
});

test("NYSDS 1.24.0 is hosted here, unchanged (the hashes POPS and npm publish)", () => {
  const want = {
    "nysds.js": "t2zaMcCruTLvzciB3nf0YLNHsLohIE1rtK8zLGgCvcdDE08VnSWROrVD3mkwAtWX",
    "nysds-full.min.css": "VjNJK6IWtX2bFS5o7yTfMHay0LtaAf4U9iJaAlaw0opxCqGhcygWT1bCyLSXDGOj",
  };
  for (const [f, h] of Object.entries(want)) {
    const got = crypto.createHash("sha384").update(fs.readFileSync(path.join(out, "assets/nysds/1.24.0", f))).digest("base64");
    assert.equal(got, h, f);
  }
  for (const p of pages) {
    const h = read(p);
    assert.match(h, /assets\/nysds\/1\.24\.0\/nysds-full\.min\.css"/, p);
    assert.match(h, /assets\/nysds\/1\.24\.0\/nysds\.js"/, p);
    assert.match(h, /<nys-skipnav href="#main"><\/nys-skipnav>/, p);
    assert.match(h, /<main id="main" tabindex="-1"/, p);
  }
});

test("GoatCounter only through BetaNYC's own count script, copied unchanged", () => {
  const canonical = "/Volumes/Home_Remote/noneck_remote/Code/BetaNYC_AI_Workspace/team/engineering/goatcounter/betanyc-count.js";
  const ours = fs.readFileSync(path.join(out, "assets/betanyc-count.js"), "utf8");
  assert.match(ours, /Canonical copy: BetaNYC\/betanyc-ai-workspace, team\/engineering\/goatcounter\/betanyc-count\.js/);
  if (fs.existsSync(canonical)) assert.equal(ours, fs.readFileSync(canonical, "utf8"));
  for (const p of pages) assert.match(read(p), /assets\/betanyc-count\.js" defer><\/script>/, p);
});

test("one h1, headings never skip a level", () => {
  for (const p of pages) {
    const h = read(p);
    assert.equal((h.match(/<h1[\s>]/g) || []).length, 1, p);
    let last = 1;
    for (const m of h.matchAll(/<h([1-6])[\s>]/g)) {
      const n = Number(m[1]);
      assert.ok(n <= last + 1, `${p}: h${n} after h${last}`);
      last = n;
    }
  }
});

test("every relative link and asset resolves (404.html is served at the site root)", () => {
  for (const p of pages) {
    const h = read(p);
    for (const m of h.matchAll(/(?:href|src)="([^"#]*)(#[^"]*)?"/g)) {
      const u = m[1];
      if (!u || /^(https?:|mailto:)/.test(u)) continue;
      const from = p === "404.html" ? out : path.dirname(path.join(out, p));
      let target = u.startsWith("/") ? path.join(out, u) : path.resolve(from, u);
      if (u.endsWith("/") || u === "./") target = path.join(target, "index.html");
      assert.ok(fs.existsSync(target), `${p} links to ${u}, which is not there`);
    }
  }
});

test("text from the archive is escaped", () => {
  const h = read("bills/res-0005-2024/index.html");
  assert.ok(!h.includes("<script>alert(1)</script>"));
  assert.match(h, /Resolution &lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; calling on the State/);
  assert.equal(esc(`<a href="x">'&`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
});

test("a bill page: facts, history with meeting links, roll calls with counts, attachments, text", () => {
  const h = read("bills/int-0001-2024/index.html");
  assert.match(h, /<nys-badge intent="success" label="Enacted"><\/nys-badge>/);
  assert.match(h, /<dt>Status<\/dt><dd>Enacted<\/dd>/); // the status in words too, never color alone
  assert.match(h, /<a href="\.\.\/\.\.\/meeting\/9001\/">City Council<\/a>/);
  assert.match(h, /heading="March 25, 2024 · City Council · Approved by Council · Pass: 1 Affirmative, 1 Negative"/);
  assert.match(h, /heading="March 20, 2024 · Committee on Transportation · Approved by Committee · Pass: 1 Affirmative, 1 Absent"/);
  // roll calls in date order
  assert.ok(h.indexOf("March 20, 2024 · Committee") < h.indexOf("March 25, 2024 · City Council"));
  assert.match(h, /Committee Report/);
  assert.match(h, /<p>Section 1\. Bike lanes shall be protected\.<\/p>/);
  assert.match(h, /data-pagefind-filter="kind">Bill</);
  assert.match(h, /data-pagefind-filter="type">Introduction</);
  const empty = read("bills/res-0005-2024/index.html");
  assert.match(empty, /No roll-call votes in this copy/);
  assert.match(empty, /<nys-alert type="info" heading="No text in this copy">/);
});

test("meetings coming up start on the build day (New York), in time order; past ones are on the year pages", () => {
  const h = read("meetings/index.html");
  assert.ok(h.includes('data-day="2026-12-11"'));
  assert.ok(h.includes('data-day="2027-01-20"'));
  assert.ok(!h.includes('data-day="2026-12-09"'), "a meeting before the build day is not coming up");
  assert.ok(h.indexOf("2026-12-11") < h.indexOf("2027-01-20"));
  assert.match(read("meetings/2026/index.html"), /Committee on Finance/);
  const home = read("index.html");
  assert.match(home, /Committee on Health<\/a>, Friday, December 11, 2026, 10:00 AM/);
  assert.match(home, /Committee on Transportation<\/a>, Wednesday, January 20, 2027.*?<strong>\(Deferred\)<\/strong>/, "the next meetings by count, however far off, and a deferred one says so");
  assert.equal(home.match(/\(Deferred\)/g).length, 1);
});

test("a meeting page links its agenda items to bill pages", () => {
  const h = read("meeting/9002/index.html");
  assert.match(h, /<a href="\.\.\/\.\.\/bills\/res-0005-2024\/">Res 0005-2024<\/a>/);
});

test("bills.json, for the search box: every file number to its page", () => {
  const j = JSON.parse(fs.readFileSync(path.join(out, "bills.json"), "utf8"));
  assert.equal(j["int1-2024"], "bills/int-0001-2024/");
  assert.equal(j["res5-2024"], "bills/res-0005-2024/");
  assert.equal(jumpKey("Int 0001-2024"), "int1-2024");
  assert.equal(jumpKey("int. 1-2024"), "int1-2024");
  assert.equal(jumpKey("LU 78-2024"), "lu78-2024");
  // search.js has the same key function
  const js = fs.readFileSync(path.join(out, "assets/search.js"), "utf8");
  assert.ok(js.includes("/^([a-z]*)0*(\\d+)-(\\d{4})([a-z]?)$/"));
});

test("CNAME, robots.txt (public, indexable), .nojekyll, build stats; the database is never copied", () => {
  assert.equal(fs.readFileSync(path.join(out, "CNAME"), "utf8"), "council.beta.nyc\n");
  assert.equal(fs.readFileSync(path.join(out, "robots.txt"), "utf8"), "User-agent: *\nAllow: /\n");
  assert.ok(fs.existsSync(path.join(out, ".nojekyll")));
  assert.equal(stats.archive_commit, STATE.archive_commit);
  const all = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : all.push(p); } };
  walk(out);
  assert.ok(!all.some((f) => /\.(db|sqlite|sqlite3)(-wal|-shm)?$/.test(f)), "no database file in the site");
});

test("the build refuses to clear a folder it did not make", () => {
  const foreign = path.join(tmp, "foreign");
  fs.mkdirSync(foreign);
  fs.writeFileSync(path.join(foreign, "keep.txt"), "x");
  assert.throws(() => build({ db: path.join(tmp, "fixture.db"), out: foreign, log: () => {} }), /refusing to clear/);
  assert.ok(fs.existsSync(path.join(foreign, "keep.txt")));
});

test("the size check counts every file and has a 900 MB limit", () => {
  assert.equal(LIMIT_MB, 900);
  const s = siteSize(out);
  assert.ok(s.bytes > 0 && s.files > 20);
  const r = (args) => { try { execFileSync(process.execPath, [path.join(HERE, "../check-size.mjs"), out, ...args], { stdio: "pipe" }); return 0; } catch (e) { return e.status; } };
  assert.equal(r([]), 0);
  assert.equal(r(["--limit-mb", "0.001"]), 1);
});

test("small helpers", () => {
  assert.equal(billSlug("Int 0001-2024"), "int-0001-2024");
  assert.equal(billSlug("LU 0078-2024"), "lu-0078-2024");
  assert.equal(fmtDay("2024-02-08"), "February 8, 2024");
  assert.equal(fmtDay("2024-03-25T13:30:00"), "March 25, 2024");
  assert.equal(statusIntent("Enacted"), "success");
  assert.equal(statusIntent("Failed"), "danger");
  assert.equal(statusIntent("Committee"), "neutral");
  assert.equal(statusIntent("Disapproved"), "danger"); // #138: it contains "approved"
});

test("a bill filed at the end of a session shows a final action, never \"Passed\" (#137, matter 73049)", () => {
  const file = path.join(tmp, "filed.db"), dir = path.join(tmp, "filed-site");
  makeDb(file);
  const db = new Database(file);
  db.prepare("INSERT INTO bills (matter_id, file_number, title, status_name, intro_date, passed_date, source_json) VALUES (73049, 'Int 0481-2024', 'Affordable internet', 'Filed (End of Session)', '2024-02-28', '2025-12-31', '{}')").run();
  db.prepare("INSERT INTO matter_history (matter_id, event_item_id, action_name, action_date, body_name) VALUES (73049, 430057, 'Filed (End of Session)', '2025-12-31T16:33:00', 'City Council')").run();
  // matter 72178: approved in October, became law in November
  db.prepare("INSERT INTO bills (matter_id, file_number, title, status_name, intro_date, passed_date, source_json) VALUES (72178, 'Int 1122-2024', 'Two dates', 'Enacted', '2024-11-13', '2025-11-08', '{}')").run();
  db.prepare("INSERT INTO matter_history (matter_id, event_item_id, action_name, action_date, body_name) VALUES (72178, 430058, 'Approved by Council', '2025-10-09T13:30:00', 'City Council')").run();
  db.close();
  build({ db: file, out: dir, now: NOW, log: () => {} });
  const page = fs.readFileSync(path.join(dir, "bills/int-0481-2024/index.html"), "utf8");
  assert.doesNotMatch(page, /Passed/);
  assert.match(page, /<dt>Final action<\/dt><dd>December 31, 2025<\/dd>/);
  const law = fs.readFileSync(path.join(dir, "bills/int-1122-2024/index.html"), "utf8");
  assert.match(law, /<dt>Passed by the Council<\/dt><dd>October 9, 2025<\/dd>/);
  assert.match(law, /<dt>Final action<\/dt><dd>November 8, 2025<\/dd>/);
});

test("the site is not in the npm package, and the version guard does not watch site/", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO, "package.json"), "utf8"));
  assert.ok(!pkg.files.some((f) => f.startsWith("site")), "package.json files must not list site/");
  const packed = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: REPO, encoding: "utf8" }));
  assert.ok(!packed[0].files.some((f) => f.path.startsWith("site/")), "npm pack would ship site/");
  const ci = fs.readFileSync(path.join(REPO, ".github/workflows/ci.yml"), "utf8");
  const guard = /git diff --name-only "\$BASE_SHA\.\.\.HEAD" -- ([^\n]+)/.exec(ci);
  assert.ok(guard, "version guard's path list not found");
  assert.ok(!/\bsite\b/.test(guard[1]), "the version guard must not fire on site/-only changes");
});

test("home: the site name, the one-line intro, and one search box with one label, one hint and one button", () => {
  const h = read("index.html");
  assert.match(h, /<a class="crumb" href="\.\/">NYC Council Record<\/a>/);
  assert.match(h, /<img class="logo" [^>]*alt="BetaNYC"/);
  assert.match(h, /<title>Search Council records — NYC Council Record<\/title>/);
  assert.match(h, /<p class="lede">An unofficial copy of the Council's bills, votes and meetings, kept by BetaNYC\.<\/p>/);
  assert.equal(h.match(/<nys-textinput/g).length, 1);
  assert.match(h, /<nys-textinput id="q" name="q" type="search" label="Search bills and meetings" description="Words, a sponsor or committee, or a file number like Int 1234-2024">/);
  assert.equal(h.match(/<nys-button[^>]*type="submit"/g).length, 1);
  assert.match(h, /<nys-button class="go" type="submit" label="Search"/);
  assert.match(h, /<form class="search" role="search" action="bills\/" data-search>/);
  assert.match(h, /<nys-select id="f-kind" label="Show">/);
  assert.match(h, /<nys-select id="f-type" label="Type of bill">/);
  for (const gone of ["data-jump", "jump-input", "Go to a bill", "It works when the Council", "<h2 id=\"search-h\""]) assert.ok(!h.includes(gone), gone);
  assert.ok(!fs.readFileSync(path.join(out, "assets/site.js"), "utf8").includes("bills.json"), "the old jump code is gone");
});
