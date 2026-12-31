/**
 * Archive walker and SQLite indexer.
 * Adapted from WillHsiaoNYC/legistar-mcp bulk.py and build.py.
 *
 * Walks jehiah/nyc_legislation archive directories:
 *   introduction/{year}/*.json  → bills (Introductions)
 *   resolution/{year}/*.json    → bills (Resolutions)
 *   land_use/{year}/*.json      → bills (Land Use Applications)
 *   events/{year}/*.json        → events + event_items + votes
 *   people/*.json               → people + sponsors
 *
 * Supports incremental (default) and full rebuild modes.
 */

import Sqlite from "better-sqlite3";
import { existsSync, readFileSync, readdirSync, statSync } from "fs";
import { join, basename } from "path";
import { execFileSync } from "child_process";
import { classifyBody, roleOf } from "../roles.js";

/** A body name as the index stores it: trimmed, and null when empty (#118: Legistar sends
 * "Committee on Cultural Affairs, Libraries and International Intergroup Organizations "). */
export function bodyName(name: string | null | undefined): string | null {
  return name?.trim() || null;
}
import {
  CREATE_TABLES,
  DROP_DATA_TABLES,
  CREATE_V6_INDEXES,
  SCHEMA_VERSION,
  SET_SCHEMA_VERSION,
  GET_SCHEMA_VERSION,
  SET_ARCHIVE_ROOT,
  SET_LAST_INDEXED,
  GET_LAST_INDEXED,
  GET_INDEXED_SOURCES,
  SET_INDEXED_SOURCES,
} from "./schema.js";

// ---------------------------------------------------------------------------
// Types matching jehiah/nyc_legislation JSON shape
// ---------------------------------------------------------------------------

// One member's entry in a roll call, from a matter's History[].Votes[].
// Field shape verified 2026-07-24 against resolution/2026/0540.json:
//   {ID, Slug, FullName, VoteID, Vote, Result, Sort}
// ID is the person_id (7814 = Linda Lee). VoteID is a VALUE id (15 = Affirmative),
// NOT a row id. Vote is the value string used for tallies/attendance.
interface MatterVoteJson {
  ID?: number;         // person_id
  Slug?: string;
  FullName?: string;
  VoteID?: number;     // value-id (15 = Affirmative) — not a unique row id
  Vote?: string;       // "Affirmative" | "Negative" | "Absent" | … (see CONTEXT.md)
  Result?: number;
  Sort?: number;
}

// One action in a matter's History[]. Verified 2026-07-24 against
// resolution/2026/0540.json: ID is the EventItemId the live /eventitems/{ID}/votes
// endpoint uses (History record 440128 == that endpoint's id). PassedFlag/
// PassedFlagName are present only on outcome actions (a committee/Council
// approval), absent on procedural ones (hearing, introduce). Votes is present on
// roll-call actions only (~80% of Land Use matters, ~18% of Introductions).
interface MatterHistoryJson {
  ID?: number;              // event_item_id
  Action?: string;
  Date?: string;
  BodyName?: string;
  EventID?: number;
  PassedFlag?: number;
  PassedFlagName?: string;  // 'Pass' | 'Fail' | absent
  Votes?: MatterVoteJson[];
}

// jehiah/nyc_legislation archive uses plain field names (no Matter/Event/Person prefix)
interface MatterJson {
  ID?: number;
  File?: string;
  Name?: string;
  Title?: string;
  TypeName?: string;
  StatusName?: string;
  BodyName?: string;
  IntroDate?: string | null;
  PassedDate?: string | null;
  EnactmentDate?: string | null;
  Summary?: string | null;
  Attachments?: Array<{
    ID?: number;
    Name?: string | null;
    Link?: string | null;
    Sort?: number | null;
    LastModified?: string | null;
  }> | null;
  Sponsors?: Array<{
    ID?: number;
    FullName?: string;
    Slug?: string;
  }>;
  History?: MatterHistoryJson[];
}

interface EventJson {
  ID?: number;
  // New York local time with its offset, e.g. "2026-11-19T13:30:00-05:00". The
  // archive writes no separate Time field; archiveEventTime reads the time here.
  Date?: string;
  Time?: string;
  BodyName?: string;
  Location?: string;
  AgendaStatusName?: string;
  // Archive uses "Items" not "EventItems". Agenda items carry matter linkage
  // (MatterID/MatterFile/ActionName); purely procedural items (Roll Call,
  // Invocation, Adoption of Minutes) legitimately omit them. Votes are NOT in
  // event items — they live in matter-file History[] (issue #30), so there is
  // no Votes field here.
  Items?: Array<{
    ID?: number;
    Title?: string | null;
    MatterID?: number | null;
    MatterFile?: string | null;
    ActionName?: string | null;
  }>;
}

interface PersonJson {
  ID?: number;
  FullName?: string;
  FirstName?: string;
  LastName?: string;
  IsActive?: boolean | number;
  OfficeRecords?: Array<{
    ID?: number;
    BodyID?: number;
    BodyName?: string | null;
    Title?: string | null;
    MemberType?: string | null;
    Start?: string | null;
    End?: string | null;
  }> | null;
}

// ---------------------------------------------------------------------------
// Index statistics returned to caller
// ---------------------------------------------------------------------------

export interface IndexStats {
  bills: number;
  events: number;
  people: number;
  votes: number;
  matterHistory: number;
  skipped: number;
  errors: number;
}

// ---------------------------------------------------------------------------
// Open / initialise database
// ---------------------------------------------------------------------------

export function openDatabase(dbPath: string): Sqlite.Database {
  const db = new Sqlite(dbPath);
  db.exec(CREATE_TABLES);
  // schema_version is intentionally NOT stamped here. It records the schema
  // version the DATA was indexed under, so it is written only at the end of a
  // successful buildIndex — never on a bare open (the server opens this DB
  // read-only for queries). Stamping on open would clobber the stored value
  // before buildIndex can compare it, defeating the schema-change full-rebuild
  // trigger that lets a future SCHEMA_VERSION bump (#30) self-repair the corpus.
  return db;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function safeRead(filePath: string): string | null {
  try {
    return readFileSync(filePath, "utf8");
  } catch {
    return null;
  }
}

function safeParse<T>(json: string): T | null {
  try {
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

function isoDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  // Legistar dates arrive as "2024-01-15T00:00:00" or "2024-01-15". The archive writes
  // "0001-01-01T00:00:00Z" (Go's zero time) where Legistar has no date, e.g. the passed date
  // of a bill still in committee: that is no date, so null (bench, 2026-12-23).
  const day = raw.slice(0, 10);
  return day && !day.startsWith("0001-") ? day : null;
}

/**
 * A meeting's start time, in Legistar's own EventTime shape ("1:30 PM"), from an
 * archive event file. The archive has no Time field: it folds the time into Date,
 * as New York local time with its offset ("2026-11-19T13:30:00-05:00"). The clock
 * digits are read as written and never converted, so the time stays New York
 * local. A date with any offset other than -05:00 or -04:00 gives null. A Time
 * field, if the archive ever adds one, wins. Midnight and anything
 * unreadable give null ("time not listed"), never a guessed time.
 */
export function archiveEventTime(event: { Date?: string | null; Time?: string | null }): string | null {
  if (typeof event.Time === "string" && event.Time.trim() !== "") return event.Time.trim();
  // Only the two New York offsets are trusted: EST (-05:00) and EDT (-04:00).
  // Any other offset, or none, means the clock may not be New York time.
  const m = /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(-0[45]:00)$/.exec(event.Date ?? "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59 || (h === 0 && min === 0)) return null;
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

// Matter-type subdirectories in the jehiah/nyc_legislation archive. Each holds
// individual matter JSON files with an identical shape (ID/File/Title/TypeName/
// Sponsors/…), so all are indexed into the `bills` table. Verified 2026-07-07
// against a local archive clone:
//   introduction/{year}/*.json  → TypeName "Introduction"        (~12,900 files)
//   resolution/{year}/*.json    → TypeName "Resolution"          (~6,000 files)
//   land_use/{year}/*.json      → TypeName "Land Use Application" (~2,500 files)
// Previously only `introduction` was walked, so every Resolution and Land Use
// matter (~40% of all matters) was silently absent from the local index even
// though the README advertised "all bills and resolutions". Full-text search
// for text that appears only in resolutions (e.g. "designation", "budget")
// therefore returned nothing.
//
// The archive's `resubmit/{year}.json` files are intentionally excluded: they
// are not matters but a {"Resubmitted":[{"FromFile","ToFile"}]} cross-session
// mapping. `events/`, `people/`, and `scripts/` are handled elsewhere or not
// at all. A directory that does not exist yields no files (archiveJsonFiles returns
// []), so this list is safe to extend and forward-compatible.
const MATTER_DIRS = ["introduction", "resolution", "land_use"];

// A stable, order-independent fingerprint of the matter trees walked above,
// persisted after each successful index. On the next run, if this differs from
// the stored value — including the absent case, which is exactly today's live
// corpus (built before this tracking existed) — buildIndex forces a full
// rebuild so pre-existing files an incremental mtime cutoff would skip get
// picked up (issue #32).
const CURRENT_SOURCE_SET = [...MATTER_DIRS].sort().join(",");

// ---------------------------------------------------------------------------
// Archive file discovery (cross-platform)
// ---------------------------------------------------------------------------
//
// A plain directory walk, no glob library (#36, replacing fast-glob). Paths are
// built with path.join from real directory entries, so nothing is ever parsed
// as a pattern: the Windows backslash bug (#12) and archive paths containing
// glob syntax such as "(x86)" or "[...]" cannot happen. Manual recursion rather
// than readdirSync({ recursive: true }), written when this package still
// supported Node 18 (before 18.17 it lacked the option). Sorted, so the walk order is the same everywhere.
export function archiveJsonFiles(archiveRoot: string, dir: string, recursive: boolean): string[] {
  const out: string[] = [];
  const walk = (abs: string) => {
    let entries;
    try {
      entries = readdirSync(abs, { withFileTypes: true });
    } catch {
      return; // a missing directory yields no files
    }
    for (const e of entries) {
      const child = join(abs, e.name);
      if (e.isDirectory()) {
        if (recursive) walk(child);
      } else if (e.isFile() && e.name.endsWith(".json")) {
        out.push(child);
      }
    }
  };
  walk(join(archiveRoot, dir));
  return out.sort();
}

export interface ArchiveFiles {
  people: string[];
  matters: string[];
  events: string[];
}

// Walk the archive once, up front, before the database is touched. Fails loud
// rather than building a silently empty index: zero matching files across the
// whole archive throws (a full rebuild would otherwise drop every table and
// repopulate nothing), and a source directory that exists but matches no
// files is reported on stderr.
export function listArchiveFiles(archiveRoot: string): ArchiveFiles {
  const sources: Array<{ dir: string; pattern: string; recursive: boolean }> = [
    { dir: "people", pattern: "people/*.json", recursive: false },
    ...MATTER_DIRS.map((dir) => ({ dir, pattern: `${dir}/**/*.json`, recursive: true })),
    { dir: "events", pattern: "events/**/*.json", recursive: true },
  ];
  const found = new Map<string, string[]>();
  for (const { dir, pattern, recursive } of sources) {
    const files = archiveJsonFiles(archiveRoot, dir, recursive);
    found.set(dir, files);
    if (files.length === 0 && existsSync(join(archiveRoot, dir))) {
      console.error(`Warning: ${join(archiveRoot, dir)} exists but no files matched ${pattern}`);
    }
  }
  const files: ArchiveFiles = {
    people: found.get("people") ?? [],
    matters: MATTER_DIRS.flatMap((dir) => found.get(dir) ?? []),
    events: found.get("events") ?? [],
  };
  if (files.people.length + files.matters.length + files.events.length === 0) {
    throw new Error(
      `No archive JSON files found under ${archiveRoot} ` +
        `(looked for ${sources.map((s) => s.pattern).join(", ")}). ` +
        "Is this a clone of https://github.com/jehiah/nyc_legislation? The index was not modified."
    );
  }
  return files;
}

// ---------------------------------------------------------------------------
// Index bills / resolutions / land use (MATTER_DIRS/{year}/*.json)
// ---------------------------------------------------------------------------

function indexBills(
  db: Sqlite.Database,
  files: string[],
  since: Date | null,
  stats: IndexStats
): void {
  const upsert = db.prepare(`
    INSERT INTO bills
      (matter_id, file_number, title, type_name, status_name, body_name,
       intro_date, passed_date, enact_date, sponsor_names, source_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (matter_id) DO UPDATE SET
      file_number   = excluded.file_number,
      title         = excluded.title,
      type_name     = excluded.type_name,
      status_name   = excluded.status_name,
      body_name     = excluded.body_name,
      intro_date    = excluded.intro_date,
      passed_date   = excluded.passed_date,
      enact_date    = excluded.enact_date,
      sponsor_names = excluded.sponsor_names,
      source_json   = excluded.source_json
  `);

  const upsertSponsor = db.prepare(`
    INSERT OR IGNORE INTO sponsors (matter_id, person_id, is_primary) VALUES (?, ?, ?)
  `);

  // History[] → matter_history (timeline) + votes (roll calls). Delete-then-insert
  // per matter (below) keeps re-indexing idempotent; INSERT OR REPLACE guards the
  // rest (a roll call re-read within one run, a null-id history row).
  const insertHistory = db.prepare(`
    INSERT OR REPLACE INTO matter_history
      (matter_id, event_item_id, action_name, action_date, body_name, event_id, passed_flag)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertVote = db.prepare(`
    INSERT OR REPLACE INTO votes
      (event_item_id, person_id, person_name, vote_value, matter_id)
    VALUES (?, ?, ?, ?, ?)
  `);
  const deleteHistory = db.prepare(`DELETE FROM matter_history WHERE matter_id = ?`);
  const deleteAttachments = db.prepare(`DELETE FROM matter_attachments WHERE matter_id = ?`);
  const insertAttachment = db.prepare(`
    INSERT OR REPLACE INTO matter_attachments
      (matter_id, attachment_id, name, link, sort, last_modified)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const deleteVotes = db.prepare(`DELETE FROM votes WHERE matter_id = ?`);

  const insertBillBatch = db.transaction((files: string[]) => {
    for (const filePath of files) {
      if (since) {
        try {
          const mtime = statSync(filePath).mtime;
          if (mtime <= since) {
            stats.skipped++;
            continue;
          }
        } catch {
          // Stat failed; process anyway
        }
      }

      const raw = safeRead(filePath);
      if (!raw) {
        stats.errors++;
        continue;
      }

      const matter = safeParse<MatterJson>(raw);
      if (!matter || !matter.ID) {
        stats.errors++;
        continue;
      }

      try {
        // Build sponsor names string from Sponsors array (archive has no flat SponsorNames field)
        const sponsorNames = Array.isArray(matter.Sponsors)
          ? matter.Sponsors.map((s) => s.FullName ?? "").filter(Boolean).join(", ") || null
          : null;

        upsert.run(
          matter.ID,
          matter.File ?? basename(filePath, ".json"),
          matter.Title || matter.Name || "",
          matter.TypeName ?? null,
          matter.StatusName ?? null,
          bodyName(matter.BodyName),
          isoDate(matter.IntroDate),
          isoDate(matter.PassedDate),
          isoDate(matter.EnactmentDate),
          sponsorNames,
          raw
        );

        // Index inline sponsors if present
        if (Array.isArray(matter.Sponsors)) {
          for (let i = 0; i < matter.Sponsors.length; i++) {
            const sponsor = matter.Sponsors[i];
            if (sponsor.ID) {
              upsertSponsor.run(
                matter.ID,
                sponsor.ID,
                i === 0 ? 1 : 0  // first sponsor is primary
              );
            }
          }
        }

        // Index History[] → matter_history + votes (issue #30). Clear this
        // matter's prior rows first so a re-index is idempotent regardless of
        // null event_item_ids or a roll call that changed upstream. Most actions
        // carry no Votes — that is normal: write the history row, no vote rows.
        if (Array.isArray(matter.History)) {
          deleteHistory.run(matter.ID);
          deleteVotes.run(matter.ID);
          for (const action of matter.History) {
            insertHistory.run(
              matter.ID,
              action.ID ?? null,
              action.Action ?? null,
              // The archive writes New York local time with a "Z" on the end
              // (a 1:30pm Stated meeting reads 13:30:00Z). Drop the Z so no
              // client converts it from UTC.
              typeof action.Date === "string" ? action.Date.replace(/Z$/, "") : null,
              bodyName(action.BodyName),
              action.EventID ?? null,
              action.PassedFlagName ?? null,
            );
            stats.matterHistory++;
            // Votes key on event_item_id (action.ID); a roll call with no id
            // cannot be stored and is skipped. Each entry's ID is the person_id.
            if (Array.isArray(action.Votes) && action.ID != null) {
              for (const vote of action.Votes) {
                if (vote.ID == null) continue;
                insertVote.run(action.ID, vote.ID, vote.FullName ?? null, vote.Vote ?? null, matter.ID);
                stats.votes++;
              }
            }
          }
        }

        // Attachments (#31). Delete-then-insert keeps re-indexing idempotent.
        deleteAttachments.run(matter.ID);
        if (Array.isArray(matter.Attachments)) {
          for (const a of matter.Attachments) {
            if (a?.ID == null) continue;
            insertAttachment.run(matter.ID, a.ID, a.Name ?? null, a.Link ?? null, a.Sort ?? null, a.LastModified ?? null);
          }
        }

        stats.bills++;
      } catch {
        stats.errors++;
      }
    }
  });

  // Process in chunks to avoid holding too many file handles.
  const CHUNK = 500;
  for (let i = 0; i < files.length; i += CHUNK) {
    insertBillBatch(files.slice(i, i + CHUNK));
  }
}

// ---------------------------------------------------------------------------
// Index events (events/{year}/*.json)
// ---------------------------------------------------------------------------

function indexEvents(
  db: Sqlite.Database,
  files: string[],
  since: Date | null,
  stats: IndexStats
): void {
  const upsertEvent = db.prepare(`
    INSERT INTO events
      (event_id, date, time, body_name, location, agenda_status, source_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (event_id) DO UPDATE SET
      date          = excluded.date,
      time          = excluded.time,
      body_name     = excluded.body_name,
      location      = excluded.location,
      agenda_status = excluded.agenda_status,
      source_json   = excluded.source_json
  `);

  const upsertItem = db.prepare(`
    INSERT OR REPLACE INTO event_items
      (event_item_id, event_id, matter_id, file_number, title, action_name)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  // Note: votes are NOT indexed here — they come from matter History[] in
  // indexBills (issue #30). Event files carry no per-member roll call.

  const insertEventBatch = db.transaction((files: string[]) => {
    for (const filePath of files) {
      if (since) {
        try {
          const mtime = statSync(filePath).mtime;
          if (mtime <= since) {
            stats.skipped++;
            continue;
          }
        } catch {}
      }

      const raw = safeRead(filePath);
      if (!raw) {
        stats.errors++;
        continue;
      }

      const event = safeParse<EventJson>(raw);
      if (!event || !event.ID) {
        stats.errors++;
        continue;
      }

      try {
        upsertEvent.run(
          event.ID,
          isoDate(event.Date) ?? "",
          archiveEventTime(event),
          bodyName(event.BodyName),
          event.Location ?? null,
          event.AgendaStatusName ?? null,
          raw
        );

        // Archive agenda items carry matter linkage; procedural items (Roll
        // Call, Invocation) legitimately have none, so ?? null is correct.
        if (Array.isArray(event.Items)) {
          for (const item of event.Items) {
            if (!item.ID) continue;
            upsertItem.run(
              item.ID,
              event.ID,
              item.MatterID ?? null,    // matter linkage (join key)
              item.MatterFile ?? null,  // e.g. "Res 0540-2026"
              item.Title ?? null,
              item.ActionName ?? null,
            );
            // Votes are NOT in event items — sourced from matter History[] (#30)
          }
        }

        stats.events++;
      } catch {
        stats.errors++;
      }
    }
  });

  const CHUNK = 200;
  for (let i = 0; i < files.length; i += CHUNK) {
    insertEventBatch(files.slice(i, i + CHUNK));
  }
}

// ---------------------------------------------------------------------------
// Index people (people/*.json)
// ---------------------------------------------------------------------------

function indexPeople(
  db: Sqlite.Database,
  files: string[],
  stats: IndexStats
): void {
  const upsert = db.prepare(`
    INSERT INTO people (person_id, full_name, first_name, last_name, active_flag)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (person_id) DO UPDATE SET
      full_name   = excluded.full_name,
      first_name  = excluded.first_name,
      last_name   = excluded.last_name,
      active_flag = excluded.active_flag
  `);

  const deleteRecords = db.prepare(`DELETE FROM office_records WHERE person_id = ?`);
  const insertRecord = db.prepare(`
    INSERT OR REPLACE INTO office_records
      (record_id, person_id, body_id, body_name, body_kind, title, member_type, role, start, end)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertPeopleBatch = db.transaction((files: string[]) => {
    for (const filePath of files) {
      const raw = safeRead(filePath);
      if (!raw) continue;
      const person = safeParse<PersonJson>(raw);
      if (!person?.ID) continue;

      try {
        upsert.run(
          person.ID,
          person.FullName ?? "",
          person.FirstName ?? null,
          person.LastName ?? null,
          person.IsActive ? 1 : 0
        );
        // OfficeRecords → office_records (#28). Delete-then-insert per person.
        deleteRecords.run(person.ID);
        for (const r of person.OfficeRecords ?? []) {
          const body = (r.BodyName ?? "").trim();
          if (r.ID == null || !body) continue;
          insertRecord.run(
            r.ID,
            person.ID,
            r.BodyID ?? null,
            body,
            classifyBody(body),
            r.Title?.trim() || null,
            r.MemberType?.trim() || null,
            roleOf(r.Title, r.MemberType),
            isoDate(r.Start ?? null),
            isoDate(r.End ?? null)
          );
        }
        stats.people++;
      } catch {
        stats.errors++;
      }
    }
  });

  insertPeopleBatch(files);
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export interface IndexOptions {
  archiveRoot: string;
  dbPath: string;
  full?: boolean;
  verbose?: boolean;
  /** Vendored council terms (#28). Default: the copy shipped in data/. */
  termsPath?: string;
}

/** The council terms snapshot that ships with the package (data/, beside dist/). */
export const DEFAULT_TERMS_PATH = new URL("../../data/council-member-terms.json", import.meta.url);

interface TermsSnapshot {
  fetched_at?: string;
  rows_updated_at?: string | null;
  /** Districts the City used to publish and now does not (scripts/carry-districts.mjs). */
  betanyc_kept_districts?: { rows?: Array<{ office_id: string; district: string; rows_updated_at: string | null }> };
  rows?: Array<{
    council_member_id?: string;
    name?: string;
    district?: string;
    term_start?: string;
    term_end?: string;
    office_id?: string;
  }>;
}

/**
 * Load the vendored council terms into member_terms (#28, tier 2). Replaces
 * every row each run: about 600 rows, so there is nothing to gain from incremental.
 * Reads a local file only. A missing or unreadable file leaves the table empty
 * and the build continues: districts are an addition, not a requirement.
 * A row the City repeats is stored once (office_id is the key). A district the
 * City dropped is filled from its earlier file, and the term is listed in
 * index_state so every answer that uses it says so.
 */
function indexMemberTerms(db: Sqlite.Database, path: string | URL, verbose?: boolean): number {
  let snap: TermsSnapshot;
  try {
    snap = JSON.parse(readFileSync(path, "utf8")) as TermsSnapshot;
  } catch (e) {
    console.error(`Warning: council terms not loaded from ${String(path)}: ${(e as Error).message}`);
    db.exec("DELETE FROM member_terms");
    return 0;
  }
  const rows = Array.isArray(snap.rows) ? snap.rows : [];
  const day = (v?: string) => (v ? v.slice(0, 10) : null);
  const int = (v?: string) => (v != null && /^\d+$/.test(v.trim()) ? Number(v) : null);
  const insert = db.prepare(
    // The table is emptied first, so a conflict is a row the City repeats: a copy with no district never erases one.
    `INSERT INTO member_terms (office_id, person_id, name, district, term_start, term_end)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (office_id) DO UPDATE SET district = COALESCE(excluded.district, district)`
  );
  const put = db.prepare("INSERT OR REPLACE INTO index_state (key, value) VALUES (?, ?)");
  const kept = new Map((snap.betanyc_kept_districts?.rows ?? []).map((k) => [k.office_id, k]));
  const used: Record<string, string | null> = {};
  db.transaction(() => {
    db.exec("DELETE FROM member_terms");
    for (const r of rows) {
      const office = int(r.office_id);
      const person = int(r.council_member_id);
      if (office == null || person == null) continue;
      const k = int(r.district) == null ? kept.get(String(r.office_id)) : undefined;
      if (k) used[office] = k.rows_updated_at;
      insert.run(office, person, r.name?.trim() ?? null, int(r.district) ?? int(k?.district), day(r.term_start), day(r.term_end));
    }
    put.run("member_terms_kept_districts", JSON.stringify(used));
    if (snap.fetched_at) put.run("member_terms_fetched_at", snap.fetched_at);
    if (snap.rows_updated_at) put.run("member_terms_rows_updated_at", snap.rows_updated_at);
  })();
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM member_terms").get() as { n: number };
  if (verbose) console.error(`Council terms: ${n} terms (snapshot fetched ${snap.fetched_at ?? "unknown"})`);
  return n;
}

/**
 * Rows stored in the index. buildIndex's stats count records read this run,
 * which can be higher: the archive can hold one matter in two files, read
 * twice and stored once (found on home-hearth, 2026-11-13).
 */
export function indexTotals(dbPath: string): Record<"bills" | "events" | "people" | "votes" | "history" | "terms", number> {
  const db = new Sqlite(dbPath, { readonly: true });
  try {
    const n = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    return {
      bills: n("bills"),
      events: n("events"),
      people: n("people"),
      votes: n("votes"),
      history: n("matter_history"),
      terms: n("member_terms"),
    };
  } finally {
    db.close();
  }
}

export async function buildIndex(opts: IndexOptions): Promise<IndexStats> {
  const stats: IndexStats = { bills: 0, events: 0, people: 0, votes: 0, matterHistory: 0, skipped: 0, errors: 0 };

  // Discover archive files BEFORE opening the database, so a bad archive path
  // throws without dropping or touching an existing index (issue #12).
  const archive = listArchiveFiles(opts.archiveRoot);

  const db = openDatabase(opts.dbPath);

  // --- Should this run do a full rebuild? (single decision point) -----------
  // An incremental run trusts that the stored corpus was built under the same
  // conditions as the current code, and only picks up files whose mtime beats
  // the last-indexed cutoff. Two things silently invalidate that trust and
  // under-populate the index (issue #32); either one forces a full rebuild so
  // pre-existing files an incremental cutoff would skip are re-read:
  //   1. schema_version changed — a future SCHEMA_VERSION bump (#30) self-heals.
  //   2. the indexed source set (MATTER_DIRS) widened — the bug in this ticket:
  //      resolution/ and land_use/ were added after the corpus was first built,
  //      so ~8,400 pre-existing matters were never picked up incrementally. The
  //      stored key is ABSENT on today's corpus, which counts as "changed".
  // An explicit full flag still forces full unconditionally.
  const storedSchema = (db.prepare(GET_SCHEMA_VERSION).get() as { value: string } | undefined)?.value;
  const storedSources = (db.prepare(GET_INDEXED_SOURCES).get() as { value: string } | undefined)?.value;

  const schemaChanged = storedSchema !== undefined && storedSchema !== String(SCHEMA_VERSION);
  const sourceSetChanged = storedSources !== CURRENT_SOURCE_SET;

  let forceFull = opts.full === true;
  if (!forceFull && schemaChanged) {
    forceFull = true;
    if (opts.verbose) {
      console.error(`schema version changed ${storedSchema}→${SCHEMA_VERSION}, forcing full rebuild`);
    }
  }
  if (!forceFull && sourceSetChanged) {
    forceFull = true;
    if (opts.verbose) {
      console.error(
        `indexed source set changed (${storedSources ?? "unset"} → ${CURRENT_SOURCE_SET}), forcing full rebuild`
      );
    }
  }

  // On a full rebuild, drop and recreate the data tables so the CURRENT schema
  // is actually applied. CREATE_TABLES (run in openDatabase) uses CREATE TABLE
  // IF NOT EXISTS, so a DDL change to an existing table — e.g. the v5 votes
  // primary-key change — would otherwise be silently ignored on a corpus that
  // already had the old table, and this rebuild would repopulate the OLD shape.
  // Dropping first also removes rows for matters deleted upstream. index_state
  // (schema_version / indexed_sources, already read above) is left intact.
  if (forceFull) {
    db.exec(DROP_DATA_TABLES);
    db.exec(CREATE_TABLES);
    if (opts.verbose) console.error("full rebuild: dropped and recreated data tables under current schema");
  }
  // The schema is current from here (a v5 corpus was just rebuilt above).
  db.exec(CREATE_V6_INDEXES);

  // Determine incremental cutoff (skipped entirely when doing a full rebuild)
  let since: Date | null = null;
  if (!forceFull) {
    const row = db.prepare(GET_LAST_INDEXED).get() as { value: string } | undefined;
    if (row?.value) {
      since = new Date(row.value);
      if (opts.verbose) {
        console.error(`Incremental mode: processing files modified after ${row.value}`);
      }
    }
  }

  if (opts.verbose) {
    console.error(
      since
        ? `Running incremental index (since ${since.toISOString()})…`
        : "Running full index…"
    );
  }

  // Record archive root
  db.prepare(SET_ARCHIVE_ROOT).run(opts.archiveRoot);

  // Mark start time before indexing so we don't miss concurrent writes
  const startedAt = new Date().toISOString();

  // Index in order: people first (needed for sponsor FK integrity), then bills, then events
  if (opts.verbose) process.stderr.write("Indexing people… ");
  indexPeople(db, archive.people, stats);
  if (opts.verbose) console.error(`${stats.people} people`);

  if (opts.verbose) process.stderr.write("Indexing bills… ");
  indexBills(db, archive.matters, since, stats);
  if (opts.verbose) console.error(`${stats.bills} bills`);

  if (opts.verbose) process.stderr.write("Indexing events… ");
  indexEvents(db, archive.events, since, stats);
  if (opts.verbose) console.error(`${stats.events} events`);

  indexMemberTerms(db, opts.termsPath ?? DEFAULT_TERMS_PATH, opts.verbose);

  // Coverage report: per-matter-type row counts now in the DB, so an
  // under-populated build (e.g. #32's 12,887 Introductions but 119 Resolutions)
  // is visible rather than silent. Reflects total DB state, not just this run.
  if (opts.verbose) {
    const coverage = db
      .prepare(`SELECT type_name AS t, COUNT(*) AS n FROM bills GROUP BY type_name ORDER BY type_name`)
      .all() as Array<{ t: string | null; n: number }>;
    const summary = coverage.map((r) => `${r.t ?? "(untyped)"}=${r.n}`).join(" ") || "(none)";
    console.error(`Coverage by matter type: ${summary}`);
    // Roll-call coverage. A build that produced 0 votes despite bills present is
    // an under-populated corpus (issue #30) and should be visible, not silent.
    const voteRows = (db.prepare(`SELECT COUNT(*) AS n FROM votes`).get() as { n: number }).n;
    const historyRows = (db.prepare(`SELECT COUNT(*) AS n FROM matter_history`).get() as { n: number }).n;
    console.error(`History coverage: matter_history=${historyRows} rows, votes=${voteRows} rows`);
  }

  // Stamp the conditions this successful index ran under, so the next run can
  // detect drift (see the full-rebuild decision above). schema_version lives
  // here — not in openDatabase — precisely so a bare read-only open cannot
  // clobber it. Written together at the end; a mid-index throw leaves the prior
  // values in place, so a re-run still re-triggers a full rebuild (idempotent).
  db.prepare(SET_SCHEMA_VERSION).run(String(SCHEMA_VERSION));
  db.prepare(SET_INDEXED_SOURCES).run(CURRENT_SOURCE_SET);
  db.prepare(SET_LAST_INDEXED).run(startedAt);
  // Which archive commit this index was built from (#25), so a local answer can
  // say how current its data is. Best effort: an archive that is not a git
  // checkout, or a machine without git, just leaves the keys unset.
  const commit = archiveCommit(opts.archiveRoot);
  if (commit) {
    const put = db.prepare("INSERT OR REPLACE INTO index_state (key, value) VALUES (?, ?)");
    put.run("archive_commit", commit.sha);
    put.run("archive_commit_date", commit.date);
  }

  db.close();
  return stats;
}

function archiveCommit(root: string): { sha: string; date: string } | null {
  try {
    const out = execFileSync("git", ["-C", root, "log", "-1", "--format=%h %cI"], {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();
    const [sha, date] = out.split(" ");
    return sha && date ? { sha, date } : null;
  } catch {
    return null;
  }
}
