# Data shipped with the server

Four files. Each one is a single kind of fact from a single kind of source, so where a fact came from is never mixed up with other facts. All four ship in the npm package. None needs a token or network access at run time.

| File | What | Source | Official? |
|---|---|---|---|
| `council-member-terms.json` | Every council term since 1999, with district | NYC Open Data [`uvw5-9znb`](https://data.cityofnewyork.us/d/uvw5-9znb). `rows` is as published, repeated rows included. `betanyc_kept_districts` is BetaNYC's: districts the City gave in an earlier version and no longer gives | Yes for `rows`, the City's data |
| `council-wikidata.json` | Wikidata item and English Wikipedia article for each sitting member | Wikidata and Wikipedia, checked one row at a time | **No**, curated by BetaNYC |
| `council-party.json` | Party: every ballot line the member won on | NYC Board of Elections certified results | **No**, curated by BetaNYC from official results |
| `council-social.json` | Office accounts on Bluesky, Instagram, Threads, LinkedIn | council.nyc.gov first; the Council's Bluesky starter pack (which also lists personal and campaign accounts, so those are screened out); profiles last | **No**, curated by BetaNYC |

## Rules for the curated files

- **The join key is Legistar `person_id`.** It is the same number as the City's `council_member_id`. Names are never compared.
- **Every row names its source, method, check date and status.** `verified` means an official source names it; `likely` means only a weaker source does. Each row was then checked a second time, independently, and `second_check` records how and with what result. No person has reviewed the rows one by one (Noel, 2026-11-12), so the server labels all of it as BetaNYC's curation, not an official record.
- **A blank stays blank.** A member with no row, or a row with status `none`, gets `null`. No value is guessed from a name, a caucus or a party conference.
- **Party is every ballot line.** NYC has fusion voting, so a member can win on several lines, for example Democratic and Working Families, and represents all of them. Lines and votes are copied from the Board of Elections certified results for the election that gave the member their seat. A Council special election is nonpartisan: its lines are names the candidates chose, and the row says so.
- **Office accounts only.** Never campaign or personal accounts (BetaNYC's nonpartisanship rule). Facebook and X are out of scope.
- **Scope is the sitting Council.** These files cover the 51 members seated on the check date. Former members are not curated.

## Refreshing

- `council-member-terms.json`: `node scripts/refresh-member-terms.mjs`. A monthly workflow runs it and opens a PR.
- The curated files are refreshed by hand after an election or a change in who holds a seat. Re-check every changed row against its source, then update `checked_at`, then run `node scripts/data-checksums.mjs`.
- `SHA256SUMS` holds a SHA-256 checksum of each file (with LF line endings, as committed). The refresh script rewrites it; `test/data-provenance.test.mjs` fails when a file and its checksum disagree, or a file has no fetch or check date.

## History

`council-wikidata.json` began as an agent-made draft (`council-wikidata-qid-map.draft.json`, 2026-09). On 2026-11-12 every row was checked again against Wikidata and Wikipedia. District 3 was corrected: the draft still had Erik Bottcher, and the seat is now held by Carl Wilson (Q139892207). The draft's party values, taken from Wikidata, were dropped. Party now comes only from Board of Elections results.
