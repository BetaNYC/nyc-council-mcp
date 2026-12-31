#!/usr/bin/env node
// Build NYC Council Record, BetaNYC's copy of Council records (issue #112): static pages from the local index.
//
//   node site/build.mjs --db <legistar.db> --out <folder> [--now <ISO time>]
//
// Reads the SQLite index built by `nyc-council-mcp index` (read-only) and writes one page per bill
// and per meeting, the lists, the About and 404 pages, the jump-box file (bills.json), CNAME and
// robots.txt. It never copies the database into the site. Pagefind runs after it (package.json).
// --now freezes the clock (tests); otherwise the build time is now.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { passedDate } from "../dist/db/queries.js"; // run `npm run build` at the repo root first
import { checkLegistar, notChecked } from "./lib/legistar-check.mjs";
import {
  OFFICIAL, aboutPage, billPage, billSlug, billsIndexPage, billsYearPage, homePage, jumpKey,
  meetingPage, meetingsYearPage, notFoundPage, nyDay, sourceFacts, upcomingPage,
} from "./lib/render.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOME_MEETINGS = 10;

export const CNAME = "council.beta.nyc";

function legistarBillUrl(matterId) {
  // The same link the MCP gives (src/legistar.ts legistarUrl): gateway.aspx takes the API's matter id.
  return `https://legistar.council.nyc.gov/gateway.aspx?M=L&ID=${matterId}`;
}

function meetingOfficial(sourceJson) {
  try {
    const u = JSON.parse(sourceJson).InSiteURL;
    if (typeof u === "string" && /^https:\/\/legistar\.council\.nyc\.gov\//.test(u)) return { label: "This meeting on NYC Council Legistar", url: u };
  } catch { /* fall through */ }
  return OFFICIAL.calendar;
}

/** Write a page at out/<rel>/index.html (rel "" is the home page). */
function writePage(out, rel, html) {
  const dir = path.join(out, rel);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), html);
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
}

/**
 * legistar: what Legistar's API did when this copy was made (checkLegistar in lib/legistar-check.mjs).
 * Left out, the pages and build-stats.json say it was not checked.
 */
export function build({ db: dbPath, out, now = new Date(), log = console.log, legistar = notChecked() }) {
  if (!dbPath || !out) throw new Error("build: --db and --out are required");
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    if (fs.existsSync(out)) {
      // Never clear a folder this script did not make.
      if (fs.readdirSync(out).length && !fs.existsSync(path.join(out, ".council-site"))) {
        throw new Error(`build: ${out} is not empty and was not made by this build; refusing to clear it`);
      }
      fs.rmSync(out, { recursive: true, force: true });
    }
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, ".council-site"), "made by site/build.mjs\n");

    const state = Object.fromEntries(db.prepare("SELECT key, value FROM index_state").all().map((r) => [r.key, r.value]));
    const facts = { ...sourceFacts(state), legistar };
    const today = nyDay(now);

    // ---- slugs: one path per bill; file numbers that repeat get the matter id
    const billRows = db.prepare("SELECT matter_id, file_number, title, type_name, status_name, intro_date FROM bills ORDER BY intro_date DESC, file_number DESC").all();
    const seen = new Map();
    for (const b of billRows) seen.set(billSlug(b.file_number), (seen.get(billSlug(b.file_number)) || 0) + 1);
    const billPath = new Map();
    for (const b of billRows) {
      const s = billSlug(b.file_number);
      billPath.set(b.matter_id, `bills/${seen.get(s) > 1 ? `${s}-${b.matter_id}` : s}/`);
    }

    // ---- events
    const events = db.prepare("SELECT event_id, date, time, body_name, location, agenda_status, source_json FROM events ORDER BY date DESC, time").all();
    const eventPath = new Map(events.map((e) => [e.event_id, `meeting/${e.event_id}/`]));

    // ---- bulk lookups
    const history = new Map();
    for (const h of db.prepare("SELECT matter_id, event_item_id, action_name, action_date, body_name, event_id, passed_flag FROM matter_history ORDER BY matter_id, action_date, event_item_id").iterate()) {
      if (!history.has(h.matter_id)) history.set(h.matter_id, []);
      history.get(h.matter_id).push(h);
    }
    const votes = new Map();
    let voteCount = 0;
    for (const v of db.prepare("SELECT matter_id, event_item_id, person_name, vote_value FROM votes WHERE matter_id IS NOT NULL").iterate()) {
      voteCount++;
      if (!votes.has(v.matter_id)) votes.set(v.matter_id, new Map());
      const m = votes.get(v.matter_id);
      if (!m.has(v.event_item_id)) m.set(v.event_item_id, []);
      m.get(v.event_item_id).push(v);
    }
    const attachments = new Map();
    for (const a of db.prepare("SELECT matter_id, name, link FROM matter_attachments WHERE link LIKE 'http%' ORDER BY matter_id, sort, attachment_id").iterate()) {
      if (!attachments.has(a.matter_id)) attachments.set(a.matter_id, []);
      attachments.get(a.matter_id).push(a);
    }
    const items = new Map();
    for (const it of db.prepare("SELECT event_id, matter_id, file_number, title, action_name FROM event_items ORDER BY event_id, event_item_id").iterate()) {
      if (!items.has(it.event_id)) items.set(it.event_id, []);
      items.get(it.event_id).push(it);
    }

    // ---- bill pages
    let billPages = 0;
    const billQ = db.prepare(`SELECT matter_id, file_number, title, type_name, status_name, body_name, intro_date,
      ${passedDate("bills.matter_id")} AS passed_date, NULLIF(passed_date, '0001-01-01') AS final_action_date,
      enact_date, sponsor_names, text, summary, version, local_law FROM bills`);
    for (const b of billQ.iterate()) {
      const rel = billPath.get(b.matter_id);
      const root = "../../";
      const hist = (history.get(b.matter_id) || []).map((h) => ({ ...h, meetingHref: eventPath.has(h.event_id) ? root + eventPath.get(h.event_id) : null }));
      const byItem = new Map(hist.filter((h) => h.event_item_id != null).map((h) => [h.event_item_id, h]));
      const rc = [...(votes.get(b.matter_id) || new Map()).entries()]
        .map(([itemId, vs]) => ({ action: byItem.get(itemId) || null, votes: vs }))
        .sort((x, y) => String(x.action?.action_date || "").localeCompare(String(y.action?.action_date || "")));
      writePage(out, rel, billPage({
        b, history: hist, rollCalls: rc, attachments: attachments.get(b.matter_id) || [], root, facts,
        official: { label: `${b.file_number} on NYC Council Legistar`, url: legistarBillUrl(b.matter_id) },
      }));
      billPages++;
    }

    // ---- meeting pages
    for (const ev of events) {
      const root = "../../";
      const its = (items.get(ev.event_id) || []).map((it) => ({ ...it, billHref: billPath.has(it.matter_id) ? root + billPath.get(it.matter_id) : null }));
      writePage(out, eventPath.get(ev.event_id), meetingPage({ ev, items: its, root, facts, official: meetingOfficial(ev.source_json) }));
    }

    // ---- lists
    const years = [...new Set(events.map((e) => e.date.slice(0, 4)))].sort().reverse();
    const upcoming = events.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date) || timeKey(a.time) - timeKey(b.time));
    writePage(out, "meetings", upcomingPage({ events: upcoming.map((e) => ({ ...e, href: "../" + eventPath.get(e.event_id) })), root: "../", facts, years }));
    for (const y of years) {
      const evs = events.filter((e) => e.date.startsWith(y));
      writePage(out, `meetings/${y}`, meetingsYearPage({ year: y, events: evs.map((e) => ({ ...e, href: "../../" + eventPath.get(e.event_id) })), root: "../../", facts }));
    }
    const byYear = new Map();
    for (const b of billRows) {
      const y = /^\d{4}/.test(b.intro_date || "") ? b.intro_date.slice(0, 4) : "undated";
      if (!byYear.has(y)) byYear.set(y, []);
      byYear.get(y).push(b);
    }
    const billYears = [...byYear.keys()].sort((a, b) => (a === "undated" ? 1 : b === "undated" ? -1 : b.localeCompare(a)));
    writePage(out, "bills", billsIndexPage({ years: billYears.map((y) => [y, byYear.get(y).length]), root: "../", facts }));
    for (const y of billYears) {
      writePage(out, `bills/${y}`, billsYearPage({ year: y, bills: byYear.get(y).map((b) => ({ ...b, href: "../../" + billPath.get(b.matter_id) })), root: "../../", facts }));
    }

    const counts = {
      bills: billRows.length,
      events: events.length,
      votes: voteCount,
      history: [...history.values()].reduce((n, h) => n + h.length, 0),
    };
    // By count, not by days: a week-long window is nearly empty after a holiday.
    const next = upcoming.slice(0, HOME_MEETINGS).map((e) => ({ ...e, href: eventPath.get(e.event_id) }));
    writePage(out, "", homePage({ root: "", facts, counts, next }));
    writePage(out, "about", aboutPage({ root: "../", facts, counts }));
    fs.writeFileSync(path.join(out, "404.html"), notFoundPage({ facts }));

    // ---- the jump box's lookup: file number key → path
    const jump = {};
    for (const b of billRows) {
      const k = jumpKey(b.file_number);
      if (!(k in jump)) jump[k] = billPath.get(b.matter_id);
    }
    fs.writeFileSync(path.join(out, "bills.json"), JSON.stringify(jump));
    fs.writeFileSync(path.join(out, "CNAME"), CNAME + "\n");
    fs.writeFileSync(path.join(out, "robots.txt"), "User-agent: *\nAllow: /\n");
    fs.writeFileSync(path.join(out, ".nojekyll"), "");
    copyDir(path.join(HERE, "assets"), path.join(out, "assets"));

    // ---- parity: one page per bill and per meeting in the index
    const dbBills = db.prepare("SELECT count(*) n FROM bills").get().n;
    const dbEvents = db.prepare("SELECT count(*) n FROM events").get().n;
    if (billPages !== dbBills || events.length !== dbEvents) {
      throw new Error(`parity: ${billPages} bill pages for ${dbBills} bills, ${events.length} meeting pages for ${dbEvents} meetings`);
    }
    const stats = { ...counts, billPages, meetingPages: events.length, archive_commit: facts.commit, archive_commit_date: facts.commitIso, built: facts.builtIso, legistar };
    fs.writeFileSync(path.join(out, "build-stats.json"), JSON.stringify(stats, null, 1) + "\n");
    log(`built ${billPages} bill pages and ${events.length} meeting pages into ${out}`);
    return stats;
  } finally {
    db.close();
  }
}

/** "1:30 PM" → minutes after midnight, for ordering one day's meetings. Unknown times go last. */
function timeKey(t) {
  const m = /^(\d{1,2}):(\d{2})\s*([AP])M$/i.exec(String(t || "").trim());
  if (!m) return 24 * 60;
  return ((+m[1] % 12) + (m[3].toUpperCase() === "P" ? 12 : 0)) * 60 + +m[2];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const get = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const now = get("--now") ? new Date(get("--now")) : new Date();
  try {
    // One GET to Legistar's API, no token (lib/legistar-check.mjs). --no-legistar-check skips it.
    const legistar = args.includes("--no-legistar-check") ? notChecked() : await checkLegistar();
    console.log(`Legistar API: ${legistar.status} (${legistar.reason})`);
    build({ db: get("--db") || process.env.LEGISTAR_DB_PATH, out: get("--out") || path.join(HERE, "dist"), now, legistar });
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
