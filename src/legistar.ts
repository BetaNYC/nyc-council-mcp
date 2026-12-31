import { nyDateString, nyMinuteString } from "./dates.js";
import { nameMatches } from "./names.js";
import { USER_AGENT } from "./version.js";
import { errorSummary } from "./betanyc-tools.js";

const BASE_URL = "https://webapi.legistar.com/v1/nyc";

/**
 * Escape a string for embedding inside an OData $filter string literal.
 * Per OData, single quotes are escaped by doubling them. Do NOT
 * percent-encode here — buildUrl's URLSearchParams does the single URL
 * encoding pass. (Double-encoding was a bug: multi-word queries were sent
 * as "public%2520housing" and matched nothing.)
 */
export function odataString(value: string): string {
  return value.replace(/'/g, "''");
}

/**
 * Build a human-openable Legistar URL for a matter, from its WebAPI MatterId.
 * Returns null when there is no usable id. Works for every matter type
 * (Int, Res, LU, M, T, …) — #45.
 *
 * WHY gateway.aspx and NOT LegislationDetail.aspx: NYC runs two Legistar
 * backends with DIFFERENT ids. The OData WebAPI exposes MatterId/MatterGuid;
 * the public LegislationDetail.aspx page keys on a SEPARATE ID/GUID found
 * nowhere in the OData record, so `LegislationDetail.aspx?ID={MatterId}`
 * returns "Invalid parameters!". But
 * `legistar.council.nyc.gov/gateway.aspx?M=L&ID={MatterId}` takes the WebAPI id
 * and 302-redirects to the right LegislationDetail page.
 *
 * Verified live 2026-11-12 (MatterId → website ID): Res 0551-2026 79177 →
 * 8134167; Res 0595-2026 79255 → 8166249; Res 0652-2026 79533 → 8219009;
 * Res 0695-2026 79639 → 8286520; T2026-2764 79717 → 8315915; plus an Int. An
 * unknown id gets a 200 "This record is currently unavailable." page.
 *
 * gateway.aspx is NOT in Granicus's published WebAPI docs: it is how the
 * Legistar site itself links to records, observed behavior rather than a
 * documented contract. The live test in test/live/legistar.live.test.mjs
 * (npm run test:live) re-checks it.
 *
 * Before #45 this emitted intro.nyc links for Introductions only and null for
 * everything else, because intro.nyc keys on the bare number and assumes type
 * = Introduction.
 */
export function legistarUrl(matterId: number | null | undefined): string | null {
  if (typeof matterId !== "number" || !Number.isInteger(matterId) || matterId <= 0) return null;
  return `https://legistar.council.nyc.gov/gateway.aspx?M=L&ID=${matterId}`;
}

export type LegistarMatter = {
  MatterId: number;
  MatterGuid: string;
  MatterLastModifiedUtc: string;
  MatterRowVersion: string;
  MatterFile: string;
  MatterName: string;
  MatterTitle: string;
  MatterTypeId: number;
  MatterTypeName: string;
  MatterStatusId: number;
  MatterStatusName: string;
  MatterBodyId: number;
  MatterBodyName: string;
  MatterIntroDate: string | null;
  MatterAgendaDate: string | null;
  MatterPassedDate: string | null;
  MatterEnactmentDate: string | null;
  MatterEnactmentNumber: string | null;
  MatterSponsorNames: string | null;
  MatterText1: string | null;
  MatterText2: string | null;
  MatterText5: string | null;
};

// Agenda item on an event (one bill/matter, or a procedural line).
// Field shape verified live 2026-07-01 against
//   GET https://webapi.legistar.com/v1/nyc/events/{EventId}/eventitems?token=...
// (36 fields; the union of keys across sample events 22566/22525/22593 exactly
// matches the field list documented by Legistar — no extra, no missing).
// Fields that are always null for upcoming (not-yet-held) meetings — votes,
// mover/seconder, action outcome — are typed nullable accordingly.
export type LegistarEventItem = {
  EventItemId: number;
  EventItemGuid: string;
  EventItemLastModifiedUtc: string;
  EventItemRowVersion: string;
  EventItemEventId: number;
  EventItemAgendaSequence: number | null;
  EventItemMinutesSequence: number | null;
  EventItemAgendaNumber: string | null;
  EventItemVideo: number | null;
  EventItemVideoIndex: number | null;
  EventItemVersion: string | null;
  EventItemAgendaNote: string | null;
  EventItemMinutesNote: string | null;
  EventItemActionId: number | null;
  EventItemActionName: string | null;
  EventItemActionText: string | null;
  EventItemPassedFlag: number | null;
  EventItemPassedFlagName: string | null;
  EventItemRollCallFlag: number | null;
  EventItemFlagExtra: number | null;
  EventItemTitle: string | null;
  EventItemTally: string | null;
  EventItemAccelaRecordId: string | null;
  EventItemConsent: number | null;
  EventItemMoverId: number | null;
  EventItemMover: string | null;
  EventItemSeconderId: number | null;
  EventItemSeconder: string | null;
  EventItemMatterId: number | null;
  EventItemMatterGuid: string | null;
  EventItemMatterFile: string | null;
  EventItemMatterName: string | null;
  EventItemMatterType: string | null;
  EventItemMatterStatus: string | null;
  // Element shape not verified against docs — left as unknown[] rather than guessed.
  EventItemMatterAttachments: unknown[];
};

export type LegistarEvent = {
  EventId: number;
  EventGuid: string;
  EventLastModifiedUtc: string;
  EventDate: string;
  EventTime: string;
  EventVideoStatus: string;
  EventVideoPath: string | null;
  EventAgendaStatusId: number;
  EventAgendaStatusName: string;
  EventMinutesStatusId: number;
  EventMinutesStatusName: string;
  EventLocation: string;
  EventBodyId: number;
  EventBodyName: string;
  EventAgendaFile: string | null;
  EventMinutesFile: string | null;
  EventInSiteURL: string | null;
  // The /events list endpoint always returns this empty ([]); $expand=EventItems
  // is silently ignored (verified live 2026-07-01). getUpcomingHearings populates
  // it via a follow-up call to /events/{EventId}/eventitems unless agenda items
  // are explicitly excluded. null when that call was made and failed, or was not made because
  // an earlier one failed or time ran out: the agenda is unknown, not empty.
  EventItems: LegistarEventItem[] | null;
};

export type LegistarPerson = {
  PersonId: number;
  PersonGuid: string;
  PersonLastModifiedUtc: string;
  PersonRowVersion: string;
  PersonFirstName: string;
  PersonLastName: string;
  PersonFullName: string;
  PersonActiveFlag: number;
  PersonCanViewFlag: number;
  PersonUsedSponsorFlag: number;
  PersonAddress1: string | null;
  PersonCity1: string | null;
  PersonState1: string | null;
  PersonZip1: string | null;
  PersonPhone: string | null;
  PersonFax: string | null;
  PersonEmail: string | null;
  PersonWWW: string | null;
  /** Legistar website profile (PersonDetail.aspx). See correctPersonProfiles. */
  PersonWWW2?: string | null;
};

/** A person record as returned by get_council_member, after profile-link checks. */
export type CouncilMemberRecord = LegistarPerson & {
  /** Set when PersonWWW2 was replaced by a PERSON_WWW2_OVERRIDES entry: the upstream value. */
  PersonWWW2_upstream?: string | null;
  /** Human-readable reason PersonWWW2 was corrected, or why it may be wrong. */
  PersonWWW2_warning?: string;
};

/**
 * Known-bad PersonWWW2 values in the Council's Legistar Persons records, with
 * the correct profile link. Upstream data errors we cannot fix at the source.
 *
 * An entry applies ONLY while the upstream record still carries the known-bad
 * profile ID (`badProfileId`, the `ID=` query parameter of PersonDetail.aspx).
 * Once the Council corrects the record, the upstream value no longer matches
 * and the override becomes a no-op, so a stale entry cannot overwrite a fixed
 * record. Remove an entry once the upstream fix is confirmed.
 *
 * Each entry is dated and cites how the correct link was verified.
 */
export const PERSON_WWW2_OVERRIDES: ReadonlyArray<{
  personId: number;
  name: string;
  badProfileId: string;
  correct: string;
  verified: string;
  reference: string;
}> = [
  // Empty. The Maloney entry (#38) was removed 2026-11-12: the WebAPI now returns
  // her own profile (ID=329369), confirmed on the live API and on the page
  // itself ("The New York City Council - Virginia Maloney").
];

/** The `ID=` parameter of a PersonDetail.aspx link, or null if absent/unparseable. */
export function personProfileId(www2: string | null | undefined): string | null {
  if (!www2) return null;
  try {
    return new URL(www2).searchParams.get("ID");
  } catch {
    return null;
  }
}

/**
 * Apply PERSON_WWW2_OVERRIDES, then flag any remaining PersonWWW2 that points
 * to the same Legistar profile as another person in the same result set (two
 * people cannot share one profile page, so at least one link is wrong). A
 * flagged link is kept, not dropped: we cannot tell which of the two is right.
 *
 * Limitation: shared-link detection sees only the people in THIS result set
 * (one name search, at most $top rows). A wrong link that duplicates someone
 * outside the result, as Maloney's did, is caught only by an override entry.
 */
export function correctPersonProfiles(
  people: LegistarPerson[],
  overrides: typeof PERSON_WWW2_OVERRIDES = PERSON_WWW2_OVERRIDES
): CouncilMemberRecord[] {
  const out: CouncilMemberRecord[] = people.map((p) => {
    const fix = overrides.find(
      (o) => o.personId === p.PersonId && personProfileId(p.PersonWWW2) === o.badProfileId
    );
    if (!fix) return { ...p };
    return {
      ...p,
      PersonWWW2: fix.correct,
      PersonWWW2_upstream: p.PersonWWW2 ?? null,
      PersonWWW2_warning:
        `Corrected: the Council's Legistar record lists another member's profile (ID=${fix.badProfileId}). ` +
        `Correct link verified ${fix.verified}; see ${fix.reference}.`,
    };
  });

  const byProfile = new Map<string, CouncilMemberRecord[]>();
  for (const p of out) {
    const id = personProfileId(p.PersonWWW2);
    if (!id) continue;
    byProfile.set(id, [...(byProfile.get(id) ?? []), p]);
  }
  for (const group of byProfile.values()) {
    if (group.length < 2) continue;
    for (const p of group) {
      if (p.PersonWWW2_upstream !== undefined) continue; // already corrected
      const others = group.filter((o) => o !== p).map((o) => o.PersonFullName.trim());
      p.PersonWWW2_warning =
        `PersonWWW2 is shared with ${others.join(", ")}; this Legistar profile link may be wrong.`;
    }
  }
  return out;
}

export type LegistarBody = {
  BodyId: number;
  BodyGuid: string;
  BodyLastModifiedUtc: string;
  BodyRowVersion: string;
  BodyName: string;
  BodyTypeId: number;
  BodyTypeName: string;
  BodyMeetFlag: number;
  BodyActiveFlag: number;
  BodySort: number;
  BodyDescription: string | null;
  BodyContactNameId: number | null;
  BodyContactFullName: string | null;
  BodyContactPhone: string | null;
  BodyContactEmail: string | null;
  BodyNumberOfMembers: number;
  BodyUsedControlFlag: number;
  BodyNumberOfVotes: number;
  BodyUsedActingFlag: number;
  BodyUsedTargetFlag: number;
  BodyUsedSponsorFlag: number;
};

export type LegistarHistory = {
  /** Also the EventItemId of the agenda item, which getVotes takes (#103), when the action was at a meeting. In the index built 2026-12-30
   * from the archive's copy of these rows, 76,770 of the 76,820 with a meeting match an agenda item of that
   * meeting and matter by this id (the other 50 are meetings the archive lacks), and none disagree. */
  MatterHistoryId: number;
  MatterHistoryGuid: string;
  MatterHistoryLastModifiedUtc: string;
  MatterHistoryRowVersion: string;
  MatterHistoryEventId: number | null;
  MatterHistoryAgendaSequence: number | null;
  MatterHistoryMinutesSequence: number | null;
  MatterHistoryAgendaNumber: string | null;
  MatterHistoryVideo: number | null;
  MatterHistoryVideoIndex: number | null;
  MatterHistoryVersion: string | null;
  MatterHistoryAgendaNote: string | null;
  MatterHistoryMinutesNote: string | null;
  MatterHistoryActionDate: string | null;
  MatterHistoryActionId: number | null;
  MatterHistoryActionName: string | null;
  MatterHistoryActionText: string | null;
  MatterHistoryActionBodyId: number | null;
  MatterHistoryActionBodyName: string | null;
  MatterHistoryPassedFlag: number | null;
  MatterHistoryPassedFlagName: string | null;
  MatterHistoryRollCallFlag: number | null;
  MatterHistoryFlagExtra: number | null;
  MatterHistoryTally: string | null;
  MatterHistoryAccelaRecordId: string | null;
  MatterHistoryConsent: number | null;
};

export type LegistarVote = {
  VoteId: number;
  VoteGuid: string;
  VoteLastModifiedUtc: string;
  VoteRowVersion: string;
  VotePersonId: number;
  VotePersonName: string;
  VoteValueId: number;
  VoteValueName: string;
  VoteResult: number;
  VoteEventItemId: number;
  VoteMatterStatusId: number | null;
};

function buildUrl(path: string, token: string, params: Record<string, string> = {}): string {
  const url = new URL(`${BASE_URL}${path}`);
  url.searchParams.set("token", token);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

/** How long one Legistar request may take (#83). The slowest calls seen are about 5 seconds. */
export const LEGISTAR_TIMEOUT_MS = 30_000;
/** Retries after a 429 or 5xx, and the longest wait this server will make for one (#83). */
export const LEGISTAR_MAX_RETRIES = 2;
export const LEGISTAR_MAX_WAIT_MS = 10_000;

/** A failed Legistar request. The message never carries the request URL, which holds the token. */
export class LegistarError extends Error {
  /** When Legistar was tried. For a call skipped because Legistar was just found down
   * (`skipped`), the time of the try that found it down. */
  readonly triedAt: Date;
  /** True when no request was sent, because Legistar was found down moments before (#111). */
  readonly skipped: boolean;
  constructor(
    message: string,
    readonly status: number | null = null,
    readonly body: string | null = null,
    /** True when the request or its reply ran out of time (timeoutMs). */
    readonly timedOut = false,
    opts: { triedAt?: Date; skipped?: string } = {}
  ) {
    super(message);
    this.name = "LegistarError";
    this.triedAt = opts.triedAt ?? new Date();
    this.skipped = opts.skipped !== undefined;
    this.downReason = opts.skipped ?? null;
  }
  /** For a skipped call: why Legistar could not be reached at triedAt. */
  readonly downReason: string | null;
}

// ---------------------------------------------------------------------------
// When Legistar is down (#111)
// ---------------------------------------------------------------------------

/** How long a live tool waits for Legistar when the local index can answer instead (#111). The
 * slowest calls seen take about 5 seconds; the usual limit is LEGISTAR_TIMEOUT_MS. */
export const LEGISTAR_DOWN_TIMEOUT_MS = 10_000;
/** How long this server remembers that Legistar could not be reached. Calls in that time fail at
 * once, without a request, so each one does not wait out the timeout (#111). */
export const LEGISTAR_DOWN_MEMORY_MS = 2 * 60_000;

/**
 * The page Akamai, Legistar's edge network, sends instead of the API: HTML titled "Access
 * Denied", HTTP 403, served before any token is read and also with no token. Seen 2026-12-10
 * (test/fixtures/legistar-down/edge-403-access-denied.html). Legistar's own answers are JSON, so
 * a 403 with any other body is not treated as an outage.
 */
export function isEdgeAccessDenied(body: string | null | undefined): boolean {
  const b = (body ?? "").trim();
  return /^<(!doctype\s+)?html[\s>]/i.test(b) && /<title>\s*Access Denied\s*<\/title>/i.test(b);
}

/**
 * True when a failed call means Legistar could not be reached (#111): no answer (a network
 * error), no answer in time, a 5xx, or the edge's "Access Denied" page. A 404, a 400, a 429, a
 * 401 or 403 from Legistar itself (a bad token), and a reply that could not be read are true
 * answers, not outages, so they are not.
 */
export function isLegistarDown(err: unknown): err is LegistarError {
  if (!(err instanceof LegistarError)) return false;
  if (err.skipped || err.timedOut) return true;
  if (err.status === null) return true;
  if (err.status >= 500) return true;
  return err.status === 403 && isEdgeAccessDenied(err.body);
}

/** Why Legistar could not be reached, in one plain phrase with no final period (#111). */
export function legistarDownReason(err: LegistarError): string {
  if (err.skipped) {
    return `${err.downReason}; it was found down moments before, and this server waits ${LEGISTAR_DOWN_MEMORY_MS / 60_000} minutes before trying again`;
  }
  if (err.status === 403 && isEdgeAccessDenied(err.body)) {
    return 'the Legistar API\'s edge network answered HTTP 403 "Access Denied", before reading any token';
  }
  return err.message.replace(/\.$/, "");
}

let lastDown: { at: Date; why: string } | null = null;

/** The last time Legistar could not be reached, and why, if it was within LEGISTAR_DOWN_MEMORY_MS. */
export function legistarDownRecently(now: number = Date.now()): { at: Date; why: string } | null {
  if (lastDown && now - lastDown.at.getTime() < LEGISTAR_DOWN_MEMORY_MS && now >= lastDown.at.getTime()) return lastDown;
  return null;
}

/** Forget that Legistar was down (after an answer, and in tests). */
export function clearLegistarDown(): void {
  lastDown = null;
}

/**
 * Milliseconds to wait before retry `attempt` (1-based). Retry-After is delay-seconds or an
 * HTTP-date (RFC 9110 section 10.2.3); without it, 1 s then 2 s. Returns null when the server
 * asks for a longer wait than LEGISTAR_MAX_WAIT_MS: then we stop rather than wait less than asked.
 */
export function retryWaitMs(retryAfter: string | null | undefined, attempt: number, now = Date.now()): number | null {
  const v = retryAfter?.trim();
  let ms = 1000 * 2 ** (attempt - 1);
  if (v && /^\d+$/.test(v)) ms = Number(v) * 1000;
  else if (v && Number.isFinite(Date.parse(v))) ms = Math.max(Date.parse(v) - now, 0);
  return ms > LEGISTAR_MAX_WAIT_MS ? null : ms;
}

/**
 * GET one Legistar Web API URL (#83): a timeout, a User-Agent naming this package, and up to
 * LEGISTAR_MAX_RETRIES retries on 429 or 5xx honoring Retry-After. Nothing else is retried,
 * and nothing polls. `retry: false` fails at once on a 429 or 5xx (the agenda fan-out in
 * getUpcomingHearings uses it, so an outage or a rate limit does not grow into many slow
 * requests). Legistar takes the token
 * only as a URL parameter (https://webapi.legistar.com/Home/Examples, "Tokens"), so no error
 * built here includes the URL, and the token is removed from anything the network layer or
 * Legistar says (#87). The reply is read and parsed inside the same try as the request, so a
 * timeout or a bad body while reading it is a plain LegistarError too.
 *
 * When a request finds Legistar down (a network error, a 5xx or the edge's "Access Denied"
 * page; never a timeout), the server remembers it for LEGISTAR_DOWN_MEMORY_MS. In that time only
 * requests with `skipIfDown` (the live tools that can answer from the local index) fail at once
 * with a `skipped` LegistarError; every other request still tries Legistar. Any answer from
 * Legistar ends the memory (#111).
 */
export async function legistarFetch<T>(
  url: string,
  opts: LegistarFetchOpts & { sleep?: (ms: number) => Promise<void> } = {}
): Promise<T> {
  const recent = opts.skipIfDown ? legistarDownRecently() : null;
  if (recent) {
    throw new LegistarError(
      `Legistar could not be reached at ${nyMinuteString(recent.at)} (${recent.why}), so it was not tried again; ` +
        `this server waits ${LEGISTAR_DOWN_MEMORY_MS / 60_000} minutes before trying again.`,
      null,
      null,
      false,
      { triedAt: recent.at, skipped: recent.why }
    );
  }
  try {
    const out = await fetchOnce<T>(url, opts);
    lastDown = null;
    return out;
  } catch (err) {
    // A timeout is only slow, not down (#111 review): it falls back, but is not remembered.
    if (opts.noteDown !== false && isLegistarDown(err) && !err.timedOut) {
      lastDown = { at: err.triedAt, why: legistarDownReason(err) };
    }
    throw err;
  }
}

/** Options for one Legistar request. `noteDown: false` keeps a failure out of the "Legistar is
 * down" memory (#111): the agenda fan-out uses it, as one missing agenda is not an outage.
 * `skipIfDown: true` fails at once while that memory holds; only the fallback tools set it. */
export type LegistarFetchOpts = { timeoutMs?: number; retry?: boolean; noteDown?: boolean; skipIfDown?: boolean };

async function fetchOnce<T>(
  url: string,
  opts: { timeoutMs?: number; sleep?: (ms: number) => Promise<void>; retry?: boolean }
): Promise<T> {
  const triedAt = new Date();
  const timeoutMs = opts.timeoutMs ?? LEGISTAR_TIMEOUT_MS;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const retry = opts.retry ?? true;
  const token = new URL(url).searchParams.get("token");
  const hide = (s: string) =>
    token ? s.split(token).join("[redacted]").split(encodeURIComponent(token)).join("[redacted]") : s;
  for (let attempt = 1; ; attempt++) {
    let res: Response | undefined;
    try {
      res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return (await res.json()) as T;
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      // errorSummary (shared module 1.5.2): the first plain line, never a stack frame.
      const why = hide(errorSummary(err));
      if (name === "TimeoutError" || name === "AbortError") {
        throw new LegistarError(
          res
            ? `The Legistar API's reply did not arrive in full within ${timeoutMs / 1000} seconds.`
            : `The Legistar API did not answer within ${timeoutMs / 1000} seconds.`,
          null,
          null,
          true,
          { triedAt }
        );
      }
      if (res) throw new LegistarError(`The Legistar API's reply could not be read (${why}).`, res.status, null, false, { triedAt });
      throw new LegistarError(`Could not reach the Legistar API (${why}).`, null, null, false, { triedAt });
    }
    const retryable = retry && (res.status === 429 || res.status >= 500);
    const wait = retryable && attempt <= LEGISTAR_MAX_RETRIES ? retryWaitMs(res.headers?.get("retry-after"), attempt) : null;
    if (wait !== null) {
      await res.body?.cancel().catch(() => {});
      await sleep(wait);
      continue;
    }
    const body = await res.text?.().catch(() => "") ?? "";
    throw new LegistarError(
      `The Legistar API answered HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ""}.`,
      res.status,
      hide(body),
      false,
      { triedAt }
    );
  }
}

/**
 * Build an OData v3 $filter for a free-text matter search.
 *
 * Legistar's WebAPI speaks OData v3: `substringof(substring, target)` — the
 * substring is the FIRST argument — plus the logical `and`/`or` operators and
 * parentheses for grouping (OData v3.0 URL Conventions §5.1.1.4 / §5.1.1.9,
 * https://www.odata.org/documentation/odata-version-3-0/url-conventions/; and
 * these primitives are already exercised live by getUpcomingHearings/
 * getCouncilMember in this file).
 *
 * `substringof` matches a CONTIGUOUS substring. Passing the whole multi-word
 * query as a single substringof — the pre-2.2.0 behavior — required the exact
 * phrase to appear verbatim in a title, so queries like "section 254 capital
 * budget" matched nothing while the single tokens "254" or "capital" worked.
 * Instead we tokenize the query and AND one `(title OR name)` group per term,
 * so a matter whose title contains all the words in any order is found.
 *
 * A double-quoted phrase in the input is preserved as a single
 * contiguous-substring term, for callers who do want an exact phrase.
 * Returns "" for an effectively empty query — callers should short-circuit.
 */
export function buildMatterSearchFilter(query: string): string {
  const terms: string[] = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(query)) !== null) {
    const raw = (m[1] !== undefined ? m[1] : m[2]).trim();
    if (raw) terms.push(raw);
  }
  if (terms.length === 0) return "";
  return terms
    .map((term) => {
      const esc = odataString(term);
      return `(substringof('${esc}',MatterTitle) or substringof('${esc}',MatterName))`;
    })
    .join(" and ");
}

export type MatterSearchOrder = "date_desc" | "date_asc";

export async function searchLegislation(
  token: string,
  query: string,
  limit = 20,
  order: MatterSearchOrder = "date_desc",
  fetchOpts: LegistarFetchOpts = {}
): Promise<LegistarMatter[]> {
  const filter = buildMatterSearchFilter(query);
  // An empty query would otherwise build an empty $filter that matches every
  // matter; treat it as "no results" (use list_recent_legislation to browse).
  if (!filter) return [];
  const url = buildUrl("/matters", token, {
    $filter: filter,
    $top: String(limit),
    // Legistar OData has no full-text relevance ranking (substringof is a
    // boolean filter), so results are ordered by introduction date. asc
    // surfaces the OLDEST matches first — the way to reach historical
    // legislation without a very high limit.
    $orderby: `MatterIntroDate ${order === "date_asc" ? "asc" : "desc"}`,
  });
  return legistarFetch<LegistarMatter[]>(url, fetchOpts);
}

// MatterFile values are type-prefixed in Legistar (verified live 2026-07-06:
// "Int 0349-2024", not "0349-2024" — an exact match on the bare number returns
// []). A file number is therefore unique only WITH its prefix: 0540-2026 is
// both "Int 0540-2026" (an Introduction in committee) and "Res 0540-2026" (the
// adopted FY2027 contract budget). Probing prefixes in order and returning the
// first hit silently hid the other matters (#27), so a bare number probes every
// prefix and returns all of them. A prefixed input already names one matter and
// stays a single query.
const MATTER_FILE_PREFIXES = ["Int", "Res", "LU"];

export async function getBill(token: string, fileNumber: string, fetchOpts: LegistarFetchOpts = {}): Promise<LegistarMatter[]> {
  const trimmed = fileNumber.trim();
  const candidates = /^\d{4}-\d{4}$/.test(trimmed)
    ? [fileNumber, ...MATTER_FILE_PREFIXES.map((prefix) => `${prefix} ${trimmed}`)]
    : [fileNumber];
  // At most 4 requests, so the same bounded parallel fan-out getUpcomingHearings
  // uses: one round trip of latency instead of four. Unlike that fan-out this one
  // does NOT swallow a failed probe — a dropped Res response would reproduce
  // exactly the hidden-matter bug, so an error is surfaced rather than a
  // silently partial answer.
  const batches = await Promise.all(
    candidates.map((candidate) =>
      legistarFetch<LegistarMatter[]>(
        buildUrl("/matters", token, {
          $filter: `MatterFile eq '${odataString(candidate)}'`,
          $top: "1",
        }),
        fetchOpts
      )
    )
  );
  // Dedupe by MatterId: the bare probe and a prefixed probe can name the same matter.
  return [...new Map(batches.flat().map((m) => [m.MatterId, m])).values()];
}

// A file attached to a matter: committee report, resolution text, charts,
// hearing transcript, agenda. Field shape verified live 2026-11-12 against
//   GET https://webapi.legistar.com/v1/nyc/matters/79177/attachments?token=...
// (18 fields, same names as the documented MatterAttachment model:
// https://webapi.legistar.com/Help/Api/GET-v1-Client-Matters-MatterId-Attachments).
// MatterAttachmentHyperlink is a nyc.legistar1.com/nyc/attachments/<uuid> URL,
// not the website's View.ashx link, but serves the same bytes (SHA-1 matched
// for Res 0551-2026's "Charts for Resolution").
export type LegistarMatterAttachment = {
  MatterAttachmentId: number;
  MatterAttachmentGuid: string;
  MatterAttachmentLastModifiedUtc: string;
  MatterAttachmentRowVersion: string;
  MatterAttachmentName: string | null;
  MatterAttachmentHyperlink: string | null;
  MatterAttachmentFileName: string | null;
  MatterAttachmentMatterVersion: string | null;
  MatterAttachmentIsHyperlink: boolean;
  MatterAttachmentBinary: string | null;
  MatterAttachmentIsSupportingDocument: boolean;
  MatterAttachmentShowOnInternetPage: boolean;
  MatterAttachmentIsMinuteOrder: boolean;
  MatterAttachmentIsBoardLetter: boolean;
  MatterAttachmentAgiloftId: number | null;
  MatterAttachmentDescription: string | null;
  MatterAttachmentPrintWithReports: boolean;
  MatterAttachmentSort: number | null;
};

export async function getMatterAttachments(
  token: string,
  matterId: number
): Promise<LegistarMatterAttachment[]> {
  return legistarFetch<LegistarMatterAttachment[]>(buildUrl(`/matters/${matterId}/attachments`, token));
}

export async function getBillHistory(token: string, matterId: number): Promise<LegistarHistory[]> {
  const url = buildUrl(`/matters/${matterId}/histories`, token, {
    $orderby: "MatterHistoryActionDate desc",
  });
  return legistarFetch<LegistarHistory[]>(url);
}

// Fetch the agenda items (bills/matters on the agenda) for a single event.
// The /events list endpoint returns EventItems empty and ignores $expand
// (verified live 2026-07-01), so the agenda must be pulled from this dedicated
// endpoint per event:  GET /events/{EventId}/eventitems
export async function getEventItems(
  token: string,
  eventId: number,
  opts: LegistarFetchOpts = {}
): Promise<LegistarEventItem[]> {
  const url = buildUrl(`/events/${eventId}/eventitems`, token);
  return legistarFetch<LegistarEventItem[]>(url, opts);
}

/** Meetings between two NY dates (inclusive), id/date/status/body only (#42). */
export async function getEventStatuses(
  token: string,
  from: string,
  to: string
): Promise<Pick<LegistarEvent, "EventId" | "EventDate" | "EventAgendaStatusName" | "EventBodyName">[]> {
  const url = buildUrl("/events", token, {
    $filter: `EventDate ge datetime'${from}' and EventDate le datetime'${to}'`,
    $select: "EventId,EventDate,EventAgendaStatusName,EventBodyName",
    $orderby: "EventDate asc",
    $top: "1000",
  });
  return legistarFetch(url);
}

type EventStatuses = Awaited<ReturnType<typeof getEventStatuses>>;
/** How long one live check of the meetings' status is shared by everyone who asks. */
export const STATUS_SHARE_MS = 5 * 60_000;
/** After a failed check, how long before Legistar is asked again. */
export const STATUS_RETRY_MS = 60_000;
/** The days ahead one shared check covers. A meeting further out keeps the index's status. */
const STATUS_WINDOW_DAYS = 400;
let sharedStatuses: { key: string; until: number; check: Promise<{ events: EventStatuses; at: Date }> } | null = null;

/** For tests. */
export function forgetEventStatuses(): void {
  sharedStatuses = null;
}

/**
 * getEventStatuses, asked once for everyone: a hosted server answers many people, and each
 * upcoming_events call made its own Legistar request (BetaNYC/mcp-server#184). Every caller gets the
 * same window, cut to the days they asked for, with the time it was really fetched.
 */
export async function sharedEventStatuses(token: string, from: string, to: string): Promise<{ events: EventStatuses; at: Date }> {
  const key = `${from} ${token}`;
  if (!sharedStatuses || sharedStatuses.key !== key || Date.now() >= sharedStatuses.until) {
    const last = nyDateString(new Date(Date.now() + STATUS_WINDOW_DAYS * 24 * 60 * 60 * 1000));
    const entry = {
      key,
      until: Infinity, // until it answers, everyone waits for the same request
      check: getEventStatuses(token, from, last).then((events) => ({ events, at: new Date() })),
    };
    sharedStatuses = entry;
    entry.check.then(() => { entry.until = Date.now() + STATUS_SHARE_MS; }, () => { entry.until = Date.now() + STATUS_RETRY_MS; });
  }
  const { events, at } = await sharedStatuses.check;
  return { events: events.filter((e) => e.EventDate?.slice(0, 10) <= to), at };
}

/** The most meetings get_upcoming_hearings asks Legistar for ($top). */
export const UPCOMING_HEARINGS_MAX = 50;
/** The most agenda requests get_upcoming_hearings has in flight at once. */
export const AGENDA_CONCURRENCY = 5;
/** How long get_upcoming_hearings spends on agendas in all, after the meeting list. */
export const AGENDA_BUDGET_MS = 20_000;

/** A meeting whose agenda is not in the answer, and why. */
export type MissingAgenda = Pick<LegistarEvent, "EventId" | "EventDate" | "EventBodyName"> & { reason: string };

export async function getUpcomingHearings(
  token: string,
  daysAhead = 14,
  includeAgenda = true
): Promise<LegistarEvent[]> {
  return (await getUpcomingHearingsReport(token, daysAhead, includeAgenda)).events;
}

const OUT_OF_TIME = `out of time: the agendas get ${AGENDA_BUDGET_MS / 1000} seconds in all`;

/**
 * Upcoming meetings, each with its agenda items when includeAgenda is true, and the meetings
 * whose agenda could not be fetched, with the reason. The list response caps at 50 events
 * ($top), and the agendas come one request per event, at most AGENDA_CONCURRENCY at a time.
 * An agenda request is never retried (no retry on 429 or 5xx). After the first one fails, for
 * any reason, no more are sent. The agendas share one time budget (AGENDA_BUDGET_MS): each
 * request may take only the time left, and when it runs out the rest are "out of time". A
 * meeting whose agenda is not fetched keeps EventItems null (unknown, not empty) and is listed
 * in missingAgendas; the agendas already fetched are kept. `clock` and `budgetMs` are for tests.
 */
export async function getUpcomingHearingsReport(
  token: string,
  daysAhead = 14,
  includeAgenda = true,
  opts: { clock?: () => number; budgetMs?: number; fetch?: LegistarFetchOpts } = {}
): Promise<{ events: LegistarEvent[]; missingAgendas: MissingAgenda[] }> {
  const now = new Date();
  const future = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);
  const from = nyDateString(now);
  const to = nyDateString(future);
  const url = buildUrl("/events", token, {
    $filter: `EventDate ge datetime'${from}' and EventDate le datetime'${to}'`,
    $orderby: "EventDate asc",
    $top: String(UPCOMING_HEARINGS_MAX),
  });
  const events = sortByDateAndTime(await legistarFetch<LegistarEvent[]>(url, opts.fetch));
  if (!includeAgenda) return { events, missingAgendas: [] };

  const clock = opts.clock ?? Date.now;
  const budget = opts.budgetMs ?? AGENDA_BUDGET_MS;
  const deadline = clock() + budget;
  const outOfTime = budget === AGENDA_BUDGET_MS ? OUT_OF_TIME : `out of time: the agendas get ${budget / 1000} seconds in all`;
  const why = new Map<number, string>();
  /** Set by the first failure: the reason every meeting not yet requested gets. */
  let stop: string | null = null;
  let next = 0;
  const worker = async () => {
    while (next < events.length) {
      const event = events[next++];
      event.EventItems = null;
      const left = deadline - clock();
      if (stop === null && left <= 0) stop = outOfTime;
      if (stop !== null) {
        why.set(event.EventId, stop);
        continue;
      }
      // The request may take only the time left in the budget.
      const cut = left < LEGISTAR_TIMEOUT_MS;
      try {
        event.EventItems = await getEventItems(token, event.EventId, {
          retry: false,
          timeoutMs: cut ? left : LEGISTAR_TIMEOUT_MS,
          noteDown: false,
        });
      } catch (err) {
        let reason: string;
        if (err instanceof LegistarError && err.timedOut && cut) {
          reason = outOfTime;
          stop ??= outOfTime;
        } else if (err instanceof LegistarError && err.status === 429) {
          reason = "Legistar answered HTTP 429 (too many requests)";
          stop ??= "not requested, because Legistar answered HTTP 429 (too many requests) to an earlier agenda request";
        } else {
          reason = errorSummary(err);
          stop ??= "not requested, because an earlier agenda request failed";
        }
        why.set(event.EventId, reason);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AGENDA_CONCURRENCY, events.length) }, worker));
  const missingAgendas = events
    .filter((e) => why.has(e.EventId))
    .map((e) => ({ EventId: e.EventId, EventDate: e.EventDate, EventBodyName: e.EventBodyName, reason: why.get(e.EventId)! }));
  return { events, missingAgendas };
}

/** Minutes after midnight for a Legistar EventTime such as "1:30 PM"; null when it is not a time. */
export function minutesOfDay(time: string | null | undefined): number | null {
  const m = /^\s*(0?[1-9]|1[0-2]):([0-5]\d)\s*([AP])\.?M\.?\s*$/i.exec(time ?? "");
  if (!m) return null;
  const h = Number(m[1]) % 12 + (m[3].toUpperCase() === "P" ? 12 : 0);
  return h * 60 + Number(m[2]);
}

/**
 * Meetings in date and time order. Legistar's EventDate carries no time (it is midnight), so
 * $orderby=EventDate leaves meetings on the same day in no useful order: on 2026-11-19 the
 * 1:30 PM Stated Meeting came before the 10:00 AM hearings. A meeting with no readable time
 * goes last on its day; otherwise the order Legistar gave is kept.
 */
export function sortByDateAndTime<T extends { EventDate: string; EventTime: string | null }>(events: T[]): T[] {
  const key = (e: T) => minutesOfDay(e.EventTime) ?? 24 * 60;
  return events
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.EventDate.slice(0, 10).localeCompare(b.e.EventDate.slice(0, 10)) || key(a.e) - key(b.e) || a.i - b.i)
    .map(({ e }) => e);
}

/** Longest EventItemTitle kept in the summary shape (Land Use titles are unbounded). */
export const SUMMARY_TITLE_MAX = 300;

/**
 * The short shape of an upcoming hearing (#22): the fields that answer "what
 * is the Council hearing, when and where", with nulls dropped and long titles
 * cut. EventItemId stays, because it is the id get_votes takes. EventDate is the
 * day (YYYY-MM-DD) and EventTime the New York local time, or "time not listed".
 * detail:"full" returns the raw LegistarEvent instead.
 */
export function summarizeHearing(event: LegistarEvent): Record<string, unknown> {
  const dropNulls = (o: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));
  const summary = dropNulls({
    EventId: event.EventId,
    // EventDate's clock part is always midnight (the time is in EventTime), so the
    // summary gives the day alone: "T00:00:00" reads as a midnight meeting.
    EventDate: typeof event.EventDate === "string" ? event.EventDate.slice(0, 10) : event.EventDate,
    // New York local, as Legistar writes it ("1:30 PM"). A blank one says so rather than vanish.
    EventTime: typeof event.EventTime === "string" && event.EventTime.trim() !== "" ? event.EventTime : "time not listed",
    EventBodyName: event.EventBodyName,
    EventLocation: event.EventLocation,
    EventAgendaStatusName: event.EventAgendaStatusName,
    EventAgendaFile: event.EventAgendaFile,
    EventInSiteURL: event.EventInSiteURL,
    EventItems: (event.EventItems ?? []).map((it) => {
      const title = it.EventItemTitle;
      const cut = title !== null && title.length > SUMMARY_TITLE_MAX;
      return dropNulls({
        EventItemId: it.EventItemId,
        EventItemAgendaNumber: it.EventItemAgendaNumber,
        EventItemTitle: cut ? `${title!.slice(0, SUMMARY_TITLE_MAX)}…` : title,
        EventItemTitleTruncated: cut ? true : null,
        EventItemMatterId: it.EventItemMatterId,
        EventItemMatterFile: it.EventItemMatterFile,
        EventItemMatterName: it.EventItemMatterName,
        EventItemMatterType: it.EventItemMatterType,
        EventItemMatterStatus: it.EventItemMatterStatus,
        legistar_url: legistarUrl(it.EventItemMatterId),
      });
    }),
  });
  // An agenda that could not be fetched stays null (unknown), not [] (nothing on it).
  if (event.EventItems === null) summary.EventItems = null;
  return summary;
}

/** The most members get_council_member returns. */
export const COUNCIL_MEMBER_MAX = 10;

export async function getCouncilMember(
  token: string,
  name: string
): Promise<CouncilMemberRecord[]> {
  return (await getCouncilMemberMatches(token, name)).people;
}

/** Active members whose name matches, the first COUNCIL_MEMBER_MAX of them, and how many matched. */
export async function getCouncilMemberMatches(
  token: string,
  name: string,
  fetchOpts: LegistarFetchOpts = {}
): Promise<{ people: CouncilMemberRecord[]; total: number }> {
  // Fetch every active member (about 180 rows, one request) and match the name
  // here: upstream substringof misses middle initials, odd spacing and accents
  // (#40). See names.ts. All of them are in hand, so the total is known.
  const url = buildUrl("/persons", token, { $filter: "PersonActiveFlag eq 1" });
  const people = await legistarFetch<LegistarPerson[]>(url, fetchOpts);
  const matched = people.filter((p) => nameMatches(name, p.PersonFullName));
  return { people: correctPersonProfiles(matched.slice(0, COUNCIL_MEMBER_MAX)), total: matched.length };
}

export async function getCommittee(
  token: string,
  name: string,
  limit = 10,
  fetchOpts: LegistarFetchOpts = {}
): Promise<LegistarBody[]> {
  const url = buildUrl("/bodies", token, {
    $filter: `substringof('${odataString(name)}',BodyName) and BodyActiveFlag eq 1`,
    $top: String(limit),
  });
  return legistarFetch<LegistarBody[]>(url, fetchOpts);
}

export async function getVotes(
  token: string,
  eventItemId: number,
  fetchOpts: LegistarFetchOpts = {}
): Promise<LegistarVote[]> {
  const url = buildUrl(`/eventitems/${eventItemId}/votes`, token);
  return legistarFetch<LegistarVote[]>(url, fetchOpts);
}

export async function listRecentLegislation(
  token: string,
  limit = 25,
  fetchOpts: LegistarFetchOpts = {}
): Promise<LegistarMatter[]> {
  // Legistar dates some matters ahead (oversight topics carry their hearing date as
  // MatterIntroDate), and a plain newest-first sort put those first (bench, 2026-12-23).
  // Only matters introduced on or before today (New York) count as recent.
  const url = buildUrl("/matters", token, {
    $filter: `MatterIntroDate le datetime'${nyDateString()}'`,
    $orderby: "MatterIntroDate desc",
    $top: String(limit),
  });
  return legistarFetch<LegistarMatter[]>(url, fetchOpts);
}
