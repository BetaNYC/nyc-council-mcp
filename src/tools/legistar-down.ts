/**
 * When Legistar cannot be reached (#111), the live tools that have a local equivalent answer from
 * the local index instead, and say so: that Legistar could not be reached, when it was tried (New
 * York time), and the date of the local copy. The local tool's usual source line comes last.
 *
 * A real "not found", a bad token or a rate limit is a true answer, not an outage, so it never
 * falls back (isLegistarDown decides). get_bill_attachments has no local equivalent: it stays an
 * error that says Legistar is down (errors.ts, legistarDownMessage).
 */

import type Database from "better-sqlite3";
import { z } from "zod";
import { type LegistarError, legistarDownReason } from "../legistar.js";
import { termsFor, voteBreakdown } from "../db/queries.js";
import { nameMatches } from "../names.js";
import { nyDateString, nyMinuteString } from "../dates.js";
import { withCurated } from "../curated.js";
import { handleLocalTool } from "./local.js";
import { withSourceNote } from "./local-source.js";
import { json } from "./json.js";

type Answer = { content: Array<{ type: string; text: string }>; isError?: boolean };

/** Each live tool with a local answer, and the local tool it answers with. get_council_member
 * reads the index's people, district and terms (the data get_member_roles reads), so its source
 * line is get_member_roles's. */
export const LOCAL_ANSWER_FOR: Readonly<Record<string, string>> = {
  get_bill: "get_matter",
  search_legislation_live: "search_legislation",
  list_recent_legislation: "recent_bills",
  get_upcoming_hearings: "upcoming_events",
  get_council_member: "get_member_roles",
  get_committee: "committee_roster",
  get_votes: "vote_breakdown",
};

export function hasLocalAnswer(name: string): boolean {
  return Object.hasOwn(LOCAL_ANSWER_FOR, name);
}

/** The most rows the live list tools return (LIVE_LIST_MAX in live.ts), and get_council_member
 * (COUNCIL_MEMBER_MAX in legistar.ts). Repeated here so this module does not import live.ts. */
const LIST_MAX = 50;
const MEMBER_MAX = 10;
/** list_recent_legislation has no window; recent_bills needs one. A year is far wider than the
 * Council's gap between introductions. */
const RECENT_DAYS = 365;

function lastIndexedAt(db: Database.Database): string | null {
  try {
    const row = db.prepare("SELECT value FROM index_state WHERE key = 'last_indexed_at'").get() as { value: string } | undefined;
    return row?.value ?? null;
  } catch {
    return null;
  }
}

function copyDate(db: Database.Database): string {
  const at = lastIndexedAt(db);
  const d = at ? new Date(at) : null;
  return d && Number.isFinite(d.getTime()) ? `built ${nyMinuteString(d)}` : "build date unknown";
}

/** The sentence every fallback answer carries, before the source line. */
export function legistarDownNotice(err: LegistarError, localTool: string, db: Database.Database, token: string | null = null): string {
  let why = legistarDownReason(err);
  if (token) why = why.split(token).join("[redacted]").split(encodeURIComponent(token)).join("[redacted]");
  return (
    `Legistar could not be reached when this server tried it at ${nyMinuteString(err.triedAt)} (${why}). ` +
    `So this answer comes from BetaNYC's local copy of the Council's records (${copyDate(db)}), as the local tool ${localTool} gives it, not from Legistar: ` +
    `its fields are the index's, not Legistar's, and anything newer than the copy is missing. Ask again later for the live record.`
  );
}

/** The local answer for one live tool. Arguments were already checked by the live tool. */
function localAnswer(name: string, args: Record<string, unknown>, db: Database.Database): { res: Answer; notes: string[] } {
  const notes: string[] = [];
  switch (name) {
    case "get_bill": {
      const { file_number } = z.object({ file_number: z.string() }).parse(args);
      return { res: handleLocalTool("get_matter", { file_number }, db), notes };
    }
    case "search_legislation_live": {
      const { query, limit, order } = z
        .object({ query: z.string(), limit: z.number().optional(), order: z.string().optional() })
        .parse(args);
      if (order === "date_asc") notes.push("order='date_asc' was not applied: the local search orders by how well each matter matches.");
      return { res: handleLocalTool("search_legislation", { query, limit: Math.min(limit ?? 20, LIST_MAX) }, db), notes };
    }
    case "list_recent_legislation": {
      const { limit } = z.object({ limit: z.number().optional() }).parse(args ?? {});
      return { res: handleLocalTool("recent_bills", { days: RECENT_DAYS, limit: Math.min(limit ?? 25, LIST_MAX) }, db), notes };
    }
    case "get_upcoming_hearings": {
      const { days_ahead } = z.object({ days_ahead: z.number().optional() }).parse(args ?? {});
      notes.push("The local copy has no agenda items here; read one meeting's agenda with get_event_bills and its event_id.");
      return { res: handleLocalTool("upcoming_events", { days: days_ahead ?? 14, limit: LIST_MAX }, db), notes };
    }
    case "get_committee": {
      const { name: committee } = z.object({ name: z.string() }).parse(args);
      return { res: handleLocalTool("committee_roster", { committee }, db), notes };
    }
    case "get_council_member": {
      const { name: memberName } = z.object({ name: z.string() }).parse(args);
      const today = nyDateString();
      const matched = (db.prepare("SELECT person_id, full_name FROM people WHERE active_flag = 1 ORDER BY person_id").all() as {
        person_id: number;
        full_name: string;
      }[]).filter((p) => nameMatches(memberName, p.full_name));
      const people = matched.slice(0, MEMBER_MAX).map((p) => ({
        person_id: p.person_id,
        full_name: p.full_name.trim(),
        active: true,
        ...termsFor(db, p.person_id, today),
      }));
      if (matched.length > MEMBER_MAX) {
        notes.push(`Showing ${MEMBER_MAX} of ${matched.length} active members whose name matches "${memberName}"; more are available. Use more of the name.`);
      }
      if (matched.length === 0) {
        notes.push(`No active Council member in the local copy matches "${memberName}". Former members are not searched; for a former member's votes, use get_voting_record.`);
      }
      notes.push("Contact details are in Legistar only, so they are not here.");
      return { res: withCurated(json(people)), notes };
    }
    case "get_votes": {
      const { event_item_id } = z.object({ event_item_id: z.number() }).parse(args);
      // An agenda item maps to a matter through its roll call, the matter's history, or the agenda.
      const row = db
        .prepare(
          `SELECT b.file_number FROM bills b WHERE b.matter_id = COALESCE(
             (SELECT matter_id FROM votes WHERE event_item_id = ? AND matter_id IS NOT NULL LIMIT 1),
             (SELECT matter_id FROM matter_history WHERE event_item_id = ? LIMIT 1),
             (SELECT matter_id FROM event_items WHERE event_item_id = ? AND matter_id IS NOT NULL))`
        )
        .get(event_item_id, event_item_id, event_item_id) as { file_number: string } | undefined;
      if (!row) {
        notes.push(
          `The local copy has no matter for agenda item ${event_item_id}, so it has no roll call to show. ` +
            `The item may be newer than the copy, or not tied to a matter (hearings and oversight items are not).`
        );
        return { res: json({ event_item_id, file_number: null, matter_id: null, roll_calls: [] }), notes };
      }
      const all = voteBreakdown(db, row.file_number);
      const roll_calls = all.roll_calls.filter((rc) => rc.event_item_id === event_item_id);
      if (roll_calls.length === 0) {
        notes.push(`The local copy has no votes recorded for agenda item ${event_item_id} (${all.file_number}): it may not have been a roll call.`);
      }
      return { res: json({ event_item_id, file_number: all.file_number, matter_id: all.matter_id, roll_calls }), notes };
    }
    default:
      throw new Error(`${name} has no local answer.`);
  }
}

/**
 * A live tool's answer from the local index, when Legistar could not be reached (#111): the local
 * JSON first (as every answer has it), then the local tool's own notes and ours, then the notice
 * that Legistar was down, then the local source line, last. A local "not found" stays an error,
 * with the notice, since the copy may simply be older than the record.
 */
export function answerFromIndex(
  name: string,
  args: Record<string, unknown>,
  db: Database.Database,
  err: LegistarError,
  token: string | null = null
): Answer {
  const localTool = LOCAL_ANSWER_FOR[name];
  const notice = legistarDownNotice(err, localTool, db, token);
  const { res, notes } = localAnswer(name, args, db);
  if (res.isError) {
    return { isError: true, content: [...res.content, { type: "text", text: notice }] };
  }
  // A local list answer ends with how it searched (search_legislation): keep it, before ours.
  const body: Answer = {
    content: [...res.content, ...notes.map((text) => ({ type: "text", text })), { type: "text", text: notice }],
  };
  return withSourceNote(body, db, { hasLive: true, tool: localTool });
}
