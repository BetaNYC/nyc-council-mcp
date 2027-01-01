# Changelog

All notable changes to `@betanyc/nyc-council-mcp` are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Dates are npm publish dates (`npm view @betanyc/nyc-council-mcp time`).

For a plain-language list of the changes a reader would notice, including every correction,
see [WHATS-CHANGED.md](WHATS-CHANGED.md).

## [2.14.0] - Unreleased

### Added

- **City Council press releases** (#147). New tool `press_releases`: search the Council's own releases by `query`,
  `from` and `to`, newest first, or pass `release` (a link or an id) for one in full. Links to bills stay as links. Every
  answer gives the date of the last read and says the releases are the Council's own account.
- **`press` command**, which saves the releases in the local index from the press site's public WordPress API: all of
  them the first time (25 requests, 10 seconds apart, as `robots.txt` asks), then what is new or changed. It checks its
  count against the site's `x-wp-total` and reads everything again when they differ. Any answer but a 200 stops it, and
  nothing is written until the whole read is in. Run it after `index`. No index rebuild is needed.
- `about_data` has a new topic, `press`.

### Fixed

- A search with a NUL character in it gave SQLite's own error in `search_legislation`, `search_bills` and
  `search_events`. It now counts as a space.

## [2.13.1] - 2026-12-31

### Changed

- `upcoming_events` shares one live check of the meetings' status between everyone who asks within five
  minutes, instead of one Legistar request per call (BetaNYC/mcp-server#184). The source line gives the time of
  the check. After a failed check it waits one minute before it asks Legistar again. A meeting more than 400 days
  ahead keeps the index's status.
- The live tools `get_bill`, `list_recent_legislation` and `search_legislation_live` still send Legistar's
  `MatterPassedDate` as it is, and now add a note when it has a date: it is the day of final action, not proof of a
  Council vote (#137). They also add a note when `MatterNotes` holds RTF codes, which are still sent unchanged (#104).

### Fixed

- **A server with only a token can look up past votes** (#103). `get_votes` takes an agenda item id, and the live
  `get_bill_history` always sent it, as `MatterHistoryId`, but the tool descriptions said it did not. They now say
  which id to use. No new tool and no extra Legistar request.
- **`passed_date` was often not the day a bill passed** (#137). It copied Legistar's `PassedDate`, which for most
  Introductions is the day the bill was filed or became law, so a bill filed at the end of a session looked passed.
  In `get_matter`, `search_legislation`, `search_bills` and `recent_bills` it is now the day of the latest
  `Approved by Council` or `Approved, by Council` action that was not later recalled, worked out by BetaNYC from the
  action history. It is null when there is none. No index rebuild is needed.
- `get_member_roles`, `committee_roster` and the live `get_committee` gave a bare empty list for a name they do not
  know. They now say the name was not found. `committee_roster` also says when the committee exists but had no
  members on that date, and names it, and it now finds "Parks, Recreation, Cultural Affairs, and International
  Intergroup Relations" (1990 to 2001), which it skipped because the name lacks the word "committee". The live
  `get_bill_history` says when Legistar lists no actions for a matter id (#105).
- `district_member` said District 3 was vacant. The Council terms snapshot (NYC Open Data `uvw5-9znb`) is refreshed to
  the City's 2026-12-29 update, which lists Carl Wilson from 2026-05-13. That update also dropped the district from 54
  older terms; BetaNYC keeps the City's earlier number, marks it with `district_note`, and stores it apart from the
  City's rows (`betanyc_kept_districts`). The 54 rows the City repeats are loaded once. The Public Advocate, now in the
  file with no district, does not make a vacant seat "unknown". The update also gives two districts the City had left
  blank: Justin L. Brannan, 43 (2018 to 2021) and 47 (2024 to 2025). Re-run `index` to load it (#28).
- `search_events` and `get_bill_hearings` list meetings on the same day by their time, as `upcoming_events` does, and a
  meeting with no time goes last on its day (#102). Thank you to gastondana627 for the fix (#117).
- council.beta.nyc bill pages show "Passed by the Council" and "Final action" as two dates (#137), and a
  "Disapproved" item no longer has the green badge (#138).

### Added

- `final_action_date` in the same four tools: Legistar's `PassedDate`, unchanged (the archive's `0001-01-01` still
  reads as null).

## [2.13.0] - 2026-12-29

Moves to BetaNYC's shared module 1.8.0.

### Changed in the answers

- `about_data` with no topic is a short list when the full answer is large, because one AI app showed nothing at all for a large answer. `topic` gives one source in full; `topic: "all"` gives every source in full.
- `whats_changed` with no filter and no limit gives the newest entries that fit in 8 KB. It says how many older ones there are, how many of them are corrections, and how to get them.
- News and new-version notes are shown again on the next answer when the one that had them was over 40,000 bytes. The new-version note says how to update.

### Added

- **Short notes from BetaNYC in copies run on a person's own computer** (BetaNYC/mcp-server#158), from the
  public list [mcp-notices](https://github.com/BetaNYC/mcp-notices). Urgent notes go on every answer, errors
  included, as a last text block. News and new-version notes show once per connection, on the first answer after
  the list has been read, and in `about_betanyc`. `BETANYC_NOTICES` is `all` (the default), `urgent` or `off`;
  `off` makes no request. The list is read in the background, at most once an hour. The data in an answer is
  unchanged.

## [2.12.0] - 2026-12-23

### Fixed
- **`list_recent_legislation` called future-dated items "recent".** Legistar dates some
  matters ahead (oversight topics such as `T2026-3041` carry their 2027 hearing date as
  `MatterIntroDate`), and a newest-first sort put them at the top. The live request now asks
  only for matters introduced on or before today (New York), and drops a future date if one
  comes back anyway. `recent_bills`, which the tool falls back to when Legistar is down, now
  stops at today too.
- **Unknown ids and names looked like real empty answers.** `get_event_bills` (unknown
  `event_id`), `co_sponsors` and `get_voting_record` (a name that matches no one, e.g. a
  misspelling), and `vote_breakdown`, `get_bill_history` and `get_bill_hearings` (a file number
  not in the index, or a bare `NNNN-YYYY` for `get_bill_hearings`) now add a note saying the
  lookup found nothing to look up. `get_bill_attachments` says that an empty list does not
  confirm the matter exists, since Legistar answers `[]` for an unknown matter id too. The
  JSON is unchanged.
- **`passed_date` and `enact_date` read `0001-01-01` for bills that had not passed.** The
  archive writes Go's zero time where Legistar has no date; the index now stores it as null.
  Schema version 8: the next index run rebuilds once to clear the old values. Until then,
  `search_bills`, `recent_bills` and `get_matter` read an old zero date as null.
- **`recent_bills` answered an empty list for days the index does not cover.** When the index was
  built before the whole window, the answer now says so and points to `list_recent_legislation`.
  `upcoming_events` with no meetings no longer carries a live-check time, which read as if the
  live calendar had been searched.
- **`vote_breakdown`'s own example failed.** Its description gave `'0001-2024'`, which matches
  three matters and is rejected as ambiguous. It now gives `'Int 0001-2024'` and says a bare
  number can be rejected; `get_bill_hearings` likewise asks for a type-prefixed number.
- **`aggregate_bills` by committee counted "Withdrawn" as a committee.** `results` now holds
  committees only (the same test `list_committees` uses, #118), and other bodies are counted
  apart in a new `not_committees` list. Names are trimmed, as in `list_committees`, so an older
  index's `"... Organizations "` no longer fails to match.

## [2.11.1] - 2026-12-15

### Fixed
- **Live Legistar calls were refused (403) because of the User-Agent.** Since 2026-12-14
  Legistar's edge refuses any User-Agent that carries a web address; ours named the GitHub
  repo. The User-Agent is now `@betanyc/nyc-council-mcp/<version> (beta.nyc)`, also in the
  site build check and `scripts/refresh-member-terms.mjs`. Same fix as
  [jehiah/legislator@057b051](https://github.com/jehiah/legislator/commit/057b0517bf0270c88a7475a2af0215a8db0ffc54).

## [2.11.0] - 2026-12-13

### Added

- **Live tools answer from the local index when Legistar can't be reached (#111, part of #110).**
  On 2026-12-10 at 09:57 ET the Legistar API answered `403 Access Denied` (Akamai's HTML edge
  page, sent before any token is read, also with no token) and legistar.council.nyc.gov failed
  its TLS handshake. In hybrid mode, `get_bill`, `search_legislation_live`,
  `list_recent_legislation`, `get_upcoming_hearings`, `get_council_member`, `get_committee` and
  `get_votes` now answer from `get_matter`, `search_legislation`, `recent_bills`,
  `upcoming_events`, the index's people with district, terms and `curated`, `committee_roster`
  and `vote_breakdown` (the roll call for that event item, mapped to its matter through
  `votes`, `matter_history` or `event_items`). The answer is the local JSON, then a notice that
  Legistar could not be reached, when it was tried (New York time) and when the copy was built,
  then the local source line, last. A local "not found" stays an error, with the notice.
- `isLegistarDown` (`src/legistar.ts`) decides what is an outage: a network error, a timeout,
  an HTTP 5xx, or a 403 whose body is the HTML "Access Denied" edge page
  (`isEdgeAccessDenied`; the real page is `test/fixtures/legistar-down/`). A 400, 401, 404,
  429, a 403 with any other body, and an unreadable reply are answers and never fall back.
- With a local answer to fall back on, the live request is tried once (no retry on 5xx) with
  a 10-second timeout (`LEGISTAR_DOWN_TIMEOUT_MS`) instead of 30, to see whether Legistar is
  reachable; the follow-up agenda requests in `get_upcoming_hearings` keep their own limits.
  After a network error, a 5xx or the edge page (not a timeout: slow is not down), those
  seven tools skip Legistar for 2 minutes (`LEGISTAR_DOWN_MEMORY_MS`, `skipIfDown`) and answer
  from the index at once; any answer from Legistar ends that. Every other tool still tries
  Legistar with its normal 30-second timeout and retries. The agenda fan-out in
  `get_upcoming_hearings` does not set the memory: one missing agenda is not an outage.

### Fixed

- **`list_committees` lists only committees, with trimmed names, and answers fast (#118).**
  It listed every body a bill was ever referred to, so `Withdrawn` (where Legistar parks
  withdrawn bills), `City Planning Commission` and `City Council` appeared as committees. The
  index keeps only Legistar's `BodyName`, not a body type, so caucuses, delegations, task forces
  and the full Council are dropped by `classifyBody` (`src/roles.ts`), and `Withdrawn` and
  `City Planning Commission` by name. Any other body is kept, because some real committees lack
  the word "committee" (the 1998-2001 "Parks, Recreation, Cultural Affairs, and International
  Intergroup Relations", 216 bills). Names are trimmed in the query, so `"... Intergroup Organizations "`
  with a trailing space is one committee with `"... Intergroup Organizations"`, not two. The
  index build now trims `body_name` for bills, events and matter history too (it already
  trimmed the committee names in roles); an index built before this has the spaces, and the
  query trims them until it is rebuilt. The query counted bills and meetings by joining every
  bill to every meeting of its body, about 7 seconds on 2026-12-13's index (22,000 bills,
  17,600 meetings); it now counts each table once and joins the totals, about 70 ms, with the
  same numbers. The source line after the JSON is unchanged: it has been a separate content
  item since 2.10.0, and a client that joins the items shows it after the `]`.

### Changed

- A live tool with no local answer (`get_bill_attachments`, and every live tool in live-only
  mode) now says "Legistar is down", when it was tried and which local tools still work,
  instead of the bare HTTP status. The edge's HTML page is named, not repeated.
- **Needs Node 22.13 or newer.** `engines.node` is now `>=22.13` (was `>=18`), so the server
  can later use the built-in `node:sqlite`, which needs no flag from Node 22.13. CI drops Node
  20, which reached End-of-Life on 2026-04-30, and tests Node 22.13.0 (the floor), 22.x and
  24.x on Ubuntu, and 22.x on Windows.

## [2.10.1] - 2026-12-09

### Fixed

- **Meeting times (#107).** The local index had no time of day for any meeting: the
  jehiah/nyc_legislation archive has no `Time` field and puts the time in `Date`, as New York
  local time with its offset (`"2026-11-19T13:30:00-05:00"`), and the indexer read `Time` and
  cut `Date` to the day. Since the local index was added (2.0.0, 2026-05-26), `events.time`
  was null for all 17,587 meetings. The indexer now reads the clock from `Date` as written
  (no time zone conversion) into Legistar's own `EventTime` shape, `"1:30 PM"`. Midnight or an
  unreadable `Date` is not listed, never guessed.
- `upcoming_events`, `search_events` and `get_bill_hearings` give each meeting's `time`; a
  missing one reads `"time not listed"` instead of `null`. `get_bill_hearings` gained the
  `time` field. `upcoming_events` puts meetings on the same day in clock order.
- `get_event_bills` now names its meeting: `date`, `time` and `body_name` beside `event_id`
  (null when the index does not have the meeting).
- `get_upcoming_hearings` (summary shape): `EventDate` is the day alone (`"2026-11-19"`), since
  Legistar's `EventDate` always carries a midnight clock that read as a midnight meeting; a
  blank `EventTime` reads `"time not listed"` instead of disappearing. `detail: "full"` is
  unchanged.

### Changed

- `SCHEMA_VERSION` 6 → 7, with no table change, so the next `nyc-council-mcp index` rebuilds
  the index once in full and every existing meeting gets its time. Nothing to run by hand.

## [2.10.0] - 2026-11-19

This release was called 2.9.1 while it was built. It adds features (source lines, list notes,
tool annotations, an eval set), so it is a minor release, 2.10.0. There is no 2.9.1 release.
Moves to BetaNYC's shared module 1.4.0 (BetaNYC/betanyc-ai-workspace#1672), then 1.5.2
(epic #95, below).

### Changed

What an existing caller gets back differently from 2.9.0 (#96 to #100). No tool was removed
or renamed, no argument was removed or made required, and each answer's first content item is
the same JSON as before, apart from the first point and the meeting order (see Fixed):

- `get_upcoming_hearings`: a meeting whose agenda could not be fetched has `EventItems: null`.
  In 2.9.0 it had `EventItems: []`, which read as an empty agenda. Code that reads
  `EventItems.length` must allow for `null`. With `include_agenda: false`, `EventItems` is
  still `[]`.
- Every list tool's `limit` must be a whole number, 1 or more; anything else is refused with a
  plain error. In 2.9.0 the local list tools other than `get_event_bills` passed it to SQLite:
  `limit: 0` gave an empty list and a negative `limit` gave every row.
- A `limit` over a tool's maximum is lowered to the maximum, with a note. In 2.9.0,
  `search_legislation`, `search_bills`, `get_event_bills`, `list_recent_legislation` and
  `search_legislation_live` refused it, and the other local lists had no maximum.
- Answers have more content items after the JSON: notes (a lowered `limit`, "more are
  available", missing agendas, a status not checked live, the search order) and a source line,
  always last. In 2.9.0 most live answers were one item; local answers had one source line,
  whose wording changed.
- Errors are one plain sentence with a next step. A bad argument no longer returns zod's JSON
  list of issues.
- `about_data`: `figures_official` is now `false` for `live` and `events` (it was `true`),
  because BetaNYC changes that data (see `DATA-SOURCES.json`). Its fields are the same.

The details:

- `src/betanyc-tools.ts`, `scripts/whats_changed.py`, `scripts/mcp_shared/data-sources.schema.json`
  and `scripts/tests/catalog_validate.py` are BetaNYC's shared module 1.4.0, copied in
  unchanged. `about_data` gives each source one of three answers on whether it is official,
  each naming the source, its publisher and a link: "Publisher: … BetaNYC did not modify it",
  "BetaNYC modified this data: …" or "BetaNYC produced this". The server instructions name the
  three answers instead of `figures_official`.
- `DATA-SOURCES.json` for 1.4.0:
  - `live` is modified by BetaNYC (steps `cleaned`, `reshaped`): member profile links the
    Council's record gets wrong are corrected from a checked list, a link two members share is
    flagged, and upcoming-hearing summaries cut item titles longer than 300 characters. Its
    caveat no longer says every other value is passed on as returned.
  - `bills` and `votes`, `events`, and `committees` were all "NYC Council Legistar" with one
    link. Each now names and links its Legistar page: "NYC Council Legistar: Legislation"
    (`Legislation.aspx`), "…: Calendar" (`Calendar.aspx`), "…: Committees" (`Departments.aspx`).
  - `districts`: the source is named by the dataset's own title, without its id.
  - `social`: the source name no longer has ";" (1.4.0 rejects it); how the account is
    checked stays in `how_gathered`.
- `data.json` rebuilt. 2.10.0 in `package.json`, the lockfile and `server.json`.

MCP practices (epic #95):

- Shared module 1.5.2 (BetaNYC/betanyc-ai-workspace, commit bbc1671; raw file SHA-256
  `bcc117e77c16479cca3f5cc96cf66984e821f12599cb6f4533d05dbcd18b2b33`, 125,208 bytes; stamp hash on
  its line 2 `eb29cbfb9f6cf4198f84e558e07c7b70cd19b243f292799c8912a39f9479c9aa`), `scripts/whats_changed.py` and
  `scripts/mcp_shared/data-sources.schema.json` 1.4.1, copied in unchanged (#81). It replaces 1.5.1
  (commit 17938f2, raw file SHA-256 `567838e0…`, stamp hash `e1e15642…`), which this branch
  first took. Since 1.5.0: `assertEveryToolAnnotated` also requires `readOnlyHint: true` and a
  title; `provenance()` gives a live answer's fetch time in New York time to the minute, and
  takes `changedByBetanyc` to say, in `about_data`'s own sentences, that BetaNYC modified or
  produced the data; `toolError` drops stack-frame lines from the message and caps it at 1,000
  characters; the new `errorSummary()` gives the first plain line of an unknown error, which this
  server now uses wherever it passes on an error it did not write.
- Every tool declares `annotations`: a title, `readOnlyHint: true`, and `openWorldHint` (true
  for the live Legistar tools and `upcoming_events`, which checks status live with a token;
  false for the rest) (#82). A test fails if a tool lacks them.
- A test caps the size of the tool list plus the server instructions at 31,000 characters
  (29,678 today) (#89).
- Requests to the Legistar Web API have a 30-second timeout, a User-Agent naming the package
  and version, and up to two retries on 429 or 5xx that honor `Retry-After` (waits over 10
  seconds are not shortened: the call fails and says so) (#83). `scripts/refresh-member-terms.mjs`
  gets the same, with a 60-second timeout for its one large request.
- Every failure is a plain sentence saying what went wrong and what to try: a bad argument no
  longer returns zod's JSON list of issues, and a Legistar error names the HTTP status, a next
  step, and up to 500 characters of what Legistar said (`toolError`) (#92).
- The Legistar token, which Legistar takes only as a URL parameter, is removed from every error:
  no error built for a request carries its URL, and anything the network layer or Legistar says
  is scrubbed of the token (#87). Tests send failures that echo the token through every live
  tool.
- Every data answer ends with a source line with a link (#84) and an as-of (#85). Live answers:
  `provenance()` from the shared module, naming the Legistar Web API, the time it was fetched,
  and the Council's Legislation, Calendar, Departments or People page (`src/tools/source-links.ts`).
  Local answers: the existing source line (index build time and archive commit) now ends with
  the same kind of link, and `district_member` and `get_member_roles` add the council terms
  file's fetch date.
- Lists (#86): `search_events` (max 100), `recent_bills` (200), `upcoming_events` (200),
  `get_voting_record` (500) and `co_sponsors` (100) get a maximum, as `search_legislation` and
  `search_bills` (100) had. A whole-number `limit` above it is lowered to it, and the answer
  says so ("limit 150 is over this tool's maximum of 100, so 100 was used."); a `limit` under 1
  or not a whole number is refused with a plain message. `get_event_bills` (500) and the live
  `list_recent_legislation` and `search_legislation_live` (50) lower a too-big `limit` the same
  way; before, they refused it. Every list tool fetches one more row than its limit and, when there
  are more, adds "Showing the first N results; more are available" and how to get the rest, as
  a second text item; the JSON stays an array. `get_upcoming_hearings` says so when it hits
  Legistar's 50-meeting cap, and `get_committee` when more than 10 committees match.
  `upcoming_events` keeps that note when it checks status live.
- Server instructions carry the text several tools shared (#94): the `curated` block's contents,
  that local tools need no `LEGISTAR_TOKEN`, and that every answer ends with a source line.
  `get_council_member` and `get_member_roles` no longer repeat the curated explanation, and five
  local tools drop "No token needed." A test fails on any sentence repeated across tools.
- `data/SHA256SUMS` (#90): a SHA-256 checksum for each shipped data file, written by
  `scripts/data-checksums.mjs` and by `refresh-member-terms.mjs`. Shipped in the package. The
  refresh workflow must also `git add data/SHA256SUMS` (a maintainer change: see #90).
- Live tests moved to `test/live/` (#91), run by `npm run test:live`, never by `npm test` or CI.
  `LEGISTAR_LIVE_URL_TEST` is gone.
- Evaluation set (#88): `eval/questions.json`, 12 questions with answers from the primary
  record, `npm run eval` (`scripts/eval.mjs`), results in `eval/runs/`. CI runs the 5 the
  shipped data can answer.
- `test/stdout.test.mjs` (#93): in live-only and local-only mode, every stdout line is a
  JSON-RPC message and the mode line goes to stderr.
- Review fixes (epic #95):
  - Live answers' source line says the answer is a copy BetaNYC modified (it fixes known-bad
    member profile links and shortens long hearing titles) and that Legistar is the official
    record, as `about_data` says for the live source.
  - A live `get_council_member` answer's source block names every source in it: Legistar; with
    an index, the council terms file (NYC Open Data uvw5-9znb) with its fetch date and link; and
    that the `curated` block is BetaNYC's and not an official record. `get_member_roles`' source
    line says the same about its `curated` block.
  - `get_council_member` and `get_member_roles` say again, in a few words, that the `curated`
    block is not official records. Tool list plus instructions: 30,068 characters (cap 31,000).
  - `get_upcoming_hearings` fetches agendas at most 5 at a time. Inside that fan-out a 429 is
    not retried: no more agenda requests are sent, and the answer keeps the agendas it has and
    names each meeting whose agenda is missing, and why. Before, up to 50 requests went at once,
    each retrying a 429 twice, and a failed agenda was left empty with no note.
  - A timeout or a bad body while reading Legistar's reply is now a plain error, like a failed
    request.
  - `get_council_member` says "Showing 10 of M" when more than 10 members match.
  - Content blocks come in a fixed order: the JSON, then any notes (a lowered `limit`, "more are
    available", a status not checked live, missing agendas), then the source line, always last.
  - Tests: the open-world tools are an explicit list per mode, and every local tool must answer
    in the source-line test, with no silent skips.
  - `package.json`'s description has its em dash back as the character itself.
- Review fixes, round 2 (epic #95):
  - `get_upcoming_hearings` no longer gets slow when Legistar is down. Inside the agenda fan-out
    no request is retried (429 or 5xx); after the first one fails, for any reason, no more are
    sent; and all agendas share a 20-second budget, after which the rest are listed as "out of
    time". With 50 meetings all answering 503, a review measured 150 requests and 30 seconds
    (it could reach about 200 seconds); now it is at most 5 requests, at once.
  - A meeting whose agenda could not be fetched has `EventItems: null` (unknown), not `[]`,
    which read as "nothing on the agenda". The note still names it and says why.
  - `get_event_bills`, `list_recent_legislation` and `search_legislation_live` lower a too-big
    `limit` to their maximum and say so, like every other list (above).
  - Every local answer's source line says, in `about_data`'s own words (`provenance()` with
    `changedByBetanyc`), that BetaNYC modified the data and how, that this copy is not the
    official record, and the official record (the Council's Legistar page, or the City's terms
    dataset for `district_member`) with a link. It still names `jehiah/nyc_legislation` and the
    commit the index was built from, and when it was built.
  - `DATA-SOURCES.json` says exactly what the index build changes, where it said "values
    unchanged": history dates lose their trailing Z; committee names, role titles and member
    types are trimmed; rows with no ID are left out (sponsors, votes, attachments, meetings and
    agenda items, office records, terms); dates are cut to the day; a bill with no title takes
    its name; a district that is not a number becomes null. The steps now include `cleaned` and
    `filtered`, and the districts credit line no longer says "used as published". `data.json`
    rebuilt.
  - In hybrid mode `upcoming_events`' source block also names the live Legistar API, with the
    time it was fetched, because `agenda_status` comes from it.
  - `search_legislation` ends with one line saying its order is BetaNYC's own ranking weights
    and, with `agency`, that the agency filter is BetaNYC's own phrase list
    (`src/agencies.ts`), not an official classification. `DATA-SOURCES.json` says the same.
  - Errors: the failed live check in `upcoming_events` gives one plain line with the token
    removed. The steps that run after a tool (the live status check and its SQL, the source
    line, `get_council_member`'s curated block, terms and sources) now run inside the same
    guard, so a throw there is a plain error answer, not a protocol error.
  - Tool list plus instructions: 30,244 characters (cap 31,000).

### Fixed

Found in a live check against the Council's Legistar API on 2026-11-19, before release:

- `get_upcoming_hearings` lists meetings on the same day in time order. Legistar's `EventDate`
  has no time, so `$orderby=EventDate` left a day's meetings in no useful order: on 2026-11-19
  the 1:30 PM Stated Meeting came before the 10:00 AM hearings. The server now sorts by date,
  then `EventTime`; a meeting with no readable time goes last on its day. Agendas are fetched in
  the same order. Reordering the publisher's rows is a change, so `DATA-SOURCES.json` (topic
  `live`, and so `about_data`) and `get_upcoming_hearings`' source line say that BetaNYC puts
  meetings on the same day in time order because Legistar's meeting date has no time. The
  `events` topic now says how the local index orders its meeting lists (`search_events` and
  `get_bill_hearings` newest day first, `upcoming_events` soonest day first, `get_event_bills`
  by agenda item ID; no set order within a day). `data.json` rebuilt.
- `get_votes` with no votes adds a note: the item may not have been voted on yet, or it was not
  a roll call. Before, the answer was only `[]`, which could read as "nobody voted". The JSON is
  still the first item and still an array.

## [2.9.0] - 2026-11-13

### Added
- **`whats_changed` and `about_betanyc`, BetaNYC's two shared tools
  ([#75](https://github.com/BetaNYC/nyc-council-mcp/issues/75)).** `whats_changed` answers
  "what changed in this server?" from the new [`WHATS-CHANGED.md`](WHATS-CHANGED.md), with
  `since`, `tag` (Site, Data, MCP, Correction) and `limit`. `about_betanyc` says who built the
  server (BetaNYC, a project of the Fund for the City of New York), how to report a bug or ask
  for a feature, and which shared module version it runs. Both work in every mode, need no token
  or index, and make no network call. The server's MCP instructions now point AI apps at them.
- **`about_data` gives BetaNYC's contact address
  ([#77](https://github.com/BetaNYC/nyc-council-mcp/issues/77)).** Every answer now carries
  `contact_email` (lab@beta.nyc, from `DATA-SOURCES.json`) and the line "Questions or error
  reports about this data, to BetaNYC: lab@beta.nyc".
- **`WHATS-CHANGED.md`**, the plain-language history for journalists and community board
  staff, backfilled from this changelog and the merged pull requests back to 1.0.0, with every
  correction and what to re-check. It ships in the package. CI checks it on every pull request
  (`whats_changed.py check --base-ref`: format, dates, append-only, and an entry for every
  version bump).

### Changed
- **Shared module 1.3.7.** `src/betanyc-tools.ts`, `scripts/whats_changed.py` and the
  about-data validator kit are BetaNYC's shared 1.3.7 files, copied in unchanged
  (`whats_changed_drift.py compare`: CURRENT). `about_data` answers gain `contact_email`,
  `left_out` and, under `report_errors`, `in_the_data_handled_by` and `in_these_figures`. Where
  BetaNYC changed or curated the data, answers say "This data is BetaNYC's, derived from it, not
  an official … record" and "Report an error in this data to BetaNYC" (1.3.7's wording, which
  fits text as well as numbers). `data.json` was rebuilt: each BetaNYC dataset's contact now says
  where to report an error in BetaNYC's data and where to report one in the original records.
- **`src/betanyc.ts` is gone, and no wrapper replaces it.** It hid the pointers to
  `about_betanyc` and `whats_changed` until this release registered them. `src/server.ts` now
  wires the shared module directly. With no `LEGISTAR_TOKEN`, the live source still says "not
  available on this server: the live Legistar API is not set up (no LEGISTAR_TOKEN)" (#67),
  now through the module's own `unavailableSources` option (added in shared module 1.3.6).
- **`about_data` no longer returns `this_server`**, or the line "This server: live Legistar API
  … local index …" after its answer. Whether the live API is set up shows in the live source's
  `as_of`; whether there is a local index shows in each local source's `as_of`.
- `about_data`'s "who built this" now points to `about_betanyc` instead of repeating it.
- **The district list's error route names NYC Open Data.** Errors in the City's Council terms
  file (`uvw5-9znb`) go to NYC Open Data's contact form; `about_data` and `data.json` said to
  report them to the New York City Council. `DATA-SOURCES.json` now names NYC Open Data
  (`report_errors.upstream_name`, shared module 1.3.7).
- The 2.6.0 heading below now carries its publish date, 2026-07-27. It said "unreleased", but
  the release workflow published 2.6.0 that day.

### Release
- **The release workflow runs both release checks before `npm publish`
  ([#76](https://github.com/BetaNYC/nyc-council-mcp/issues/76)):**
  `whats_changed.py check WHATS-CHANGED.md --release` (fails while an `Unreleased:` entry is
  left) and `whats_changed.py about-data check DATA-SOURCES.json --release` (fails while the
  catalog contact is the placeholder). Before the tag, date the `Unreleased:` entry in
  `WHATS-CHANGED.md` and this heading in the same commit.

## [2.8.0] - 2026-11-13

### Added
- **`about_data`: ask where the data comes from
  ([#48](https://github.com/BetaNYC/nyc-council-mcp/issues/48)).** A new tool, available in
  every mode, answers "where does this come from?", "how current is it?" and "who made
  this?". It names BetaNYC and the Fund for the City of New York, the repo, the license and
  how to send a correction. For each kind of data it gives the source, whether the data is
  official or curated by BetaNYC, how it was gathered, and its date on this server (index
  build time, district snapshot, curated check dates). The server's MCP
  `instructions` tell AI apps to call it when someone asks about sources. A test fails if a
  new tool ships without a documented source.
- **`about_data` now runs on BetaNYC's shared module and `DATA-SOURCES.json`.** The
  sources are listed once, in [`DATA-SOURCES.json`](DATA-SOURCES.json), and the tool and a
  DCAT-US 3.0 catalog, [`data.json`](data.json), are both made from it; both ship in the
  package. Each source now also gives its publisher, what BetaNYC changed, terms of use and a
  credit line, where to check a figure and where to report an error. `topic` is a kind of
  data or a tool name (`get_council_member` covers everything about a member). CI checks the
  file, the catalog, and that every tool has a source.
- **Committees, chairs, caucuses and delegations for every member
  ([#28](https://github.com/BetaNYC/nyc-council-mcp/issues/28), first of its four
  layers).** The indexer now keeps each person's Legistar `OfficeRecords` (6,027 rows over
  171 bodies), sorted into committees, caucuses, party conferences, borough delegations and
  task forces, each with a role (chair, vice chair, leader, member) and start/end dates. Two
  new local tools: **`get_member_roles`** ("which committees does she chair?") and
  **`committee_roster`** ("who sits on Technology?"), each for today, a past date, or the
  whole history. Answers name their source. A conference or caucus is reported as a
  membership only: party is never inferred from it.
- **Party, Wikidata/Wikipedia and office social accounts, curated
  ([#28](https://github.com/BetaNYC/nyc-council-mcp/issues/28) layers 3 and 4,
  [#37](https://github.com/BetaNYC/nyc-council-mcp/issues/37)).** Three hand-checked files in
  `data/` cover the 51 sitting members, joined on person ID. `get_council_member` and
  `get_member_roles` return them in a `curated` block labeled "not an official record".
  - **Party** is every ballot line the member won on, copied from Board of Elections
    certified results. NYC has fusion voting: 30 of 51 won on two lines. Party is never
    taken from a caucus or from Wikidata.
  - **Wikidata and Wikipedia:** every row was re-checked, and District 3 now has Carl Wilson.
  - **Social accounts** are office accounts only, on Bluesky (15), Instagram (35), Threads (19)
    and LinkedIn (none found). An office account linked from council.nyc.gov, or listed in the
    Council's Bluesky starter pack after personal and campaign accounts are screened out, is
    "verified" (49). One identified only by its own bio is "likely" (20).
  - Each fact keeps its source and check date. A blank stays null. Rules: `data/README.md`.
- **Council districts and terms
  ([#28](https://github.com/BetaNYC/nyc-council-mcp/issues/28), second layer).** The
  package now ships a dated copy of NYC Open Data
  [`uvw5-9znb`](https://data.cityofnewyork.us/d/uvw5-9znb) (558 terms, 215 people, 1999 to
  now) in `data/council-member-terms.json`. The indexer loads it offline, with no token. It
  joins on Legistar's person ID, never on names. New local tool **`district_member`**: who held
  a district on a date. A seat nobody held that day is `vacant`, with the last member as
  `previous`, never as current. `get_member_roles` now returns `district` and every term, and
  in hybrid mode `get_council_member` does too. When a seat looks vacant, the answer also names
  anyone Legistar lists as a Council Member who is missing from the City's file. On 2026-11-12
  that is Carl Wilson, from 2026-05-13, in a file last updated 2026-04-10. A monthly workflow
  re-fetches the file and opens a PR when the City's rows change. The version guard now
  counts the snapshot as shipped code.
- **Search the full text and summaries of legislation; Local Law numbers, versions and
  attachments ([#31](https://github.com/BetaNYC/nyc-council-mcp/issues/31)).** Local search
  now covers each matter's summary and full text, not only its title and sponsors. A title
  hit still ranks above a body hit. Search rows carry `version` (`*` is the original text)
  and `local_law` (null unless enacted). New local tool **`get_matter`**: one matter by file
  number or Local Law number, with its summary, version, Local Law number, attachments
  (`[]` when none) and, on request, its full text. No token needed.
  - **Size, on the record:** a full build of the 2026-11-11 archive goes from 954 MB to
    1,024 MB (+70 MB). The search index grows from 7 MB to 46 MB, and the new attachments
    table (161,711 rows) takes 28 MB. The text is not stored twice: `text`, `summary`,
    `version` and `local_law` are virtual generated columns over the stored source JSON.
  - **Schema v6.** The next `index` run rebuilds the corpus in full by itself (about 25
    seconds on the real archive). Until then, an index built by older code keeps working:
    search returns null `version`/`local_law`, and `get_matter` says to re-index.
- **`get_bill_attachments`** (live, needs `LEGISTAR_TOKEN`): the files attached to a
  matter, from the documented `GET /matters/{MatterId}/attachments` endpoint
  ([#45](https://github.com/BetaNYC/nyc-council-mcp/issues/45)). Each row has a name
  and a direct download link. Checked 2026-11-12: Res 0551-2026 returns the same 7
  files its website page lists, and the files match byte for byte.

### Fixed
- **Fixes from an independent review of this release (2026-11-12,
  [#48](https://github.com/BetaNYC/nyc-council-mcp/issues/48)).**
  - `district_member` no longer calls a seat vacant when the City's file lists someone serving
    that day with no district (52 rows). The seat is now `unknown`, with those people listed.
    Overlapping terms are all shown. An index with no terms loaded is an error.
  - `get_member_roles` and `committee_roster` on an index not yet rebuilt now say "re-run the
    indexer" instead of answering that a member sits on nothing.
  - `upcoming_events` no longer reports meetings as missing from the index when they were only
    past `limit`.
  - `get_matter` finds a Local Law however it is written ("2009/1", "Local Law 1 of 2009").
  - The `curated` block now shows each fact's `status` and `second_check`.
  - `get_voting_record` rows carry `person_name`.
  - Vote and history times are New York local time, without the archive's false "Z".
  - Impossible dates such as 2026-02-30 are rejected.
  - A server started on an old index notices the nightly rebuild without a restart.
  - CI and the version guard now cover every shipped data file. The monthly terms refresh starts
    CI on its own PR and never reuses a branch name.
- **Empty answers now say why (full pre-release test run, 2026-11-13,
  [#48](https://github.com/BetaNYC/nyc-council-mcp/issues/48)).**
  - A member the City's terms file does not list (Carl Wilson, District 3, on 2026-11-13) gets a
    `terms_note` in `get_council_member` and `get_member_roles` instead of a bare empty list.
  - `get_council_member` with no match adds a note that it searches active members only.
  - A `LEGISTAR_DB_PATH` that points to a missing file is named at startup, instead of "No data
    source configured".
  - `search_legislation_live` answers a bad argument or a Legistar failure with an error
    message, not an MCP protocol error.
  - `index` adds an "Index now holds" line with the rows stored. The "Indexed" line counts
    records read, which can be higher when the archive holds one matter in two files.
- **Retired the Maloney profile-link override
  ([#38](https://github.com/BetaNYC/nyc-council-mcp/issues/38)).** The Council fixed the
  record upstream: on 2026-11-12 the Legistar API returned Council Member Maloney's own
  profile page, so the 2.7.0 workaround is removed. The override mechanism stays, with an
  empty list, for the next upstream error.
- **`upcoming_events` no longer shows a called-off meeting as on
  ([#42](https://github.com/BetaNYC/nyc-council-mcp/issues/42)).** Legistar changed event
  22725 to Deferred without updating its last-modified time, so the archive kept "Final".
  On 2026-11-12, 10 of 658 meetings in 2026 differed this way. With `LEGISTAR_TOKEN` set,
  `upcoming_events` now checks each meeting's status with one live request
  (`status_checked_live`, plus `agenda_status_index` when they differ), and a note lists
  meetings the index does not have yet. If the live call fails, the index's answer stands
  and the note says so.
- **Local answers say how old their data is
  ([#25](https://github.com/BetaNYC/nyc-council-mcp/issues/25)).** Every answer from the
  local index ends with a source line: when the index was built and which archive commit
  it came from. The indexer now records `archive_commit` and `archive_commit_date`. With no
  token, the line also says the answer was not checked live, and that an empty answer
  means "not in this index". The hard-coded "may be 1–7 days stale" guess is gone.
- **`get_voting_record` says when each vote happened
  ([#41](https://github.com/BetaNYC/nyc-council-mcp/issues/41)).** Rows now carry
  `vote_date`, `vote_action` and `vote_body` from the matter's history, and are ordered
  by vote date, not by the bill's intro date. Before, a 2024 bill voted on in 2026 read
  like an old vote. The future `intro_date` in the report came from Legistar itself
  (MatterIntroDate), which has since been corrected upstream.
- **Member names match the way people type them
  ([#40](https://github.com/BetaNYC/nyc-council-mcp/issues/40)).** `get_council_member`,
  `get_voting_record` and `co_sponsors` found nobody for "Carmen De La Rosa", because
  Legistar stores "Carmen N. De La Rosa". About 30 of 181 active Legistar people have a
  middle initial, a trailing or double space, or an accent ("Amanda C. Farías"). Names
  now match word by word, in any order, ignoring case, accents, middle initials and
  extra spaces. Every word you type must match, so "Carmen De La Rosa" no longer
  matches "John LaRosa". `get_council_member` now fetches the active members and
  matches in code, because Legistar's search cannot ignore accents.
- **`legistar_url` now works for every matter type, not just Introductions
  ([#45](https://github.com/BetaNYC/nyc-council-mcp/issues/45)).** Resolutions, Land
  Use, M, T and the rest were always `null`. The link is now
  `https://legistar.council.nyc.gov/gateway.aspx?M=L&ID={MatterId}`, which redirects
  from the WebAPI id to the right `LegislationDetail.aspx` page. Checked live on five
  Resolutions/T-items and an Introduction. `gateway.aspx` is not in Granicus's API
  docs; the README says so.

### Changed
- **Dependencies: zod 4 and MCP SDK 1.32.2 or later; `npm audit` reports 0 vulnerabilities.**
  The 2.7.1 lockfile pinned SDK 1.29.0 and zod 3.25.76, and `npm audit` flagged 9 issues. Most sat
  in the SDK's HTTP transports, which this stdio server does not use. zod had a memory-exhaustion
  advisory fixed only in zod 4 (GHSA-mrhx-c7xc-m3w5).
- **The copyright line names BetaNYC as a project of the Fund for the City of New York**
  (LICENSE and README), BetaNYC's standard wording. The license itself is unchanged (MIT).
- **README follows the shared BetaNYC MCP layout
  ([#35](https://github.com/BetaNYC/nyc-council-mcp/issues/35), this repo only).** What it
  does and a quick start come first; setup, configuration, tools, how it works, known
  traps, testing and releases follow in the same order as the other servers will use.
  New: badges, a "What it does" section with corpus counts, a "Notes and limitations"
  section, and a "Testing and CI" section. No content was removed.
- **`search_legislation` is now the main name, and `search_bills` the alias
  ([#21](https://github.com/BetaNYC/nyc-council-mcp/issues/21)).** The tool returns every
  matter type, not only bills, so the old main name misdescribed it. Both names still work
  and return the same results; the alias's definition is now built from the main one, so
  the two cannot drift.
- **Cleanup carried over from the stale PR #7
  ([#36](https://github.com/BetaNYC/nyc-council-mcp/issues/36)).** The archive is walked
  with a plain directory read instead of `fast-glob`, so that dependency is gone. On the
  real archive it finds the same files (254 people, 21,803 matters, 17,532 events). Paths
  are never parsed as patterns, so the Windows and "(x86)" path bugs from #12 cannot come
  back. The 21 copied answer wrappers are one shared helper. Still supports Node 18.
- **`get_event_bills` is paged
  ([#29](https://github.com/BetaNYC/nyc-council-mcp/issues/29)).** It now returns
  `{ event_id, total, offset, limit, items }` instead of a bare array, 50 items per page by
  default (max 500). One stated meeting (event 22592) has 178 items; the first page is
  now about 28 KB instead of about 85 KB, and `total` says there is more.
- **`get_upcoming_hearings` returns a short shape by default
  ([#22](https://github.com/BetaNYC/nyc-council-mcp/issues/22)).** Per meeting: date, time,
  body, location, agenda status and links. Per agenda item: its id (the one `get_votes`
  takes), matter file, name, type and status, `legistar_url`, and a title cut at 300
  characters (`EventItemTitleTruncated: true` when cut). Null fields are dropped. On
  2026-11-12 the next 14 days came to 161 KB instead of 470 KB. `detail: "full"` returns the
  old payload unchanged.
- Introductions now link through `gateway.aspx` too, not intro.nyc, so one rule
  covers every type.
- `get_bill_hearings`, `get_event_bills` and `get_voting_record` rows now include
  `matter_id`, the id the link is built from.

## [2.7.1] - 2026-11-09

### Added
- **Listing in the official MCP Registry as `io.github.BetaNYC/nyc-council-mcp`.**
  `package.json` carries `mcpName`, which the registry checks on the published npm
  package, so this release exists to put it there. `server.json` is the listing; a new
  `publish-mcp.yml` workflow publishes it after the Release workflow succeeds, logging in
  with GitHub OIDC (no stored secret). The Release workflow now fails if `server.json`
  and `package.json` disagree on version or name.
- **`glama.json`** names the maintainer so the Glama listing can be claimed.

No change to the server's behavior or tools.

## [2.7.0] - 2026-10-11

### Fixed
- **Fixes the empty index on Windows
  ([#12](https://github.com/BetaNYC/nyc-council-mcp/issues/12)); covered by a new
  windows-latest CI job.** Glob patterns were built
  with `path.join(archiveRoot, ...)`, which emits backslashes on Windows; fast-glob reads
  those as escape characters, so nothing matched and `index` reported
  `bills=0 events=0 people=0 errors=0` as if it had succeeded. The archive root is now
  passed as fast-glob's `cwd` with POSIX relative patterns, as fast-glob's README
  prescribes. The same bug affected archive paths containing glob syntax (`(x86)`,
  `[...]`) on every OS. Thanks to NewDestinyDan and BenWeinbergNYC for the diagnosis.
- **`index` fails loud on an empty archive.** Zero matching files across the archive now
  throws before the database is opened (exit 1, existing index untouched), and a source
  directory that exists but matches nothing is warned about on stderr.
- **`get_council_member` no longer returns another member's Legistar profile**
  ([#38](https://github.com/BetaNYC/nyc-council-mcp/issues/38)). The Council's Legistar
  record for Virginia Maloney (PersonId 7894) carries Elsie Encarnación's `PersonWWW2`.
  A dated override list (`PERSON_WWW2_OVERRIDES`) corrects known-bad upstream links, only
  while upstream still carries the bad value, and keeps the original in
  `PersonWWW2_upstream` with a `PersonWWW2_warning`. Any `PersonWWW2` shared by two people
  in one result is flagged.

### CI
- A `windows-latest` / Node 22.x job runs the full build and test suite (#12).

## [2.6.0] - 2026-07-27

### Added
- **Roll-call votes and matter history are indexed from the archive**
  ([#30](https://github.com/BetaNYC/nyc-council-mcp/issues/30)). One traversal of each
  matter's `History[]` now populates two tables: `votes` (one row per member entry in a
  roll call, from `History[].Votes`) and a new `matter_history` (one row per action — the
  matter's timeline). Both come from the local archive, so no network and no
  `LEGISTAR_TOKEN` are involved, and indexing covers all three matter trees —
  `introduction`, `resolution`, and `land_use` (the densest vote source, ~80–98% of Land
  Use matters carry a roll call). `History[].ID` is the `EventItemId` and each
  `Votes[].ID` is the `PersonId`, both verified against the live endpoints. This resolves
  [#19](https://github.com/BetaNYC/nyc-council-mcp/issues/19) — the `votes` table is no
  longer empty, so the named-error guard shipped in 2.5.0 stops firing.
- **`get_bill_history` now has a local path** and, like every sibling tool, accepts a
  type-prefixed **file number** (e.g. `Int 1122-2024`) instead of demanding a numeric
  matter id. It answers from `matter_history` in chronological order with no token. The
  live variant remains for live-only mode and freshness.

### Changed
- **`vote_breakdown` returns roll calls grouped by event item, each with a positions-only
  tally.** A matter decided in committee and then in full Council returns both roll calls
  separately; the tally counts positions (Affirmative / Negative / Abstain) and **never**
  `COUNT(*)`s the rows, so an Absent member is not scored as a vote (the `Res 0540-2026`
  committee roll call tallies 14–1 across 17 recorded entries). `vote_breakdown` and
  `get_voting_record` now join `votes.matter_id` to `bills.matter_id` instead of
  `event_items.file_number` (NULL in every row), removing the dependency on #26. A bare
  file number that matches both an `Int` and a `Res` is rejected, naming each (as #27 did
  for `get_bill`).
- **`SCHEMA_VERSION` is now 5.** The `votes` primary key changed from a source-less
  `vote_id` to the natural `(event_item_id, person_id)` (unique within a roll call, and
  idempotent on re-index). A full rebuild now drops and recreates the data tables before
  indexing, so the new DDL is actually applied to an existing corpus — `CREATE TABLE IF NOT
  EXISTS` alone would have silently kept the old `votes` table. A corpus built under schema
  4 is detected as stale and rebuilt automatically on the next index run.

### Fixed
- **`get_bill` with a bare file number no longer hides matters of another type**
  ([#27](https://github.com/BetaNYC/nyc-council-mcp/issues/27)). Legistar's `MatterFile`
  values are type-prefixed, so a bare `NNNN-YYYY` was probed against `Int`, `Res`, `LU` in
  order and the **first** hit was returned. A number that exists as more than one type
  resolved to whichever prefix was tried first: `0540-2026` returned `Int 0540-2026` (an
  Introduction still in committee) and silently hid `Res 0540-2026` (the *adopted* FY2027
  contract-budget resolution) — the wrong matter, with nothing signalling the other exists.
  A bare number now probes every prefix in parallel; a single match returns that matter,
  and an ambiguous one (more than one match) is **rejected** with an error naming every
  match, so the caller re-calls with the exact type-prefixed file number. A type-prefixed
  input is unambiguous and still costs exactly one request. The success shape is unchanged
  from before this fix (a single matter object); only the previously-wrong ambiguous case
  now errors instead of silently returning one — so this is not a breaking change.

## [2.5.0] - 2026-07-22

npm went straight from 2.3.0 to 2.5.0; the same-day `2.4.0` release commit was bumped but never published, so its change is folded in here.

### Fixed
- **Unknown tool parameters are rejected instead of silently dropped**
  ([#20](https://github.com/BetaNYC/nyc-council-mcp/issues/20)). Every advertised
  `inputSchema` now sets `additionalProperties: false`, and every zod object that parses
  tool arguments is `.strict()`. Previously
  `search_legislation(query="broadband", bogus_unknown_param="x")` returned a normal
  result row: real, correctly-sourced data answering a *different* question, with nothing
  signalling that a filter had been dropped. The refusal names the offending key and lists
  the parameters that tool does accept.
- **Vote tools raise a named error for the unpopulated `votes` table**
  ([#19](https://github.com/BetaNYC/nyc-council-mcp/issues/19)) — the interim guard. An
  empty array from `vote_breakdown` / `get_voting_record` is indistinguishable from "this
  member cast no votes," so both fail with a named error instead of returning `[]`. Fully
  resolved in 2.6.0, where #30 populates the table from the archive.

## [2.3.0] - 2026-07-17

Merged in [#13](https://github.com/BetaNYC/nyc-council-mcp/pull/13); this release ships it
(the PR landed without a version bump, so 2.2.0 on npm predates the feature).

### Added
- **`legistar_url` on matter/legislation records** — a link a person can actually open.
  Populated only for Introductions via the [intro.nyc](https://intro.nyc) redirector
  (`https://intro.nyc/{NNNN-YYYY}`); `null` for every other type. Hand-building
  `LegislationDetail.aspx?ID={MatterId}&GUID={MatterGuid}` does not work — NYC runs two
  Legistar backends and the OData ids are not the public site's ids ("Invalid parameters!").
  intro.nyc keys on the bare number and assumes Introduction, so non-Int types get no link
  rather than a wrong one. Applied via one shared `legistarUrl()` helper across live tools
  (`get_bill`, `search_legislation_live`, `list_recent_legislation`) and local index tools
  (`search_bills`/`search_legislation`, `recent_bills`, `get_voting_record`,
  `get_bill_hearings`, `get_event_bills`). README documents the two-backends trap.

## [2.2.0] - 2026-07-07

Surfaced by real-world use searching for historical NYC budget legislation
(Section 254 capital-program resolutions and discretionary-funding
designations): multi-word searches returned nothing and resolutions were
undiscoverable without an exact file number.

### Fixed

- **Local index was missing every Resolution and Land Use matter.** The
  indexer walked only the archive's `introduction/` directory, so ~40% of all
  matters — 6,030 Resolutions and 2,497 Land Use Applications — were never
  indexed, even though the README advertised "all bills and resolutions".
  Full-text search for words that appear only in resolutions (e.g.
  "designation", "CAPITAL PROGRAM FOR THE ENSUING THREE YEARS") returned
  nothing. The indexer now walks `introduction/`, `resolution/`, and
  `land_use/` (21,396 matters total, up from ~12,900). `resubmit/` is
  intentionally excluded — it is a cross-session mapping, not matter data.
  This also fixes `search_bills`/`search_legislation` needing an exact
  `Res ####-YYYY` file number to find a resolution: they are now full-text
  searchable. **Re-run the index** (`npx @betanyc/nyc-council-mcp index …`) to
  pick up the newly-covered matters.
- **`search_legislation_live` multi-word queries matched almost nothing.** The
  whole query was sent as one `substringof` (a contiguous-substring match), so
  "section 254 capital budget" required that exact phrase in a title. The query
  is now tokenized into AND-ed `(title OR name)` groups per word (OData v3
  `substringof`/`and`/`or`), so a matter containing all the words in any order
  matches. Quote a `"phrase"` to require adjacency. An empty query now returns
  `[]` instead of matching every matter.

### Added

- `search_legislation_live` gains an optional `order` parameter
  (`date_desc` default, `date_asc`). Legistar's OData API has no full-text
  relevance ranking, so results are ordered by introduction date; `date_asc`
  surfaces the oldest matches first, the way to reach historical legislation
  without a very high `limit`. Documented as an upstream limitation in the tool
  description.

## [2.1.1] - 2026-07-06

### Fixed

- Double-encoding broke multi-word live searches: `encodeURIComponent` inside
  `$filter` was encoded again by `URLSearchParams`. New `odataString()` helper
  handles OData quote escaping with a single encoding pass. Affected
  `search_legislation_live`, `get_council_member`, `get_committee`, `get_bill`.
- `get_bill` never matched bare file numbers (Legistar `MatterFile` is
  type-prefixed); it now retries `NNNN-YYYY` with `Int`/`Res`/`LU` prefixes.
- `search_bills` `agency` parameter now actually filters results (WHERE on
  title/sponsors) instead of only decorating snippets.
- FTS queries are tokenized into AND-ed quoted terms via `buildFtsQuery()` —
  no more forced exact-phrase matching, and FTS operator characters can no
  longer crash `MATCH`.
- Date windows are built in America/New_York via shared `nyDateString()`
  (`src/dates.ts`), fixing off-by-one-day windows after 8pm ET.
- `get_votes` description corrected to EventItemId (from
  `/events/{EventId}/eventitems`), not `MatterHistoryEventId`.
- MCP server version is read from `package.json` instead of a hardcoded
  string that had drifted (`2.0.0`).

### Documentation

- README: removed the unread `LEGISTAR_LINK_BILLS` env var; added a caveat
  that `vote_breakdown`, `get_voting_record`, and `get_bill_hearings`
  currently return empty results (local index lacks vote/event-item data,
  pending a data-source decision), with a live-path workaround.

## [2.1.0] - 2026-07-01

### Added

- Hearing agenda items populated in `get_upcoming_hearings` (#5).
- CI build & test gate on a Node 20.x/22.x matrix (#6).

### Fixed

- Resolved a high-severity transitive advisory in `hono`.
- Synced `package-lock.json` self-version to `package.json`.

### Documentation

- Clear API-key subsection in the README (#4).
- Documented the `LEGISTAR_LINK_BILLS` env var and token cost note; corrected
  its URL format.

## [2.0.0] - 2026-05-26

### Changed

- **Breaking:** v2 hybrid mode — local SQLite index plus live Legistar API,
  replacing the v1 live-only design.

## [1.0.1] - 2026-05-22

### Added

- npm keywords for discoverability.
- MIT LICENSE file and full license text in the README.

## [1.0.0] - 2026-05-19

### Added

- Initial public release: MCP server for NYC Council legislative data via the
  Legistar API — bills, hearings, votes, committees, and council members.

[Unreleased]: https://github.com/BetaNYC/nyc-council-mcp/compare/v2.2.0...HEAD
[2.2.0]: https://github.com/BetaNYC/nyc-council-mcp/compare/v2.1.1...v2.2.0
[2.1.1]: https://github.com/BetaNYC/nyc-council-mcp/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/BetaNYC/nyc-council-mcp/compare/v1.0.0...v2.1.0
[2.0.0]: https://github.com/BetaNYC/nyc-council-mcp/commit/6dc18f7
[1.0.1]: https://github.com/BetaNYC/nyc-council-mcp/commit/c6f4de0
[1.0.0]: https://github.com/BetaNYC/nyc-council-mcp/releases/tag/v1.0.0

<!-- 2.0.0 and 1.0.1 were published before this repo started tagging releases,
so their links point at the version-bump commits rather than tags. -->

