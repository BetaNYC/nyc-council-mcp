# @betanyc/nyc-council-mcp

[![npm](https://img.shields.io/npm/v/@betanyc/nyc-council-mcp)](https://www.npmjs.com/package/@betanyc/nyc-council-mcp)
[![CI](https://github.com/BetaNYC/nyc-council-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/BetaNYC/nyc-council-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

An [MCP (Model Context Protocol)](https://modelcontextprotocol.io/) server for NYC Council legislative data. Version 2 adds a **hybrid mode**: a local SQLite index for sub-second search and exploration, plus the live [NYC Legistar API](https://council.nyc.gov/legislation/api/) for authoritative real-time data.

**Just want to look something up?** [council.beta.nyc](https://council.beta.nyc) shows the same Council records as web pages: search, a page for every bill with its history and votes, and upcoming meetings. It is BetaNYC's unofficial copy. The code is in [`site/`](site/), and [here is how it works](#the-website-nyc-council-record-betanycs-copy-of-council-records).

Built by [BetaNYC](https://beta.nyc) with [Claude](https://claude.ai).

**What's changed:** [WHATS-CHANGED.md](WHATS-CHANGED.md) lists every change a reader would notice, newest first, including every correction and what to re-check. Your AI assistant can read it too, with the `whats_changed` tool.

---

## What it does

Ask an AI assistant about New York City Council legislation and get answers grounded in the Council's own records: bills, resolutions and land use items, their full text and summaries, sponsors, hearings, votes, committee memberships and attachments.

The local index holds every matter in the [jehiah/nyc_legislation](https://github.com/jehiah/nyc_legislation) archive: on 2026-11-11 that was 21,803 matters (13,059 Introductions, 6,198 Resolutions, 2,545 Land Use items), 17,532 meetings, 517,562 individual recorded votes and 254 people. The live tools read the Council's [Legistar API](https://council.nyc.gov/legislation/api/) directly.

---

## What's new in 2.14.0

- **City Council press releases.** New tool `press_releases` searches the Council's own press releases by words and dates, newest first, and gives any one in full with its links to bills. They go back to January 2008; on 2027-01-01 there were 2,475. Run `npx @betanyc/nyc-council-mcp press` to add them to your local index. See [Press releases](#press-releases).
- **Tool count.** The server lists 29 tools with both data sources set up, 21 with a local index only, and 12 with a token only.

## What's new in 2.13.0

- **Notes from BetaNYC.** Copies you run yourself can show short notes from BetaNYC: urgent ones, such as a data source that is down, and now and then news. You can turn them down or off. See [Notes from BetaNYC](#notes-from-betanyc). No other tool changed.

## What's new in 2.12.0

- **Recent means recent.** `list_recent_legislation` put items the Council dated in the future, such as 2027 oversight topics, at the top. It now lists only what was introduced through today.
- **"Not found" is no longer an empty list.** A meeting, member name or file number the server cannot find now gets an answer that says so. An index older than the days `recent_bills` was asked about says that too.
- **No more year 1.** A bill that has not passed no longer shows `0001-01-01` as its passed or enacted date.
- **Committee counts.** `aggregate_bills` by committee counts "Withdrawn" and the full Council apart from the committees.
- **One more rebuild.** The first `index` run after upgrading rebuilds the index in full, once. No tool was added or removed. See [WHATS-CHANGED.md](WHATS-CHANGED.md) for what to recheck.

## What's new in 2.11.1

- **Live tools work again.** On 2026-12-14 the Council's Legistar service began refusing requests whose User-Agent carries a web address, and every live tool got HTTP 403. The server now sends `@betanyc/nyc-council-mcp/<version> (beta.nyc)`. Update to 2.11.1. No tool was added or removed.

## What's new in 2.11.0

- **Live tools answer when Legistar is down.** On 2026-12-10 the Council's Legistar service could not be reached, and the live tools gave only an error. With a local index (hybrid mode), `get_bill`, `search_legislation_live`, `list_recent_legislation`, `get_upcoming_hearings`, `get_council_member`, `get_committee` and `get_votes` now answer from the local copy when Legistar cannot be reached. The answer says Legistar could not be reached, when it was tried (New York time) and when the copy was built. A real "not found", a bad token or a rate limit is still Legistar's answer and is never replaced. Details are under [Confirm-path tools](#confirm-path-tools-live-legistar-api).
- **Clearer message with no local copy.** `get_bill_attachments`, and every live tool in live-only mode, now says Legistar is down, when it was tried and which local tools still work, instead of a bare HTTP status.
- **`list_committees` lists only committees.** It no longer shows "Withdrawn", "City Planning Commission" or "City Council", names have no stray trailing space, and the list comes back in about 70 milliseconds instead of about 7 seconds. If you copied the old list, see the entry in [WHATS-CHANGED.md](WHATS-CHANGED.md).
- **Needs Node.js 22.13 or newer.** The package's `engines.node` was `>=18`. Node 20 and older no longer get security fixes, and from Node 22.13 the built-in database works without extra setup. Check with `node --version`.
- **Tool count.** No tool was added or removed. The server lists 28 tools with both data sources set up, 20 with a local index only, and 12 with a token only (the 9 live tools plus `whats_changed`, `about_betanyc` and `about_data`). `list_committees` and `search_bills` need the local index.

## What's new in 2.10.1

- **Meeting times in the local index.** The local index had no time of day for any of its 17,587 meetings. `upcoming_events`, `search_events` and `get_bill_hearings` now give each meeting's time in New York time, or "time not listed". `get_event_bills` names its meeting (`date`, `time`, `body_name`), and `get_upcoming_hearings` gives `EventDate` as the day alone.
- **One more rebuild.** The first `index` run after upgrading rebuilds the index in full, once.

## What's new in 2.10.0

- **Every tool says it only reads.** Each tool carries MCP annotations: a title, `readOnlyHint: true`, and `openWorldHint` (true when it calls the live Legistar API). An AI app can use them to skip asking before it runs a tool.
- **Every answer says where it came from.** Each answer ends with a source line: the source, how current it is (when the local index was built, or when a live answer was fetched) and a link to the Council's or the City's page.
- **Lists say when there is more.** Every list tool, live and local (`get_event_bills` too), has a maximum: a larger `limit` is lowered to it, and the answer says so. When more results exist than the limit, the answer says so and how to get the rest.
- **Checksums for the shipped data.** `data/SHA256SUMS` lists a SHA-256 checksum for each data file in the package.
- **Clearer failures.** When Legistar is slow or down, a live tool gives up after 30 seconds, retries briefly when Legistar asks it to wait, and says in a plain sentence what went wrong and what to try. Your Legistar token never appears in an error.
- **BetaNYC's shared module 1.5.2.** `about_data` gives each source one of three answers on whether it is official. Local answers now say BetaNYC modified the data, in `about_data`'s own words.
- **If your code reads the answers.** A meeting whose agenda could not be fetched now has `EventItems: null`, not `[]`. A `limit` must be a whole number, 1 or more. Notes and the source line come after the JSON as more text items; the JSON is still the first. See [CHANGELOG.md](CHANGELOG.md#2100---2026-11-19) for the full list.

## What's new in 2.9.0

- **"What changed?" and "Who built this?"** Two new tools work in every mode, with no token or index. `whats_changed` answers from [WHATS-CHANGED.md](WHATS-CHANGED.md), the plain-language history of this server back to 1.0.0, including every correction and what to re-check. `about_betanyc` says who built the server, how to report a bug or ask for a feature, and which version of BetaNYC's shared code it runs.
- **BetaNYC's shared module 1.3.7.** `about_data` answers now give BetaNYC's contact for questions and error reports about the data (lab@beta.nyc), say who fixes an error in the data, the publisher or BetaNYC, and list any source the server cannot show.
- With both data sources set up, the server now lists 28 tools.

## What's new in 2.8.0

- **Who holds a district.** New tool `district_member` says who held Council District 1 to 51 on any date. It reads the City's list of every Council term since 1999 (NYC Open Data [`uvw5-9znb`](https://data.cityofnewyork.us/d/uvw5-9znb)), which ships with the package. When the City's file is behind, the answer names the missing member. On 2026-11-12 that was Carl Wilson, District 3. See [Known traps](#known-traps).
- **Committees, chairs and caucuses.** New tools `get_member_roles` and `committee_roster` say who chairs what and who sits where, today or on a past date, from Legistar's own membership records. Party is never inferred from a caucus.
- **Member facts curated by BetaNYC, labeled as such.** `get_council_member` and `get_member_roles` add a `curated` block with Wikidata and Wikipedia links, party as every ballot line the member won on (NYC has fusion voting), and office social accounts. Each fact carries its source and check date, and the block says it is not an official record. Rules: [`data/README.md`](data/README.md).
- **"Where does this data come from?"** New tool `about_data` works in every mode. It gives each source, its publisher, whether it is official or BetaNYC's curation, how current it is on this server, its terms, a credit line and where to report an error. The same facts are in [`DATA-SOURCES.json`](DATA-SOURCES.json) and a DCAT-US 3.0 catalog, [`data.json`](data.json), with lab@beta.nyc as BetaNYC's contact. See [Where the data comes from](#where-the-data-comes-from-every-mode).
- **Search the full text.** Local search now reads summaries and full text, not only titles. New tool `get_matter` finds one matter by file number or Local Law number, with its attachments. New live tool `get_bill_attachments` lists a matter's files with download links.
- **Links for every matter type.** `legistar_url` now opens Resolutions, Land Use, M and T items, not only Introductions. See [`legistar_url`](#legistar_url--the-human-openable-link).
- **Answers you can date and check.** Every local answer names when the index was built and from which archive commit. With a token, `upcoming_events` checks each meeting's status live. Vote times are New York local time, and voting records are ordered by vote date and name the member who voted.
- **Upgrading:** the first `index` run after upgrading rebuilds the index in full, once (about 25 seconds on the 2026-11-11 archive).

The full list is in [CHANGELOG.md](CHANGELOG.md).

---

## Quick start

The recommended setup, for Claude Code:

Register at user scope so the server is available from any project:

```bash
claude mcp add nyc-council-mcp \
  --scope user \
  npx -- -y @betanyc/nyc-council-mcp serve
```

Then add your environment variables to `~/.claude.json` under the `mcpServers` entry:

```json
{
  "mcpServers": {
    "nyc-council-mcp": {
      "command": "npx",
      "args": ["-y", "@betanyc/nyc-council-mcp", "serve"],
      "env": {
        "LEGISTAR_TOKEN": "your_token_here",
        "LEGISTAR_DB_PATH": "/Users/you/legistar/legistar.db"
      }
    }
  }
}
```

Set only `LEGISTAR_TOKEN` for live-only mode, or only `LEGISTAR_DB_PATH` for local-only mode.

---

## Prerequisites

- Node.js 22.13 or later
- **For live tools:** a free Legistar API key — [register here](https://council.nyc.gov/legislation/api/)
- **For local tools:** the `jehiah/nyc_legislation` archive (~920 MB, one-time clone)

---

## Installation

### Recommended: hybrid mode (both data sources)

**Step 1 — Get a Legistar API key**

Register at [council.nyc.gov/legislation/api](https://council.nyc.gov/legislation/api/). You'll receive a token by email.

**Step 2 — Clone the legislation archive**

```bash
git clone --depth 1 https://github.com/jehiah/nyc_legislation.git ~/legistar/nyc_legislation
```

This is about 920 MB and takes a few minutes. It only needs to be done once.

**Step 3 — Build the local index**

```bash
npx @betanyc/nyc-council-mcp index \
  --archive ~/legistar/nyc_legislation \
  --db ~/legistar/legistar.db \
  --verbose
```

This takes roughly 25 seconds and produces a `legistar.db` file of about 1 GB. On the 2026-11-11 archive it indexed 21,803 matters, 17,532 events and 517,562 roll-call vote rows. It also loads the Council terms list that ships with the package, with no network call.

**Step 4 — Configure your MCP client**

Add both environment variables to your MCP config. See [Configuration](#configuration) below.

---

### Live-only mode (no local index)

If you only want the live Legistar API tools and don't need local search, just set `LEGISTAR_TOKEN` and skip the archive clone.

To see how members voted in the past: `get_bill` gives the `MatterId`, `get_bill_history` lists the actions, and `get_votes` takes an action's `MatterHistoryId`.

---

### Local-only mode (no API key)

If you only want fast local search (no real-time data), set `LEGISTAR_DB_PATH` and skip the API key. Note: `get_upcoming_hearings`, `get_bill` (current status), and similar live tools will be unavailable. `about_data`, `district_member` and the other local tools work without a token.

### Build from source

```bash
git clone https://github.com/BetaNYC/nyc-council-mcp.git
cd nyc-council-mcp
npm install && npm run build
LEGISTAR_TOKEN=your_token LEGISTAR_DB_PATH=./legistar.db node dist/index.js serve
```

### Keeping your index fresh

The archive is updated most weekdays. Run these two commands to pull the latest data and update your index:

```bash
# Pull the latest archive files
cd ~/legistar/nyc_legislation && git pull

# Rebuild incrementally (only processes new/changed files — takes seconds after the first build)
npx @betanyc/nyc-council-mcp index \
  --archive ~/legistar/nyc_legislation \
  --db ~/legistar/legistar.db
```

You never need to wait for a BetaNYC-hosted snapshot. Incremental mode (the default) is fast enough to run manually whenever you want fresh data.

**Automated daily updates (cron):**

```bash
# Add to your crontab: daily at 6am
0 6 * * * cd ~/legistar/nyc_legislation && git pull && npx @betanyc/nyc-council-mcp index --archive ~/legistar/nyc_legislation --db ~/legistar/legistar.db
```

**Force a full rebuild:**

```bash
npx @betanyc/nyc-council-mcp index \
  --archive ~/legistar/nyc_legislation \
  --db ~/legistar/legistar.db \
  --full
```

> **Note:** The local index is only as current as your last index run — run the daily cron above and it stays about a day behind live Legistar; leave it for a month and it is a month stale. The upstream archive itself updates most weekdays. For current status and upcoming hearings, use the live API tools (`get_bill`, `get_upcoming_hearings`).
>
> Every local answer ends with a **source line**. It says BetaNYC modified the data and how (the index build trims committee names and role titles, leaves out rows with no ID and cuts dates to the day), which `jehiah/nyc_legislation` commit the index was built from, when it was built, that this copy is not the official record, and the official record with a link, e.g. `BetaNYC modified this data: it built this local index from jehiah/nyc_legislation@9e52935 (archive commit 2026-11-11T23:38:10Z), an unofficial mirror of the Council's Legistar records; … This copy should not be considered the official record. As of 2026-11-12T11:30:07.125Z (the date of the copy this server answers from). Official record: NYC Council Legistar: Legislation, https://legistar.council.nyc.gov/Legislation.aspx` It is always the last text item. In hybrid mode, `upcoming_events` adds a line saying `agenda_status` is the live Legistar value, with the time it was fetched. The blocks come in this order: the JSON first, then any notes (a `limit` lowered to the maximum, "more are available", `search_legislation`'s line on its order and agency filter, a meeting status not checked live, missing agendas), then the source line. The link is the Council's page for that kind of data (legislation, calendar, committees) or, for districts, the City's dataset page; `district_member` and `get_member_roles` also give the council terms file's fetch date. Live answers end with the same kind of line: the source, that it is a copy BetaNYC modified (it fixes known-bad member profile links and shortens long hearing titles) and that Legistar is the official record, the time it was fetched for this answer (New York time, to the minute), and a link. A live `get_council_member` answer's source block has a line for each source in it: Legistar; with an index, the council terms file with its fetch date and link; and that the `curated` block is BetaNYC's and not an official record. With no `LEGISTAR_TOKEN`, the line also says the answer was not checked live, and that an empty answer means "not in this index", not "does not exist".
>
> **Why upcoming meeting status is checked live:** Legistar can change a meeting's status without updating its last-modified time. Event 22725 went from Final to Deferred with its timestamp still 2026-09-10, so the archive never fetched it again. On 2026-11-12, 10 of 658 meetings in 2026 differed this way, all Final → Deferred.

### Press releases

Add the Council's press releases to the same index, for the `press_releases` tool:

```bash
npx @betanyc/nyc-council-mcp press --db ~/legistar/legistar.db
```

The first run reads every release from the [press site's](https://council.nyc.gov/press/) public WordPress API and takes about 5 minutes, because the site's `robots.txt` asks for 10 seconds between requests. Run it once a day after that: it reads what is new or changed since the last run, with three days of overlap, then checks its count against the site's. If the two differ, it reads everything again. It stops at the first answer that is not a 200, and a failed run leaves the saved releases and their date as they were. `index`, even with `--full`, never removes them. A question never calls the site.

---

## API key

A free API key is **optional** — it unlocks the live Legistar API tools, but the server also runs in local-only mode without one.

- **Live tools** (`get_bill` current status, `get_upcoming_hearings`, confirmation queries) require a free **Legistar API key**. Register at [council.nyc.gov/legislation/api](https://council.nyc.gov/legislation/api/) — you'll receive a token by email — and set it as the `LEGISTAR_TOKEN` environment variable.
- **Local fast-path tools** (search, browse, voting history, aggregation) need no key — they read the local SQLite index at `LEGISTAR_DB_PATH`.

You must set at least one of `LEGISTAR_TOKEN` or `LEGISTAR_DB_PATH`; set both for full hybrid mode. Example (live tools):

```bash
export LEGISTAR_TOKEN="your-legistar-token"
```

See [Setup](#installation) and [Environment variables](#environment-variables) for full details.

---

## Configuration

### Environment variables

| Variable | Required for | Notes |
|---|---|---|
| `LEGISTAR_TOKEN` | Live API tools | Register at [council.nyc.gov/legislation/api](https://council.nyc.gov/legislation/api/) |
| `LEGISTAR_DB_PATH` | Local SQLite tools | Path to your built `legistar.db` |
Do not commit tokens to version control.

### Claude Desktop

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "nyc-council": {
      "command": "npx",
      "args": ["-y", "@betanyc/nyc-council-mcp", "serve"],
      "env": {
        "LEGISTAR_TOKEN": "your_token_here",
        "LEGISTAR_DB_PATH": "/Users/you/legistar/legistar.db"
      }
    }
  }
}
```

---

## Notes from BetaNYC

This tool can show short notes from BetaNYC.

Urgent notes tell you when a data source is down, when maintenance is planned, or when there is a newer version. We recommend keeping these on. Without them, you may not know an answer is out of date.

News notes are limited. They share BetaNYC events and calls to take part, like NYC Open Data Week.

To turn off news, set BETANYC_NOTICES to "urgent". To turn off everything, set it to "off". The tool only downloads our list of notes. It never sends us your question.

| `BETANYC_NOTICES` | What shows |
|---|---|
| `all` (normal) | Urgent notes on every answer. News and new-version notes once each time your AI app connects, on an early answer, and in `about_betanyc` |
| `urgent` | The same, without news |
| `off` | Nothing, and the list is never downloaded |

In Claude Desktop, add it beside `command`:

```json
"env": { "BETANYC_NOTICES": "urgent" }
```

The list is public: [BetaNYC/mcp-notices](https://github.com/BetaNYC/mcp-notices). While in use, the server downloads [the file](https://betanyc.github.io/mcp-notices/notices.json) from GitHub at most once an hour, in the background. As with any download, GitHub sees your internet address. A note comes after the data, never inside it, and if the list cannot be read, the server keeps using the last copy it read, or shows nothing.

---

## Tools reference

### Fast-path tools (local SQLite index)

These require `LEGISTAR_DB_PATH` and a built index (see [Setup](#installation)).

| Tool | Description |
|---|---|
| `search_legislation` | Full-text search across all legislation: Introductions, Resolutions, Land Use and every other matter type. Searches titles, sponsors, summaries and the full text; a title hit ranks above a body hit (BetaNYC's own ranking weights; the answer says so). Rows carry `version` and `local_law` |
| `get_matter` | One matter by file number (`Int 1122-2024`) or Local Law number (`2025/153`): summary, version, Local Law number, attachments with download links, `legistar_url`, and the full text on request (`include_text`). `passed_date` is the day the Council approved it, worked out by BetaNYC from the action history; `final_action_date` is Legistar's own date (see [Notes and limitations](#notes-and-limitations)) |
| `get_member_roles` | A member's committees (chairs listed separately), caucuses, party conferences, borough delegations and task forces, from Legistar's own membership records, plus the member's council `district` and every term. Today by default; `as_of` for a past date; `include_past` for the full history with dates. No party is inferred from caucus or conference |
| `committee_roster` | Who sits on a committee, chair first, on a date or across its history |
| `district_member` | Who held a Council district (1–51) on a date, from the City's terms list (NYC Open Data `uvw5-9znb`, shipped as a dated snapshot). `status` is `filled`, `vacant` (nobody held it that day; the last member is `previous`, never current) or `unknown` (the City lists someone serving that day with no district, so the seat may be theirs). Overlapping terms are all shown |
| `search_bills` | Alias for `search_legislation` (same tool, same results; kept so existing callers work) |
| `search_events` | Full-text search across committee hearings |
| `list_committees` | All committees with bill and event counts |
| `recent_bills` | Bills introduced in the last N days, through today (an item Legistar dates in the future is left out) |
| `upcoming_events` | Scheduled events in the next N days. With `LEGISTAR_TOKEN` set, each meeting's `agenda_status` is checked live (`status_checked_live`; the index's value stays in `agenda_status_index` when they differ), and meetings the index doesn't have yet are listed in a note |
| `aggregate_bills` | Count bills grouped by status, type, committee, or year. By committee, `results` holds committees only (as `list_committees` lists them); other bodies (the full Council, `Withdrawn`) are counted apart in `not_committees` |
| `vote_breakdown` | Every member's vote on a bill (by type-prefixed file number), grouped by roll call — committee and full Council — each with a positions-only tally. Indexed from the archive's `History[].Votes` |
| `get_voting_record` | All votes cast by a named council member, newest vote first. Each row has `vote_date`, `vote_action` and `vote_body`; `intro_date` is the bill's, not the vote's |
| `get_bill_history` | A matter's action trail — hearings, referrals, committee/Council actions, outcomes — in chronological order, by file number. No token required |
| `co_sponsors` | Members who most often co-sponsor with a given member. A name that matches no member gives `[]` and a note saying so |
| `get_bill_hearings` | Events where a bill appeared on the agenda (by type-prefixed file number), with each event's date, time (New York, or "time not listed"), body, and action. A file number not in the index, or a bare one, gives `[]` and a note saying so |
| `press_releases` | The Council's own press releases, newest first, by words (`query`), dates (`from`, `to`) or both; `release` (a link or an id) gives one in full as plain text, with links to bills kept as `[words](address)`. They are the Council's account, not independent reporting, and every answer says so, with the date they were last read. Needs the [`press` command](#press-releases) |
| `get_event_bills` | Items on one event's agenda, with the meeting's `date`, `time` and `body_name`, paged: `{ event_id, date, time, body_name, total, offset, limit, items }`, 50 per page by default (max 500; a larger `limit` is lowered to 500, and the answer says so). An `event_id` not in the index gives a note saying so |

### Confirm-path tools (live Legistar API)

These require `LEGISTAR_TOKEN`.

**When Legistar can't be reached.** With a local index (hybrid mode), these tools try Legistar once, wait at most 10 seconds to see whether Legistar is reachable, and, if Legistar cannot be reached, answer from the local index instead. "Cannot be reached" means no answer (a network error), no answer in time, an HTTP 5xx, or the `403 Access Denied` page Legistar's edge network sends before it reads any token (seen on 2026-12-10). The answer says that Legistar could not be reached, when it was tried (New York time), and when the local copy was built; then the local tool's usual source line, last. Its fields are the local tool's, not Legistar's. (The follow-up agenda requests in `get_upcoming_hearings` keep their normal limits.) After a network error, an HTTP 5xx or the edge page, but not a timeout, the server remembers for 2 minutes that Legistar is down, so these tools answer from the index at once instead of each waiting. Every other tool still tries Legistar, with its normal timeout and retries. A real "not found", a bad token or a rate limit is Legistar's answer, not an outage, and never falls back.

| Live tool | Answers from |
|---|---|
| `get_bill` | `get_matter` |
| `search_legislation_live` | `search_legislation` (ordered by match, so `order` is not applied) |
| `list_recent_legislation` | `recent_bills` (the last year) |
| `get_upcoming_hearings` | `upcoming_events` (no agenda items; use `get_event_bills`) |
| `get_council_member` | the index's active members, with district, terms and the `curated` block (no contact details) |
| `get_committee` | `committee_roster` |
| `get_votes` | `vote_breakdown`, the roll call for that agenda item, when the item maps to a matter in the index |

`get_bill_attachments` has no local copy: it says Legistar is down and points to `get_matter`, which lists the attachments the index has. Without a local index, every live tool says Legistar is down, when it was tried, and to try again in a few minutes.

| Tool | Description |
|---|---|
| `get_bill` | Current status and record for a bill. A bare `NNNN-YYYY` number is ambiguous (it can be both an `Int` and a `Res`); an ambiguous match is rejected with an error naming every candidate, so re-call with the exact type-prefixed number |
| `get_bill_history` | *Local by default* (served from the index, no token; takes a file number). In **live-only** mode this live variant answers instead — authoritative action trail by numeric matter id. Each action's `MatterHistoryId` is the id `get_votes` takes |
| `get_bill_attachments` | Files attached to a matter (committee reports, resolution text, charts, transcripts), each with a direct download link. Takes the numeric matter id |
| `get_upcoming_hearings` | Real-time upcoming committee hearings and Stated meetings, in date and time order, each with its agenda items (bills/matters) in `EventItems`. Short shape by default (`detail: "summary"`: no null fields, titles cut at 300 characters, `legistar_url` per item); `detail: "full"` returns every Legistar field. Agendas are fetched one request per meeting, at most 5 at a time, within 20 seconds in all. An agenda request is never retried; after the first one fails (429, 5xx or any other error), no more are sent, and when the 20 seconds run out the rest are "out of time". The answer keeps the agendas already fetched, gives `EventItems: null` (unknown, not empty) for the others, and says which meetings' agendas are missing and why |
| `get_council_member` | Current contact info and active status for a council member, plus a `curated` block (Wikidata/Wikipedia, party as every ballot line won on, office social accounts; BetaNYC's, not official) and, with a local index, district and terms. The name matches word by word, ignoring case, accents and middle initials ("Amanda Farias" finds "Amanda C. Farías"); `get_voting_record` and `co_sponsors` match names the same way. `PersonWWW2` (the Legistar profile page) is checked: a known-bad upstream link is corrected from a small dated override list (`PERSON_WWW2_OVERRIDES` in `src/legistar.ts`, with the original kept in `PersonWWW2_upstream`), and a link shared by two people in one result gets a `PersonWWW2_warning`. Returns up to 10 members; when more match, it says "Showing 10 of M" |
| `get_committee` | Current membership count and details for a committee |
| `get_votes` | How each member voted on one agenda item, by its id: `MatterHistoryId` in the live `get_bill_history`, or `event_item_id` in the local one. An empty answer says that the item may not have been voted on yet or was not a roll call |
| `list_recent_legislation` | Most recently introduced legislation, through today (catches bills since last index). Legistar dates some items in the future, such as oversight topics carrying their hearing date; those are left out |
| `search_legislation_live` | Live Legistar search (slower than local, always current). Multi-word queries match all words in any order; quote a `"phrase"` for adjacency. No relevance ranking upstream — results are ordered by intro date (`order='date_asc'` for oldest-first). |

### About this server (every mode)

These need no token or index, and make no network call. They come from BetaNYC's shared module, the same in every BetaNYC MCP server.

| Tool | Description |
|---|---|
| `whats_changed` | What changed in this server, newest first, from [WHATS-CHANGED.md](WHATS-CHANGED.md): new tools, new data, and every correction with what to re-check. `since` (`YYYY-MM-DD`), `tag` (`Site`, `Data`, `MCP` or `Correction`) and `limit` (1 to 50, default 10) narrow it. A change not released yet is left out |
| `about_betanyc` | Who built this server (BetaNYC, a project of the Fund for the City of New York), links to BetaNYC, where to report a bug in this server or ask for a new feature, and the version of BetaNYC's shared module it runs. No inputs |

### Where the data comes from (every mode)

| Tool | Description |
|---|---|
| `about_data` | Ask the server where its data comes from. For each kind of data it gives the source and its publisher, whether it is an official record or BetaNYC's curation, how it was gathered and what BetaNYC changed, how current it is on this server (the index build time, the district snapshot's fetch time, the curated files' check dates), what it covers, terms of use and a credit line, where to check a figure, where to report an error, and which tools use it. `topic` narrows it to one kind of data (`live`, `bills`, `votes`, `events`, `committees`, `press`, `districts`, `party`, `wikidata`, `social`) or to the data behind one tool (for example `get_council_member`). It gives BetaNYC's contact for questions and error reports about the data, lab@beta.nyc. For who built the server, the answer points to `about_betanyc`. With no `LEGISTAR_TOKEN`, the live source says it is not available on this server. Needs no token or index. The server's MCP instructions tell the AI app to call it whenever someone asks about sources, freshness or accuracy, and to say when figures are not an official record. Answers come from [`DATA-SOURCES.json`](DATA-SOURCES.json), read by BetaNYC's shared module. |

### Tool details

#### `search_legislation` / `search_bills`

Full-text search across the local index, which covers Introductions,
Resolutions, and Land Use Applications. Multi-word queries match matters
containing all the words in any order; quote a `"phrase"` to require adjacency.

> **Upgrading from ≤ 2.1.1:** Resolutions and Land Use matters were previously
> absent from the index. Re-run `npx @betanyc/nyc-council-mcp index …` after
> updating to pick them up.

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `query` | string | yes | — | Search terms |
| `limit` | number | no | 25 | Max results (max 100; a larger limit is lowered to 100, and the answer says so) |
| `agency` | string | no | — | Agency key or name (e.g. `DEP`, `NYPD`): keeps rows whose title or sponsors contain one of BetaNYC's phrases for that agency (`src/agencies.ts`, not an official classification), with a role-context snippet |
| `status` | string | no | — | Filter by status (e.g. `Enacted`, `Laid Over`) |
| `committee` | string | no | — | Filter by committee name |

```
search_bills("open data")
search_bills("bicycle lane", agency="DOT", status="Enacted")
search_bills("tenant protection", committee="Housing")
```

#### `aggregate_bills`

Count bills grouped by a dimension. With `group_by="committee"`, `results` holds
committees only, the same ones `list_committees` lists; bills whose body is not a
committee (the full Council, `Withdrawn`, the City Planning Commission) are counted
apart in `not_committees`.

| Parameter | Type | Required | Options |
|---|---|---|---|
| `group_by` | string | yes | `status`, `type`, `committee`, `year` |

```
aggregate_bills(group_by="status")
aggregate_bills(group_by="year")
```

> **Roll calls are indexed locally** ([#30](https://github.com/BetaNYC/nyc-council-mcp/issues/30)).
> Each matter's `History[].Votes` is indexed into a `votes` table, so `vote_breakdown`,
> `get_voting_record`, and `get_bill_history` answer from the corpus with no token.
> A member's entry is a *position* (Affirmative / Negative / Abstain) or a *non-position*
> reason for not casting one (Absent, Excused, Medical …); both are stored, but a **tally
> counts positions only** — an Absent member is never scored as a vote.
> If the `votes` table is empty the tools still raise a named error rather than return `[]`
> (which reads as "cast no votes"); that means the corpus predates roll-call indexing and
> needs a `nyc-council-mcp index` rebuild. `get_votes` remains for live per-item positions.

#### `vote_breakdown`

Every member's vote on a matter, grouped by roll call (committee and full Council
appear separately), each with a positions-only tally. `Res 0540-2026` returns its
Council roll call (45–6, 51 recorded) and its Committee on Finance roll call (14–1,
17 recorded — the tally is 14–1, not 17).

| Parameter | Type | Required | Description |
|---|---|---|---|
| `file_number` | string | yes | Type-prefixed file number, e.g. `Res 0540-2026`. A bare `NNNN-YYYY` that matches both an `Int` and a `Res` is rejected, naming each. A file number not in the index gives `matter_id: null` and a note saying so |

#### `get_bill_history`

A matter's action trail in chronological order — introduced, referred, heard, amended,
approved, enacted — one row per action, with the acting body and date. Served from the
local `matter_history` table, so it needs no token. Each action also carries the
`event_item_id` of the meeting item it happened at, which is the id `get_votes` takes if
you want to confirm a roll call against the live API.

| Parameter | Type | Required | Description |
|---|---|---|---|
| `file_number` | string | yes | Type-prefixed file number, e.g. `Int 1122-2024` |

#### `get_voting_record`

All votes cast by a council member. A name that matches no one in the index's roll calls
gives `[]` and a note saying so, so a misspelling never reads as "cast no votes".

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `member_name` | string | yes | — | Full or partial name |
| `limit` | number | no | 50 | Max results (max 500; a larger limit is lowered to 500, and the answer says so) |

#### `co_sponsors`

Members who most frequently co-sponsor bills with a given member.

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `member_name` | string | yes | — | Full or partial name |
| `limit` | number | no | 20 | Top N co-sponsors (max 100; a larger limit is lowered to 100, and the answer says so) |

### Agency snippets

When you pass `agency` to `search_bills`, results include a role-context snippet showing HOW the agency appears in the bill — whether it is directed, consulted, or reporting. This helps distinguish bills that merely mention an agency from those that grant or restrict its authority.

Supported agency keys: `DEP`, `DOT`, `NYPD`, `FDNY`, `DOB`, `HPD`, `HRA`, `DSS`, `ACS`, `DOHMH`, `DHS`, `DCAS`, `DSNY`, `DPR`, `DCP`, `FINANCE`, `LAW`, `MAYOR`, `COMPTROLLER`, `MTA`, `EDC`, `SBS`, `DCWP`, `DYCD`, `DFTA`, `DOE`, `CUNY`, and more.

You can also pass a full name: `agency="department of transportation"` or `agency="sanitation"`.

---

## Common workflows

### Explore a topic, then confirm

```
1. search_bills("e-bike")              → sub-second results from local index
2. get_bill("Int 0042-2024")           → authoritative current status from live API
3. get_bill_history("Int 0042-2024")   → full action trail from the local index (no token)
4. vote_breakdown("Int 0042-2024")     → how each member voted, per roll call, from the local index
```

### Analyze a council member's record

```
1. get_voting_record("Nurse")          → all votes cast
2. co_sponsors("Nurse")               → frequent co-sponsors
3. search_bills("bicycle", committee="Transportation")  → bills in their area
```

### Who represents a district, and what do they chair?

```
1. district_member(district=3)                 → who held the seat today (or as_of a past date)
2. get_member_roles("Brewer")                  → committees, chairs, caucuses, district and terms
3. get_council_member("Gale Brewer")           → live contact info, plus the curated block
4. about_data(topic="party")                   → where the party lines came from, and that they are BetaNYC's curation
```

### Track upcoming hearings

```
1. upcoming_events(days=14)            → from local index (as fresh as your last index run)
2. get_upcoming_hearings()             → from live API (real-time)
```

`get_upcoming_hearings` populates each event's `EventItems` array with the agenda
items (the bills/matters on that hearing's agenda), fetched per event from the
Legistar `/events/{EventId}/eventitems` endpoint. The `/events` list endpoint
itself always returns `EventItems` empty and ignores `$expand`, so the follow-up
call is required. Pass `include_agenda=false` to skip it and return the hearing
schedule faster with `EventItems` empty. A meeting whose agenda could not be fetched has
`EventItems: null`, and a note names it and says why.

---

## How it works

### Two-speed design

| Path | Speed | Data | Use for |
|---|---|---|---|
| **Local index** (SQLite) | < 1 second | As fresh as your last index run | Search, browse, voting history, aggregation |
| **Live API** (Legistar) | 1–5 seconds | Real-time | Current status, upcoming hearings, confirmation |

Use both together for the best experience. Search locally to explore; confirm with the live API when accuracy matters.

### Index CLI reference

```
nyc-council-mcp index [options]

Options:
  --archive <path>    Path to jehiah/nyc_legislation clone (required)
  --db <path>         SQLite output path (default: $LEGISTAR_DB_PATH or ./legistar.db)
  --full              Force a full rebuild (default: incremental)
  --verbose           Print progress to stderr
  --help              Show help

nyc-council-mcp press [options]

Options:
  --db <path>         The index to add press releases to (default: $LEGISTAR_DB_PATH or ./legistar.db)
  --full              Read every release again (default: only what is new or changed)
  --help              Show help
```

**Incremental mode upgrades itself to a full rebuild when it has to.** Even without
`--full`, the indexer rebuilds from scratch if either has changed since your last run:

- the **schema version** — the corpus was built by an older release whose tables differ, or
- the **set of indexed sources** — the indexer now walks matter trees it did not before.

This matters because an incremental run skips files by modification time, so widening
coverage would otherwise leave older files permanently unindexed. When a trigger fires,
`--verbose` names it and the run drops and recreates the data tables before indexing.
Upgrading to 2.8.0 (schema version 6) fires the schema trigger once, so your **first index
after upgrading takes a full rebuild** (about 25 seconds) and picks up full text, Local Law
numbers, attachments, membership records and Council terms. Until then, an older index keeps
working: search returns null `version` and `local_law`, and the new tools say to re-index.

Every run, full or incremental, also reloads the Council terms snapshot that ships in the
package (`data/council-member-terms.json`). It needs no network.

**An archive with no matching files is an error, not an empty index.** If `--archive`
points at a directory where none of `people/*.json`, `introduction/**/*.json`,
`resolution/**/*.json`, `land_use/**/*.json` or `events/**/*.json` match, `index` exits
non-zero and leaves any existing database untouched. A source directory that exists but
matches nothing is reported on stderr. The build uses portable paths (including archive
paths with spaces, parentheses or brackets) and is tested in CI on Windows as well as Linux.

---

## Notes and limitations

### `legistar_url` — the human-openable link

Bill/matter records include a `legistar_url` field: a link a person can click to
open the matter on Legistar. It works for **every matter type** (Int, Res, LU, M,
T, …) and looks like:

```
https://legistar.council.nyc.gov/gateway.aspx?M=L&ID={MatterId}
```

Why this shape, so nobody re-attempts the obvious-looking fix:

- NYC runs **two Legistar backends with different ids.** The WebAPI this server
  reads exposes `MatterId`/`MatterGuid`; the public `LegislationDetail.aspx` page
  keys on a **separate** ID/GUID that is not in the API record. So
  `LegislationDetail.aspx?ID={MatterId}` returns *"Invalid parameters!"*.
- `gateway.aspx?M=L&ID={MatterId}` takes the **API** id and redirects to the right
  `LegislationDetail.aspx` page. Checked 2026-11-12 on Res 0551, 0595, 0652 and
  0695-2026, T2026-2764 and an Introduction: each landed on its own page. An id that
  does not exist shows *"This record is currently unavailable."*
- **Caveat:** `gateway.aspx` is **not in Granicus's published API docs**. It is how
  the Legistar site links to its own records — observed behavior, not a documented
  contract. `npm run test:live` re-checks the fixtures live.
- A row with no matter id (a procedural agenda line) gets `null`.
- Through 2.7.1 the link came from [intro.nyc](https://intro.nyc), which keys on the
  bare number and assumes an Introduction, so every other type got `null`
  ([#45](https://github.com/BetaNYC/nyc-council-mcp/issues/45)).

### Known traps

- **Vote and history times are New York local time** (`2026-10-22T13:30:00`). The archive marks them as UTC by mistake; the indexer drops that marker.
- **A partial name can match several members.** `get_voting_record("Williams")` returns votes by Jumaane D. Williams and Nantasha M. Williams; each row's `person_name` says whose vote it is.
- **One vote row per roll call.** `get_voting_record` returns a row for each roll call a member voted in, so an item voted on in committee and then by the full Council appears twice. `vote_body` and `vote_date` tell them apart; dedupe by `file_number` to count distinct matters.
- **The archive can miss a meeting status change.** Legistar sometimes changes a meeting's status (e.g. to Deferred) without updating its last-modified time, so the archive keeps the old one. With `LEGISTAR_TOKEN` set, `upcoming_events` checks status live; without it, use `get_upcoming_hearings` before relying on a date.
- **`get_event_bills` is paged.** A stated meeting can have 170+ agenda items; read `total` and raise `offset` to get them all.
- **A caucus or conference is not a party.** `get_member_roles` reports Legistar's caucus and party-conference memberships as memberships only. Party appears only in the `curated` block, which lists every ballot line the member won on, copied from Board of Elections certified results.
- **`curated` is BetaNYC's work, not an official record.** The Wikidata/Wikipedia link, party lines and office social accounts in each member's `curated` block were checked by hand on the date shown, against the source given. A blank stays `null`. See [`data/README.md`](data/README.md).
- **Districts come from a snapshot.** `district_member` and the `district` field read the City's `uvw5-9znb` file as shipped, with its fetch date in every answer. The City updates that file late: until its 2026-12-29 update it had no term for Carl Wilson, a Council Member since 2026-05-13, so District 3 showed vacant. That update also dropped the district from 54 older terms, nearly all from 2022 to 2023. BetaNYC kept the numbers from the City's earlier file, and an answer that uses one has a `district_note`. When a seat looks vacant, the answer names any member Legistar lists for that date who is missing from the file, under `unlisted_council_members`; check council.nyc.gov before saying a seat is empty. District lines are redrawn, so a past member's district number may not match today's map.
- **`search_bills` is an alias of `search_legislation`.** Both return every matter type, not only bills.
- **`passed_date` is worked out by BetaNYC.** It is the day of the latest Council approval in the matter's history that was not recalled, or `null`. A few adopted or enacted matters have no Council vote in the archive, so `null` does not prove that a bill failed: check `status_name`. `final_action_date` is Legistar's `PassedDate`, often the day a bill was filed or became law. The live tools send that same date as `MatterPassedDate`, with a note.
- **`MatterNotes` can hold RTF.** Legistar stores some notes with rich-text codes. The live tools send them unchanged, with a note that says so.
- **Every answer ends with a source line**: local answers say when the index was built and from which archive commit, live answers when they were fetched, and both give a link to check. An empty local answer means "not in this index", not "does not exist".
- **Lists stop at a limit and say so.** Each list tool has a default and a maximum, given in its `limit` description. This holds for every list, live (`list_recent_legislation`, `search_legislation_live`) and local (`get_event_bills` included): a whole-number `limit` above the maximum is lowered to it and the answer says so; a `limit` under 1 or not a whole number is refused with a plain message. When there are more results than the limit, a text item after the JSON says "Showing the first N results; more are available" and how to get the rest (`get_council_member`, which has every match in hand, says "Showing 10 of M"). The source line is always the last text item.

---

## The website: NYC Council Record (BetaNYC's copy of Council records)

A small read-only website, [council.beta.nyc](https://council.beta.nyc), shows the same local index as web pages: search, a page for every bill with its history and votes, and the meetings coming up. It works when Legistar is down ([#112](https://github.com/BetaNYC/nyc-council-mcp/issues/112), part of [#110](https://github.com/BetaNYC/nyc-council-mcp/issues/110)). It is not the official record, and every page says so.

- **Where:** the `site/` folder. It is **not** in the npm package (`package.json` `files` leaves it out, and a site test checks), and the version guard does not watch it, so a site-only change needs no release.
- **How it is built:** [`.github/workflows/site.yml`](.github/workflows/site.yml) clones `jehiah/nyc_legislation`, builds the index with this repo's `index` command, writes static pages with `site/build.mjs`, adds [Pagefind](https://pagefind.app) search, checks the size (it fails over 900 MB; GitHub Pages' limit is 1 GB) and deploys to GitHub Pages from `main`, every day at 06:00 New York time. The database itself is never published.
- **The look:** BetaNYC's theme, with New York State Design System (NYSDS) 1.24.0 components hosted in `site/assets/nysds/`, never from a CDN. It never uses the State's Universal Navigation header or footer, and never looks like a City or State site. Light mode only for now; dark mode is [#114](https://github.com/BetaNYC/nyc-council-mcp/issues/114).
- **Every page** ends with one source box: unofficial, BetaNYC modified this copy and how, the archive commit (linked) and its date, the build date (New York time), and the official Legistar record for that page, linked.
- **Legistar's status:** the build sends one GET, with no token, to Legistar's API and records in `build-stats.json` whether it could be reached, and when (the same outage rule as the live tools: no answer, a timeout, a 5xx or the edge's "Access Denied" 403 means down). The yellow notice says it on every page: it shows at once when Legistar was down, or when the archive is more than 3 days old. `--no-legistar-check` skips the check, and the notice then says it was not checked.
- **Visits** are counted with GoatCounter through BetaNYC's own `betanyc-count.js`, which never sends searches.

```bash
npm run build                                              # the MCP (the site imports its schema)
cd site && npm ci
node build.mjs --db ~/legistar/legistar.db --out dist      # the pages
npx pagefind --site dist                                    # search
node check-size.mjs dist                                    # size, fails over 900 MB
node check-nysds.mjs dist                                   # every page loads the design system
npm test                                                    # offline build tests
npx playwright install chromium && npm run test:a11y        # axe on sample pages
```

### Design system and accessibility

Every page is built on [NYSDS](https://designsystem.ny.gov/), with BetaNYC's colors set as its theme in `site/assets/site.css`.

- **Used:** the skip link, search box, select, button, accordion, table, badge, back-to-top button, and the alert, which is only for the time-sensitive "may be out of date" notice.
- **Not used:** the State's universal and global headers and footers, its logo, agency themes and fonts. BetaNYC is not a State agency, and the fonts are licensed to State agencies only.
- **Checked in CI:** the hosted NYSDS files match the sha256 in `nysds.json` next to them, every page of the full build loads them in the right order (`check-nysds.mjs`), and axe finds no WCAG 2.1 A or AA problem on sample pages at 1280 and 360 pixels wide (`npm run test:a11y`).

## Testing and CI

```bash
npm test                                   # builds, then runs every test offline
npm run test:live                          # the live checks in test/live/ (read-only GETs; LEGISTAR_TOKEN for the API ones)
npm run eval                               # the evaluation set in eval/ (see below)
```

Tests use Node's built-in runner (`node --test test/*.test.mjs`) and never need the network. Live checks live in `test/live/`, which `npm test` and CI never run. [CI](.github/workflows/ci.yml) runs them on every pull request to `main`, on Ubuntu (Node 22.13, 22 and 24) and Windows (Node 22), and a version guard fails any PR that changes shipped code without a version bump.

CI fails if `DATA-SOURCES.json` is invalid or leaves a tool without a source (a test checks this too), or if [`data.json`](data.json), the DCAT-US 3.0 catalog made from it, is out of date or invalid. These checks follow BetaNYC's about-data standard. Rebuild it with `python3 scripts/whats_changed.py about-data catalog DATA-SOURCES.json`. CI also checks [WHATS-CHANGED.md](WHATS-CHANGED.md) on every pull request: its format, that a published entry is only ever added to, and that a version bump comes with an entry naming the new version. `src/betanyc-tools.ts`, `scripts/whats_changed.py`, `scripts/tests/catalog_validate.py` and `scripts/mcp_shared/` are copies of BetaNYC's shared files: do not edit them here.

**Evaluation set.** [`eval/questions.json`](eval/questions.json) holds 12 realistic questions, written before scoring, each with a known answer taken from the primary record (the jehiah/nyc_legislation archive files or the City's terms file), not from this server. `npm run eval` scores them with the local tools: with `LEGISTAR_DB_PATH` set, all of them against your index; without it, the six the shipped terms file can answer (CI runs these in `test/eval.test.mjs`). `npm run eval -- --save` writes the result to [`eval/runs/`](eval/runs/). On 2026-11-18 all 12 passed against an index of archive commit 895f5bd1.

**Tests that keep the practices true.** Every tool is annotated read-only (`test/annotations.test.mjs`); the tool list plus instructions stays under a size budget (`test/tool-size.test.mjs`); requests to Legistar have a timeout, a User-Agent and a bounded retry (`test/upstream.test.mjs`); errors are plain and never carry the token (`test/errors-and-secrets.test.mjs`); every answer has a source line and lists say when there is more (`test/provenance-lists.test.mjs`); stdout carries only MCP messages (`test/stdout.test.mjs`); shared text lives once in the instructions (`test/instructions.test.mjs`); the data files match their checksums (`test/data-provenance.test.mjs`).

The council terms snapshot (`data/council-member-terms.json`) is refreshed by `node scripts/refresh-member-terms.mjs`. A [monthly workflow](.github/workflows/refresh-member-terms.yml) runs it and opens a PR when the City's rows change. The City's rows are stored as published. A district the City drops is kept in a separate `betanyc_kept_districts` block (`scripts/carry-districts.mjs`). The snapshot ships in the package, so a refresh needs a version bump like code does. The data files' SHA-256 checksums are in [`data/SHA256SUMS`](data/SHA256SUMS); the refresh rewrites it, and after a hand edit to a curated file run `node scripts/data-checksums.mjs`.

### Contributing

Issues and pull requests welcome at [github.com/BetaNYC/nyc-council-mcp](https://github.com/BetaNYC/nyc-council-mcp).

Before working on the code, read [`CONTEXT.md`](./CONTEXT.md) — the project's glossary. It
pins down the distinctions this domain punishes you for blurring: a *matter* versus a
*bill* versus a *file number* (which is not unique without its type prefix), an *event*
versus an *event item* (different id spaces), and a *position* versus a *non-position* in a
roll call (both live in the same field, so a tally must filter rather than count rows).

---

## Releases

Publishing is automated. To cut a release:

1. Bump `version` in `package.json` in a PR, with a matching [CHANGELOG.md](CHANGELOG.md) entry and a [WHATS-CHANGED.md](WHATS-CHANGED.md) entry tagged MCP. The What's changed entry is `## Unreleased: Title` until the release.
2. Merge the PR.
3. On the release day, in one commit: change `## Unreleased: Title` to `## YYYY-MM-DD: Title` (same title), give the CHANGELOG heading the same date, and point the entry's MCP version link at the dated CHANGELOG heading.
4. Push the matching tag: `git tag v<version> && git push origin v<version>`.
5. The [release workflow](.github/workflows/release.yml) runs tests, verifies the tag matches `package.json` and `server.json`, runs the two release checks (an `Unreleased:` entry left in WHATS-CHANGED.md, or an error or placeholder contact in DATA-SOURCES.json, stops it), publishes to npm with provenance, and creates a GitHub Release.
6. When it succeeds, [publish-mcp.yml](.github/workflows/publish-mcp.yml) lists that version in the [official MCP Registry](https://registry.modelcontextprotocol.io) as `io.github.BetaNYC/nyc-council-mcp`. Bump `version` in `server.json` (both places) together with `package.json`.

Prerequisite: the `NPM_TOKEN` org secret (an npm automation token with publish rights on `@betanyc`) must be configured. Do not run `npm publish` by hand.

---

## Data sources

- **Live tools:** [NYC Council Legistar API](https://council.nyc.gov/legislation/api/), provided by [Granicus](https://granicus.com/)
- **Local index:** [jehiah/nyc_legislation](https://github.com/jehiah/nyc_legislation) archive — has been mirroring Legistar since 2018, updated most weekdays
- **Press releases:** the Council's [press site](https://council.nyc.gov/press/), read through its public WordPress API and turned into plain text
- **Curated member facts:** Wikidata, Wikipedia, NYC Board of Elections certified results (party lines), council.nyc.gov and the Council's Bluesky starter pack (office accounts). Rules in [`data/README.md`](data/README.md)
- **Council districts and terms:** NYC Open Data [City Council Members (1999 to Present)](https://data.cityofnewyork.us/d/uvw5-9znb) (`uvw5-9znb`), shipped as a dated snapshot; the index trims names, loads a repeated row once, keeps the City's earlier number (marked) for a district it no longer gives, leaves any other district that is not a number blank and cuts term dates to the day

The full list, source by source, is [`DATA-SOURCES.json`](DATA-SOURCES.json) (also as a DCAT-US 3.0 catalog, [`data.json`](data.json)), and the `about_data` tool answers from it.

### Acknowledgments

This project builds on the foundational work of [@jehiah](https://github.com/jehiah), whose [nyc_legislation](https://github.com/jehiah/nyc_legislation) project has been mirroring NYC Council legislative data since 2018 and powers [intro.nyc](https://intro.nyc/).

The local SQLite index and agency snippet approach are adapted from [WillHsiaoNYC/legistar-mcp](https://github.com/WillHsiaoNYC/legistar-mcp), which introduced the two-speed architecture and role-context snippet design that v2 implements in TypeScript.

Thank you to Nathan Storey for including this project in the [Civic AI Tools Directory](https://www.civicaitools.org/directory).

---

## About BetaNYC

This project is built and maintained by [BetaNYC](https://beta.nyc), New York's
civic technology and open-data community. We work to improve lives in New York
through civic design, technology, data, and public-interest technology.

**Come do civic tech with us.** We run public events, meetups, and hands-on
data classes throughout the year — including [NYC School of Data](https://www.schoolofdata.nyc/)
and [CityCamp NYC](https://citycamp.nyc), and we host frequent civic-tech gatherings. See what's coming up on our
[events calendar](https://www.beta.nyc/events/).

**Sustain this work.** These MCP servers are free and open source. To help keep this work going and find BetaNYC's
tools, please consider [donating and becoming a Beta
Builder](https://beta.nyc/donate).

Freedom isn't free. [Support BetaNYC](https://beta.nyc/donate/).

## Related BetaNYC MCP servers

BetaNYC maintains a suite of open-source MCP servers for NYC and NYS civic data.
See the full directory, with install details for each, at
**[beta.nyc/ai-tools](https://beta.nyc/ai-tools)**.

This server pairs directly with:

- **[nyc-charter-laws-rules](https://github.com/BetaNYC/nyc-charter-laws-rules)**: trace a bill through to the Charter, Administrative Code, and Rules text it amends.
- **[nyc-budget-mcp](https://github.com/BetaNYC/New-York-City-Budget)**: connect Council members and legislation to the discretionary funding (Schedule C) they direct.

## Building on this? Tell us!

If you build something with this project, we'd love to hear about it. We can help other New Yorkers find it. BetaNYC publishes a weekly newsletter,
*This Week in NYC's Civic Technology and Open Data*.

- **[Subscribe to the newsletter](https://beta.nyc/newsletter)** to keep up with
  NYC civic tech, open data, and public-interest technology.
- **Built something, or found a story worth sharing?** [Submit a link for the
  newsletter](https://www.beta.nyc/newsletter-inbox/) and we'll consider it for
  an upcoming issue.

---

## License

MIT License — Copyright (c) 2026 BetaNYC, a project of the Fund for the City of New York

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
