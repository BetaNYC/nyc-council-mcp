/**
 * City Council press releases (#147): the read, the plain text, and the queries.
 *
 * The press site's public WordPress API has every release. `nyc-council-mcp press` saves them all
 * in the local index once, then reads only what is new or changed. A user's question never calls
 * the site: the press_releases tool answers from the saved copy.
 */

import type Sqlite from "better-sqlite3";
import { buildFtsQuery } from "./db/queries.js";

export const PRESS_API = "https://council.nyc.gov/press/wp-json/wp/v2/posts";
export const PRESS_PAGE = "https://council.nyc.gov/press/";
const USER_AGENT = "BetaNYC-civic-data/1.0";
/** council.nyc.gov/robots.txt says Crawl-delay: 10 (checked 2027-01-01). */
const DELAY_MS = 10_000;
/** A daily read goes back this far before the last one, so a clock difference misses nothing. */
const OVERLAP_MS = 3 * 24 * 60 * 60 * 1000;

// Not in CREATE_TABLES: the server runs those on every open, and mcp.beta.nyc opens the index from a
// read-only folder, where making a missing table would stop it at start. Not in DROP_DATA_TABLES
// either: a rebuild of the bill index must not throw the releases away.
const CREATE_PRESS = `
CREATE TABLE IF NOT EXISTS press_releases (
  id        INTEGER PRIMARY KEY,
  date      TEXT NOT NULL,
  published TEXT NOT NULL,  -- the day and time, for the order of one day's releases
  modified  TEXT NOT NULL,
  title     TEXT NOT NULL,
  link      TEXT NOT NULL,
  text      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS press_releases_date ON press_releases (date);
CREATE VIRTUAL TABLE IF NOT EXISTS press_fts USING fts5(title, text, tokenize = 'porter unicode61');
`;

// ---------------------------------------------------------------------------
// HTML to plain text
// ---------------------------------------------------------------------------

const NAMED: Readonly<Record<string, string>> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", middot: "·", shy: "", zwnj: "",
  eacute: "é", aacute: "á", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", frac12: "½", sect: "§",
};

/** HTML entities as characters, in one pass, so "&amp;lt;" stays "&lt;". An unknown name is left as it is. */
function decode(s: string): string {
  return s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]\w*));/gi, (all, dec, hex, name) => {
    if (name) return NAMED[name] ?? all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

const ATTRS = `(?:"[^"]*"|'[^']*'|[^'"<>])*`;
const TAG = new RegExp(`</?[a-z]${ATTRS}>`, "gi");
/** A tag with no ">" before the next tag, as in "<ul <li>" (two releases have one). */
const UNCLOSED = new RegExp(`<(/?[a-z][a-z0-9]*)\\b${ATTRS}(?=<)`, "gi");
const LINK = new RegExp(`<a\\b(${ATTRS})>(.*?)</a>`, "gi");

/**
 * A release's HTML as plain text. Links stay as [words](address), so a link to a bill still works;
 * with addresses false they are only their words, which is what is searched and what an excerpt shows.
 * ponytail: regular expressions, not an HTML parser. WordPress writes this HTML, and its tags are
 * simple; use a parser if the Council's pages stop being so.
 */
export function htmlToText(html: string, base = PRESS_PAGE, addresses = true): string {
  const text = html
    .replace(/<!--.*?-->/gs, "")
    .replace(/<(script|style)\b.*?<\/\1>/gis, "")
    .replace(/\s+/g, " ")
    .replace(UNCLOSED, "<$1>")
    .replace(LINK, (_all, attrs: string, inner: string) => {
      const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
      if (!addresses) return inner;
      const words = inner.replace(/<br\b[^>]*>/gi, " ").replace(TAG, "").replace(/\s+/g, " ");
      const raw = decode(href?.[1] ?? href?.[2] ?? "").trim();
      if (!raw || !decode(words).trim()) return inner;
      let url: URL;
      try {
        url = new URL(raw, base);
      } catch {
        return inner;
      }
      if (!/^(https?|mailto):$/.test(url.protocol)) return inner;
      const address = url.href.replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/&/g, "&amp;");
      const [, before, label, after] = /^(\s*)(.*?)(\s*)$/.exec(words)!;
      return `${before}[${label}](${address})${after}`;
    })
    .replace(/<br\b[^>]*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/t[dh]>\s*(?=<t[dh]\b)/gi, " | ")
    .replace(/<\/?(tr|li)\b[^>]*>/gi, "\n")
    .replace(/<\/?(p|div|h[1-6]|ul|ol|table|blockquote|hr|figure|figcaption|section|iframe)\b[^>]*>/gi, "\n\n")
    .replace(TAG, "");
  return decode(text)
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n- \n+/g, "\n- ")
    .replace(/\n{2,}(?=- )/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ---------------------------------------------------------------------------
// The read
// ---------------------------------------------------------------------------

interface Release {
  id: number;
  date: string;
  modified: string;
  title: string;
  link: string;
  text: string;
}

/** A release as it is read: with its time, and its text without addresses, for the search. */
interface ReadRelease extends Release {
  published: string;
  words: string;
}

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;

/** One post as a release. Throws when a field is missing, so a changed API writes nothing. */
function toRelease(post: unknown): ReadRelease {
  const p = post as {
    id?: unknown; date?: unknown; modified?: unknown; link?: unknown;
    title?: { rendered?: unknown }; content?: { rendered?: unknown };
  } | null;
  const { id, date, modified, link } = p ?? {};
  const title = p?.title?.rendered;
  const html = p?.content?.rendered;
  if (
    !Number.isInteger(id) || typeof date !== "string" || !DATE_TIME.test(date) ||
    typeof modified !== "string" || !DATE_TIME.test(modified) ||
    typeof link !== "string" || !link.startsWith(PRESS_PAGE) || typeof title !== "string" || typeof html !== "string"
  ) {
    throw new Error(`The press site sent a release this tool cannot read (id ${String(id)}).`);
  }
  return {
    id: id as number, date: date.slice(0, 10), published: date, modified: modified.slice(0, 10), link,
    title: htmlToText(title), text: htmlToText(html, link), words: htmlToText(html, link, false),
  };
}

export interface PressReadOptions {
  full?: boolean;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: Date;
  log?: (line: string) => void;
}

/**
 * Bring the saved releases up to date. The first read takes every release; later ones take what
 * changed since the last read, then check the count against the site's own. When the two differ
 * (a release was taken down), everything is read again. One request at a time, 10 seconds apart.
 * Any answer but a 200 stops the read with no retry. Nothing is written until the whole read is
 * in, so a failed read leaves the old copy and its date alone.
 */
export async function readPress(db: Sqlite.Database, opts: PressReadOptions = {}) {
  const doFetch = opts.fetch ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? new Date();
  let requests = 0;

  async function get(params: Record<string, string>) {
    if (requests++ > 0) await sleep(DELAY_MS);
    const res = await doFetch(`${PRESS_API}?${new URLSearchParams(params)}`, {
      headers: { "User-Agent": USER_AGENT }, redirect: "manual", signal: AbortSignal.timeout(60_000),
    });
    if (res.status !== 200) throw new Error(`The press site answered HTTP ${res.status}, so the read stopped.`);
    const posts: unknown = await res.json();
    const count = (name: string) => {
      const v = res.headers.get(name) ?? "";
      if (!/^\d+$/.test(v)) throw new Error(`The press site did not say how many releases it has (${name}).`);
      return Number(v);
    };
    if (!Array.isArray(posts)) throw new Error("The press site did not send a list of releases.");
    return { posts, total: count("x-wp-total"), pages: count("x-wp-totalpages") };
  }

  /** Every page of one query. Sorted by id, so a release added during the read lands at the end. */
  async function getAll(params: Record<string, string>): Promise<ReadRelease[]> {
    const byId = new Map<number, ReadRelease>();
    let total = 0;
    for (let page = 1, pages = 1; page <= pages; page++) {
      const got = await get({
        per_page: "100", page: String(page), orderby: "id", order: "asc",
        _fields: "id,date,modified,link,title,content", ...params,
      });
      ({ total, pages } = got);
      for (const post of got.posts) {
        const r = toRelease(post);
        byId.set(r.id, r);
      }
      opts.log?.(`Press releases: page ${page} of ${pages}`);
    }
    if (byId.size !== total) throw new Error(`The press site said ${total} releases but sent ${byId.size}, so the read was not saved.`);
    return [...byId.values()];
  }

  const last = pressState(db);
  const stored = new Set(last ? (db.prepare("SELECT id FROM press_releases").pluck().all() as number[]) : []);
  let full = opts.full === true || !last;
  let releases: ReadRelease[] = [];
  if (last && !full) {
    const since = new Date(new Date(last.readAt).getTime() - OVERLAP_MS).toISOString().slice(0, 19);
    releases = await getAll({ modified_after: since });
    const { total } = await get({ per_page: "1", _fields: "id" });
    if (new Set([...stored, ...releases.map((r) => r.id)]).size !== total) {
      opts.log?.(`The press site has ${total} releases, which does not match this copy. Reading all of them again.`);
      full = true;
    }
  }
  if (full) {
    releases = await getAll({});
    // A site that lost its releases must not empty this copy.
    if (releases.length === 0 || releases.length < stored.size * 0.9) {
      throw new Error(`The press site has only ${releases.length} releases and this copy has ${stored.size}, so the read was not saved.`);
    }
  }

  db.exec(CREATE_PRESS);
  const put = db.prepare("INSERT OR REPLACE INTO press_releases (id, date, published, modified, title, link, text) VALUES (@id, @date, @published, @modified, @title, @link, @text)");
  const drop = db.prepare("DELETE FROM press_fts WHERE rowid = ?");
  const index = db.prepare("INSERT INTO press_fts (rowid, title, text) VALUES (?, ?, ?)");
  db.transaction(() => {
    if (full) db.exec("DELETE FROM press_releases; DELETE FROM press_fts;");
    for (const r of releases) {
      put.run(r);
      drop.run(r.id);
      index.run(r.id, r.title, r.words);
    }
    db.prepare("INSERT OR REPLACE INTO index_state (key, value) VALUES ('press_read_at', ?)").run(now.toISOString());
  })();
  const held = db.prepare("SELECT COUNT(*) FROM press_releases").pluck().get() as number;
  return { full, read: releases.length, added: releases.filter((r) => !stored.has(r.id)).length, held, requests };
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/** What this copy holds and when it was last read, or null when no release was ever saved. */
export function pressState(db: Sqlite.Database): { readAt: string; held: number; first: string; last: string } | null {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'press_releases'").get()) return null;
  const readAt = db.prepare("SELECT value FROM index_state WHERE key = 'press_read_at'").pluck().get() as string | undefined;
  const row = db.prepare("SELECT COUNT(*) AS held, MIN(date) AS first, MAX(date) AS last FROM press_releases").get() as { held: number; first: string; last: string };
  return readAt && row.held > 0 ? { readAt, ...row } : null;
}

/** Releases newest first, by words and dates. Every filter is optional. */
export function searchPress(db: Sqlite.Database, opts: { query?: string; from?: string; to?: string; limit: number }) {
  const where = ["r.date BETWEEN ? AND ?"];
  const params: (string | number)[] = [opts.from ?? "0000", opts.to ?? "9999"];
  if (opts.query !== undefined) {
    const ftsQuery = buildFtsQuery(opts.query);
    if (!ftsQuery) return []; // only quotes: no word to look for
    where.push("press_fts MATCH ?");
    params.push(ftsQuery);
  }
  const excerpt = opts.query ? "snippet(press_fts, 1, '', '', '…', 40)" : "substr(press_fts.text, 1, 240)";
  return db
    .prepare(
      `SELECT r.id, r.date, r.title, r.link, ${excerpt} AS excerpt
       FROM press_releases r JOIN press_fts ON press_fts.rowid = r.id
       WHERE ${where.join(" AND ")} ORDER BY r.published DESC, r.id DESC LIMIT ?`
    )
    .all(...params, opts.limit);
}

/** One release in full, by its id or its link (with or without the last slash), or null. */
export function getPress(db: Sqlite.Database, release: string): Release | null {
  const key = release.trim();
  const columns = "SELECT id, date, modified, title, link, text FROM press_releases WHERE";
  const row = /^\d+$/.test(key)
    ? db.prepare(`${columns} id = ?`).get(Number(key))
    : db
        .prepare(`${columns} link = ? OR rtrim(link, '/') = ? COLLATE NOCASE`)
        .get(key, key.replace(/^(https?:\/\/)?(www\.)?/i, "https://").replace(/[?#].*$/, "").replace(/\/+$/, ""));
  return (row as Release | undefined) ?? null;
}
