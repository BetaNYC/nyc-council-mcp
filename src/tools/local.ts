/**
 * SQLite-backed fast-path tools.
 * All queries run against the local index built by `nyc-council-mcp index`.
 * Sub-second response time for search, aggregation, and voting history.
 */

import { z } from "zod";
import type Database from "better-sqlite3";
import {
  searchBills,
  searchEvents,
  listCommittees,
  recentBills,
  upcomingEvents,
  aggregateBills,
  voteBreakdown,
  getVotingRecord,
  getBillHistoryLocal,
  coSponsors,
  getBillHearings,
  getEventBills,
  getMatter,
  memberRoles,
  committeeRoster,
  districtMember,
  hasMatterAttributes,
  eventKnown,
  memberNameKnown,
  matterFileKnown,
} from "../db/queries.js";
import { failure } from "./errors.js";

import { json } from "./json.js";
import { indexDay } from "./local-source.js";
import { nyDateString } from "../dates.js";
import { withCurated } from "../curated.js";
import { annotateTools } from "../betanyc-tools.js";
import { getPress, pressState, searchPress, PRESS_PAGE } from "../press.js";

type LocalResult = { content: Array<{ type: string; text: string }>; isError?: boolean };

/** Each list tool's default and maximum (#86). A whole-number limit above the maximum is lowered
 * to it, and the answer says so. get_event_bills pages with a total instead, and lowers a limit
 * over EVENT_BILLS_MAX the same way. */
export const LIST_LIMITS: Readonly<Record<string, { default: number; max: number; how: string }>> = {
  search_legislation: { default: 25, max: 100, how: "add filters (status, committee) or more words" },
  search_bills: { default: 25, max: 100, how: "add filters (status, committee) or more words" },
  search_events: { default: 25, max: 100, how: "add more words" },
  recent_bills: { default: 50, max: 200, how: "use fewer days" },
  upcoming_events: { default: 50, max: 200, how: "use fewer days" },
  get_voting_record: { default: 50, max: 500, how: "ask about one bill with vote_breakdown" },
  co_sponsors: { default: 20, max: 100, how: "read the top of the list" },
  press_releases: { default: 25, max: 100, how: "set from and to for fewer days" },
};

/** A limit must be a whole number of at least 1; one above the tool's maximum is allowed here
 * and lowered by effectiveLimit. */
const limitArg = () =>
  z.number().int("limit must be a whole number").min(1, "limit must be 1 or more").optional();

/** The limit a list tool uses: the caller's, lowered to the tool's maximum. */
const effectiveLimit = (tool: string, limit: number | undefined) => Math.min(limit ?? LIST_LIMITS[tool].default, LIST_LIMITS[tool].max);

/**
 * A list answer (#86): the query asked for limit + 1 rows, so one more than the limit means more
 * exist. The JSON stays a plain array, cut at the limit. A second block, when needed, says the
 * limit was lowered to the maximum, and that more are available and how to get them.
 */
function capped(tool: string, rows: unknown[], limit: number | undefined): LocalResult {
  const { max, how } = LIST_LIMITS[tool];
  const n = effectiveLimit(tool, limit);
  const notes: string[] = [];
  if (limit !== undefined && limit > max) notes.push(`limit ${limit} is over this tool's maximum of ${max}, so ${max} was used.`);
  if (rows.length > n) {
    const next = n < max ? `Raise limit (up to ${max}) or ${how}.` : `${how[0].toUpperCase()}${how.slice(1)}.`;
    notes.push(`Showing the first ${n} results; more are available. ${next}`);
  }
  const body = json(rows.slice(0, n)).content[0];
  return notes.length ? { content: [body, { type: "text", text: notes.join(" ") }] } : { content: [body] };
}

const plusOne = (tool: string, limit: number | undefined) => effectiveLimit(tool, limit) + 1;

/** An answer with one more text block after it: used to say a lookup found nothing to look up,
 * so an unknown name, id or file number never reads as a real empty answer (bench, 2026-12-23). */
function withNote(res: LocalResult, text: string): LocalResult {
  return { ...res, content: [...res.content, { type: "text", text }] };
}

/** The note for a file number that names no matter in the index, or only names one with its prefix. */
function unknownFileNote(fileNumber: string, known: true | string[]): string | null {
  if (known === true) return null;
  if (known.length > 0) {
    return `"${fileNumber}" is not a full file number: use the type-prefixed one (${known.map((f) => `"${f}"`).join(", ")}).`;
  }
  return `No matter with file number "${fileNumber}" is in the local index. Check the number and its type prefix (e.g. "Int 0001-2024"); a matter newer than the index is not in it yet.`;
}

/** search_legislation's order, and its agency filter, are BetaNYC's choices, not Legistar's: say so
 * on every answer, in one line (DATA-SOURCES.json, topic "bills", says the same). */
export function searchMethodNote(agency: string | undefined, weighted: boolean): string {
  // An index built before the weights (schema v5) is ranked by SQLite's own full-text rank.
  const order = weighted
    ? "Order: BetaNYC's own ranking weights (file number and title count most, then sponsors, summary, full text), not Legistar's."
    : "Order: SQLite's full-text rank, not Legistar's.";
  return agency
    ? `${order} Agency filter: BetaNYC's own phrase list for each agency (src/agencies.ts), matched in the title or sponsors; it is not an official classification.`
    : order;
}

/** The most items get_event_bills returns in one page. */
export const EVENT_BILLS_MAX = 500;

/** A real calendar date, YYYY-MM-DD (rejects 2026-02-30). */
const day = (name: string) => z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, `${name} must be YYYY-MM-DD`)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, `${name} is not a real date`);
const isoDay = day("as_of");

// #21: one search tool, two names. search_legislation is the main name because
// it returns every matter type (Introductions, Resolutions, Land Use, Mayor's
// Messages, …), not only bills. search_bills stays as an alias so existing
// callers keep working. The alias is built from the main definition (#36), so
// the two schemas cannot drift.
const SEARCH_LEGISLATION_DEF = {
  name: "search_legislation",
  description:
    "Full-text search across NYC Council legislation in the local index: Introductions, Resolutions, " +
    "Land Use items and every other matter type. Sub-second response. " +
    "Returns file number, title, type, status, committee, intro date, sponsors and legistar_url. " +
    "passed_date is when the Council approved it (BetaNYC's reading of its history; null if no approval is found); " +
    "final_action_date is Legistar's closing date, not proof it passed. " +
    "Optionally filter by agency (uses role-context snippets), status, or committee.",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      query: { type: "string", description: "Search terms (full-text)" },
      limit: { type: "number", description: "Max results (default 25, max 100; a larger limit is lowered to 100)" },
      agency: {
        type: "string",
        description:
          "NYC agency key or name (e.g. 'DEP', 'NYPD', 'department of transportation'). " +
          "Adds a role-context snippet showing HOW the agency is mentioned.",
      },
      status: { type: "string", description: "Filter by status (e.g. 'Enacted', 'Laid Over')" },
      committee: { type: "string", description: "Filter by committee name" },
    },
    required: ["query"],
  },
};

const DEFS = [
  SEARCH_LEGISLATION_DEF,
  {
    ...SEARCH_LEGISLATION_DEF,
    name: "search_bills",
    description:
      "Alias for search_legislation (same tool, same results). Despite the name, it returns every matter type, not only bills.",
  },
  {
    name: "get_matter",
    description:
      "One matter from the local index, by file number (e.g. 'Int 1122-2024') or Local Law number (e.g. '2025/153'). " +
      "Returns its summary, version ('*' = original text, 'A', 'B'… = amended), Local Law number (null unless enacted), " +
      "attachments (committee reports, fiscal impact statements, transcripts; each with a download link; [] when none), " +
      "legistar_url, and the full text only when include_text is true. " +
      "passed_date is the day the Council approved it, worked out by BetaNYC from the action history (null: no approval found). " +
      "final_action_date is Legistar's PassedDate, often the day a bill was filed or became law: never read it as a vote.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        file_number: { type: "string", description: "Type-prefixed file number, e.g. 'Int 1122-2024'" },
        local_law: { type: "string", description: "Local Law number as 'YYYY/NNN', e.g. '2025/153'" },
        include_text: { type: "boolean", description: "Also return the full text (can be over 200,000 characters). Default false." },
      },
    },
  },
  {
    name: "get_member_roles",
    description:
      "A council member's committees (with chairs listed separately), caucuses, party conferences, borough delegations " +
      "and task forces, from Legistar's own membership records in the local index. Current as of today by default; " +
      "pass as_of (YYYY-MM-DD) for a past date, or include_past for the whole history with start/end dates. " +
      "Conference and caucus memberships are memberships only: no party is inferred from them. " +
      "Also returns the member's council district on that date and every council term (from the City's " +
      "uvw5-9znb dataset, shipped as a snapshot). Adds the member's 'curated' block (BetaNYC's checked facts, not official records).",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        member_name: { type: "string", description: "Full or partial name; middle initials and accents optional" },
        as_of: { type: "string", description: "Date YYYY-MM-DD (default today)" },
        include_past: { type: "boolean", description: "Return every membership ever, with dates (ignores as_of)" },
      },
      required: ["member_name"],
    },
  },
  {
    name: "committee_roster",
    description:
      "Who sits on a Council committee, chair first, from Legistar's membership records in the local index. " +
      "Matches any committee whose name contains the words given (e.g. 'technology'). Current as of today by default; " +
      "as_of (YYYY-MM-DD) for a past date, or include_past for everyone who ever served.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        committee: { type: "string", description: "Committee name or part of it" },
        as_of: { type: "string", description: "Date YYYY-MM-DD (default today)" },
        include_past: { type: "boolean", description: "Everyone who ever served, with dates (ignores as_of)" },
      },
      required: ["committee"],
    },
  },
  {
    name: "district_member",
    description:
      "Who held a Council district (1-51) on a date, from the City's list of council terms (NYC Open Data " +
      "uvw5-9znb, shipped as a dated snapshot). A seat nobody held on that date is 'vacant': the last member is " +
      "given as 'previous', never as current. Default date is today.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        district: { type: "integer", minimum: 1, maximum: 51, description: "Council district, 1 to 51" },
        as_of: { type: "string", description: "Date YYYY-MM-DD (default today)" },
      },
      required: ["district"],
    },
  },
  {
    name: "search_events",
    description:
      "Full-text search across committee hearings and events in the local index.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        query: { type: "string", description: "Search terms" },
        limit: { type: "number", description: "Max results (default 25, max 100; a larger limit is lowered to 100)" },
      },
      required: ["query"],
    },
  },
  {
    name: "list_committees",
    description:
      "List all NYC Council committees with bill counts and event counts from the local index.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
  },
  {
    name: "recent_bills",
    description:
      "Bills introduced in the last N days, sorted newest first. passed_date and final_action_date mean what they do in get_matter.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        days: { type: "number", description: "Look-back window in days (default 30)" },
        limit: { type: "number", description: "Max results (default 50, max 200; a larger limit is lowered to 200)" },
      },
    },
  },
  {
    name: "upcoming_events",
    description:
      "Scheduled committee hearings and events in the next N days from the local index, soonest first, " +
      "with each meeting's time (New York local, e.g. \"10:00 AM\", or \"time not listed\"). " +
      "When LEGISTAR_TOKEN is set, each meeting's agenda_status is checked against the live API " +
      "(status_checked_live; the index's value is kept in agenda_status_index when they differ), " +
      "because the archive can miss a status change such as a deferral. Use get_upcoming_hearings for the full live agenda.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        days: { type: "number", description: "Days ahead to look (default 14)" },
        limit: { type: "number", description: "Max results (default 50, max 200; a larger limit is lowered to 200)" },
      },
    },
  },
  {
    name: "aggregate_bills",
    description:
      "Count bills grouped by status, type, committee, or year. Useful for trend analysis. " +
      "By committee, bodies that are not committees (the Council, 'Withdrawn') are counted apart in not_committees.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        group_by: {
          type: "string",
          enum: ["status", "type", "committee", "year"],
          description: "Dimension to aggregate on",
        },
      },
      required: ["group_by"],
    },
  },
  {
    name: "vote_breakdown",
    description:
      "Every council member's vote on a specific bill, by type-prefixed file number (e.g. 'Int 0001-2024'); " +
      "a bare number that fits several matters is an error naming each. An unknown number gets a note.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        file_number: { type: "string", description: "Type-prefixed file number, e.g. 'Int 0001-2024'" },
      },
      required: ["file_number"],
    },
  },
  {
    name: "get_voting_record",
    description:
      "All votes cast by a named council member, newest vote first. Each row has vote_date (when the roll call happened), vote_action and vote_body (e.g. 'Approved, by Council', 'City Council'). intro_date is the bill's introduction date, not the vote date.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        member_name: { type: "string", description: "Full or partial council member name" },
        limit: { type: "number", description: "Max results (default 50, max 500; a larger limit is lowered to 500)" },
      },
      required: ["member_name"],
    },
  },
  {
    name: "get_bill_history",
    description:
      "A matter's legislative history — hearings, referrals, committee and Council actions, and outcomes — from the local index, in chronological order. " +
      "Identified by a type-prefixed file number like every sibling tool (e.g. 'Int 1122-2024', 'Res 0540-2026'). A bare 'NNNN-YYYY' that matches more than one matter type is rejected with an error naming each match.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        file_number: { type: "string", description: "Type-prefixed file number, e.g. 'Int 1122-2024'" },
      },
      required: ["file_number"],
    },
  },
  {
    name: "co_sponsors",
    description:
      "Council members who most frequently co-sponsor bills with a given member.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        member_name: { type: "string", description: "Full or partial council member name" },
        limit: { type: "number", description: "Number of top co-sponsors to return (default 20, max 100; a larger limit is lowered to 100)" },
      },
      required: ["member_name"],
    },
  },
  {
    name: "get_bill_hearings",
    description:
      "Events where a bill appeared on the agenda, identified by its type-prefixed file number (e.g. 'Int 0582-2026'). Each row gives the meeting's date and its time, New York local (\"9:30 AM\") or \"time not listed\". " +
      "An unknown or bare number gets a note.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        file_number: { type: "string", description: "Type-prefixed file number, e.g. 'Int 0582-2026'" },
      },
      required: ["file_number"],
    },
  },
  {
    name: "get_event_bills",
    description:
      "Bills and other items on a specific event's agenda, identified by event ID. Paged: returns { event_id, date, time, body_name, total, offset, limit, items }; time is New York local (e.g. \"1:30 PM\") or \"time not listed\". A stated meeting can have ~180 items, so the default page is 50; raise offset to read the rest.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        event_id: { type: "number", description: "Legistar event ID" },
        limit: { type: "number", description: "Items per page (default 50, max 500; a larger limit is lowered to 500)" },
        offset: { type: "number", description: "Items to skip (default 0)" },
      },
      required: ["event_id"],
    },
  },
  {
    name: "press_releases",
    description:
      "The City Council's own press releases, newest first: search by words, by dates, or both, or pass release (a link or id) to read one in full, with its links to bills. " +
      "They are the Council's account, not independent reporting: say so, and give the link.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        query: { type: "string", description: "Words that must all appear; put a phrase in quotes" },
        from: { type: "string", description: "First day, YYYY-MM-DD" },
        to: { type: "string", description: "Last day, YYYY-MM-DD" },
        release: { type: "string", description: "One release's link or id, for its full text. Use it alone." },
        limit: { type: "number", description: "Max results (default 25, max 100; a larger limit is lowered to 100)" },
      },
    },
  },
];

// Every local tool only reads, and answers from the local index or the files in data/
// (openWorldHint false), except upcoming_events, which checks each meeting's status against the
// live Legistar API when LEGISTAR_TOKEN is set (#42), so it may reach outside (#82).
export const LOCAL_TOOL_DEFS = annotateTools(
  DEFS,
  Object.fromEntries(DEFS.map((t) => [t.name, t.name === "upcoming_events"]))
);

export function handleLocalTool(
  name: string,
  args: Record<string, unknown>,
  db: Database.Database
): { content: Array<{ type: string; text: string }>; isError?: boolean } {
  try {
    switch (name) {
      case "search_bills":
      case "search_legislation": {
        const { query, limit, agency, status, committee } = z
          .object({
            query: z.string(),
            limit: limitArg(),
            agency: z.string().optional(),
            status: z.string().optional(),
            committee: z.string().optional(),
          })
          .strict().parse(args);
        const results = searchBills(db, query, { limit: plusOne(name, limit), agency, status, committee });
        const res = capped(name, results, limit);
        return { ...res, content: [...res.content, { type: "text", text: searchMethodNote(agency, hasMatterAttributes(db)) }] };
      }

      case "search_events": {
        const { query, limit } = z
          .object({ query: z.string(), limit: limitArg() })
          .strict().parse(args);
        const results = searchEvents(db, query, { limit: plusOne(name, limit) });
        return capped(name, results, limit);
      }

      case "list_committees": {
        z.object({}).strict().parse(args ?? {});
        const results = listCommittees(db);
        return json(results);
      }

      case "recent_bills": {
        const { days, limit } = z
          .object({ days: z.number().optional(), limit: limitArg() })
          .strict().parse(args ?? {});
        const results = recentBills(db, { days, limit: plusOne(name, limit) });
        const res = capped(name, results, limit);
        // An index built before the whole window has nothing to say about it (bench loop 3).
        const built = indexDay(db);
        const from = nyDateString(new Date(Date.now() - (days ?? 30) * 24 * 60 * 60 * 1000));
        if (results.length > 0 || !built || built >= from) return res;
        return withNote(
          res,
          `The local index was last built ${built}, before these days began (${from}), so it cannot show whether any bill was introduced since. ` +
            "list_recent_legislation asks Legistar live; or give more days."
        );
      }

      case "upcoming_events": {
        const { days, limit } = z
          .object({ days: z.number().optional(), limit: limitArg() })
          .strict().parse(args ?? {});
        const results = upcomingEvents(db, { days, limit: plusOne(name, limit) });
        return capped(name, results, limit);
      }

      case "aggregate_bills": {
        const { group_by } = z
          .object({ group_by: z.enum(["status", "type", "committee", "year"]) })
          .strict().parse(args);
        const results = aggregateBills(db, group_by);
        return json(results);
      }

      case "vote_breakdown": {
        const { file_number } = z.object({ file_number: z.string() }).strict().parse(args);
        const results = voteBreakdown(db, file_number);
        const note = results.matter_id === null ? unknownFileNote(file_number, matterFileKnown(db, file_number)) : null;
        return note ? withNote(json(results), note) : json(results);
      }

      case "get_voting_record": {
        const { member_name, limit } = z
          .object({ member_name: z.string(), limit: limitArg() })
          .strict().parse(args);
        const results = getVotingRecord(db, member_name, { limit: plusOne(name, limit) });
        const res = capped(name, results, limit);
        if (results.length > 0 || memberNameKnown(db, member_name, "votes")) return res;
        return withNote(res, `No council member in the local index's roll calls matches "${member_name}". Check the spelling; get_member_roles finds a member by name.`);
      }

      case "get_bill_history": {
        const { file_number } = z.object({ file_number: z.string() }).strict().parse(args);
        const results = getBillHistoryLocal(db, file_number);
        const note = results.matter_id === null ? unknownFileNote(file_number, matterFileKnown(db, file_number)) : null;
        return note ? withNote(json(results), note) : json(results);
      }

      case "co_sponsors": {
        const { member_name, limit } = z
          .object({ member_name: z.string(), limit: limitArg() })
          .strict().parse(args);
        const results = coSponsors(db, member_name, { limit: plusOne(name, limit) });
        const res = capped(name, results, limit);
        if (results.length > 0 || memberNameKnown(db, member_name, "people")) return res;
        return withNote(res, `No council member in the local index matches "${member_name}", so there are no co-sponsors to count. Check the spelling; get_member_roles finds a member by name.`);
      }

      case "get_bill_hearings": {
        const { file_number } = z.object({ file_number: z.string() }).strict().parse(args);
        const results = getBillHearings(db, file_number);
        const note = results.length === 0 ? unknownFileNote(file_number, matterFileKnown(db, file_number)) : null;
        return note ? withNote(json(results), note) : json(results);
      }

      case "get_member_roles":
      case "committee_roster": {
        const date = isoDay;
        if (name === "get_member_roles") {
          const { member_name, as_of, include_past } = z
            .object({ member_name: z.string(), as_of: date.optional(), include_past: z.boolean().optional() })
            .strict()
            .parse(args);
          const people = memberRoles(db, member_name, { as_of, include_past });
          if (people.length === 0) return withNote(json(people), `No one in the local index matches "${member_name}". Check the spelling, or give only the last name.`);
          return withCurated(json(people));
        }
        const { committee, as_of, include_past } = z
          .object({ committee: z.string(), as_of: date.optional(), include_past: z.boolean().optional() })
          .strict()
          .parse(args);
        const rosters = committeeRoster(db, committee, { as_of, include_past });
        if (rosters.length > 0) return json(rosters);
        // Nobody on it that day is not the same as no such committee (#105).
        const known = include_past ? [] : committeeRoster(db, committee, { include_past: true }).map((r) => r.body_name);
        return withNote(
          json(rosters),
          known.length === 0
            ? `No committee with membership records in the local index has "${committee}" in its name. list_committees gives the names.`
            : `The local index has no members on ${as_of ?? nyDateString()} for ${known.length} matching committee${known.length === 1 ? "" : "s"}: ` +
                `${known.slice(0, 5).join("; ")}${known.length > 5 ? "; and more" : ""}. Use include_past, or another as_of date.`
        );
      }

      case "district_member": {
        const { district, as_of } = z
          .object({
            district: z.number().int().min(1).max(51),
            as_of: isoDay.optional(),
          })
          .strict()
          .parse(args);
        return json(districtMember(db, district, as_of));
      }

      case "get_matter": {
        const { file_number, local_law, include_text } = z
          .object({
            file_number: z.string().optional(),
            local_law: z.string().optional(),
            include_text: z.boolean().optional(),
          })
          .strict()
          .parse(args ?? {});
        if (Boolean(file_number) === Boolean(local_law)) {
          throw new Error("get_matter needs exactly one of file_number or local_law.");
        }
        const m = getMatter(db, { file_number, local_law, include_text });
        if (!m) {
          throw new Error(
            `No matter with ${file_number ? `file number "${file_number}"` : `Local Law number "${local_law}"`} in the local index.`
          );
        }
        return json(m);
      }

      case "get_event_bills": {
        const { event_id, limit, offset } = z
          .object({
            event_id: z.number(),
            limit: limitArg(),
            offset: z.number().int().min(0).optional(),
          })
          .strict()
          .parse(args);
        const used = limit === undefined ? undefined : Math.min(limit, EVENT_BILLS_MAX);
        const results = getEventBills(db, event_id, { limit: used, offset });
        let res: LocalResult = json(results);
        if (limit !== undefined && limit > EVENT_BILLS_MAX) {
          res = withNote(res, `limit ${limit} is over this tool's maximum of ${EVENT_BILLS_MAX}, so ${EVENT_BILLS_MAX} was used.`);
        }
        if (results.total === 0 && !eventKnown(db, event_id)) {
          res = withNote(
            res,
            `No meeting with event_id ${event_id} is in the local index, so its agenda cannot be read here. Check the id (search_events, upcoming_events); a meeting newer than the index is not in it yet.`
          );
        }
        return res;
      }

      case "press_releases": {
        const { query, from, to, release, limit } = z
          .object({
            query: z.string().trim().min(1, "query is empty").optional(),
            from: day("from").optional(),
            to: day("to").optional(),
            release: z.union([z.string().trim().min(1, "release is empty"), z.number()]).optional(),
            limit: limitArg(),
          })
          .strict()
          .parse(args ?? {});
        if (release !== undefined && (query ?? from ?? to ?? limit) !== undefined) {
          throw new Error("press_releases takes release alone: leave out query, from, to and limit.");
        }
        if (from && to && from > to) throw new Error(`from (${from}) is after to (${to}). Swap them and try again.`);
        const held = pressState(db);
        if (!held) {
          throw new Error(
            `No press releases are saved on this server yet. Whoever runs it can add them with: npx @betanyc/nyc-council-mcp press. Until then, read them at ${PRESS_PAGE}`
          );
        }
        const holds = `This copy has ${held.held} releases, dated ${held.first} to ${held.last}.`;
        if (release !== undefined) {
          const one = getPress(db, String(release));
          if (!one) throw new Error(`No press release matches "${release}". ${holds} Search by words or dates to find its link.`);
          return one.text ? json(one) : withNote(json(one), "This release has no text: it is an image or a video. Open its link to see it.");
        }
        const res = capped(name, searchPress(db, { query, from, to, limit: plusOne(name, limit) }), limit);
        return res.content[0].text === "[]" ? withNote(res, `No press release matches. ${holds} Try fewer words or more days.`) : res;
      }

      default:
        return { content: [{ type: "text", text: `Unknown local tool: ${name}` }], isError: true };
    }
  } catch (err) {
    return failure(err, name, LOCAL_TOOL_DEFS);
  }
}
