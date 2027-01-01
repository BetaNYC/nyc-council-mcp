# What's changed

This page lists the changes to nyc-council-mcp that a reader would notice: new tools, new data, and corrections when the server gave a wrong answer. Newest first. Dates are New York dates; CHANGELOG.md gives some releases the next day's date, in UTC.

- **History begins:** 2026-05-19, the first release. Corrections made before this date may be missing.
- **Data refresh:** The live tools ask the New York City Council's Legistar API each time. The local index is as current as the last time you built it from the jehiah/nyc_legislation archive, and every answer from it says when that was. The list of Council districts and terms ships with each release; a monthly check opens a pull request when the City changes it.

To report a bug in this server or ask for a new feature, [open an issue on GitHub](https://github.com/BetaNYC/nyc-council-mcp/issues).

## 2027-01-01: You can search the City Council's press releases

- **Tags:** MCP, Data
- **What changed:** You can now search the City Council's press releases, back to January 2008. Search by words, by dates, or both. The newest come first. You can also read any one in full, with its links to bills. For example, ask "What did the Council announce in December 2026?" These are the Council's own words, not independent reporting. Each answer says so, links to the Council's press site, and gives the date we last read it. BetaNYC turns each web page into plain text, without the images. A few releases are only an image or a video, so they have no text here. If the Council takes a release off its site, we take it out too.
- **Who it affects:** Anyone who wants to know what the Council has announced. If you run this server with your own local copy, run its new press command to add the releases.
- **MCP version:** [nyc-council-mcp 2.14.0](CHANGELOG.md#2140---2027-01-01)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/147) · [How to add press releases](README.md#press-releases)

## 2026-12-31: The date a bill passed is now the day the Council voted

- **Tags:** MCP, Correction
- **What changed:** The passed date we gave for a bill was often wrong. We copied it from the Council's Legistar system, where it is the day of the last official step. For most bills that is the day the bill was filed (closed without passing) or the day it became law. So a bill that was filed could look like it had passed. Now the passed date is the day the Council approved the bill. BetaNYC works it out from the bill's list of actions. If the Council took its approval back, that approval does not count. If we find no approval, there is no passed date. Legistar's own date is still there, under a new name, final_action_date. The live tools still show Legistar's date as it is, with a note on what it means. On council.beta.nyc, bill pages now show the two dates apart. Items the Council disapproved no longer have a green label there. When you search for meetings, or ask for a bill's hearings, meetings on the same day now come in order of their time. Also changed: when you ask about upcoming Council meetings, the tool checks the Council's own calendar for changes, such as a meeting that was put off. It used to check once for every question. Now people who ask within five minutes share one check. This is easier on the Council's site. The answer says what time the check was made. A meeting more than 400 days away is not checked. Also changed: ask about a member's roles or a committee with a name we do not have, and the answer now says the name was not found. Before, it was an empty list that looked like "none". Also changed: with only a Legistar token and no local copy, the server can now find how members voted at a past meeting. The number it needs was already in the bill's history, but our instructions said it was not there. Also changed: ask who represents Council District 3, and the answer is now Carl Wilson, in office since May 13, 2026. Before, we said the seat was empty, because the City's list did not have Carl Wilson yet. We now use the City's list as updated on December 29, 2026. That list no longer gives the district for 54 older terms, mostly from 2022 and 2023. BetaNYC kept the district numbers from the City's earlier list, and the answer says so when it uses one. If you run this server with a local copy of the Council's records, run its index command again to get the new list.
- **If you used the old numbers:** Do not use an old passed_date as proof that a bill passed, or as the day of the vote. In our copy from December 30, 2026, 11,936 Introductions had this date. 8,451 of them have no Council approval on record. Another 3,482 were approved on a different day. Ask again to get the right date. A few items that did pass have no Council vote in our copy, so also check the status. If you were told District 3 was empty on or after May 13, 2026, that was wrong.
- **Who it affects:** Anyone who used the passed date of a bill, resolution or land use item, here or on council.beta.nyc. Also anyone who asks about upcoming Council meetings, or who holds a Council district.
- **MCP version:** [nyc-council-mcp 2.13.1](CHANGELOG.md#2131---2026-12-31)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/137)

## 2026-12-29: The server can show short notes from BetaNYC

- **Tags:** MCP
- **What changed:** This tool can show short notes from BetaNYC. Urgent notes tell you when a data source is down, when maintenance is planned, or when there is a newer version. We recommend keeping these on. Without them, you may not know an answer is out of date. News notes are limited. They share BetaNYC events and calls to take part, like NYC Open Data Week. To turn off news, set BETANYC_NOTICES to "urgent". To turn off everything, set it to "off". The tool only downloads our list of notes. It never sends us your question. Also changed: some answers were so long that an AI app could cut them off or show nothing. Ask where the data comes from, and you now get a short list of the sources; name one to get everything about it. Ask what changed, and you get the newest changes, with a count of the older ones and how to see them.
- **Who it affects:** Anyone who runs this server on their own computer.
- **MCP version:** [nyc-council-mcp 2.13.0](CHANGELOG.md#2130---2026-12-29)
- **More detail:** [How the notes work](README.md#notes-from-betanyc)

## 2026-12-23: Recent legislation, empty answers and missing dates corrected

- **Tags:** MCP, Correction
- **What changed:** The list of recently introduced legislation put items the Council had dated in the future, such as 2027 oversight topics, at the top. It now lists only what was introduced through today. When a tool was given a meeting, member name or file number it could not find, it gave an empty answer that looked like "none"; it now says it could not find what you named. A bill that had not passed showed a passed date of January 1 of the year 1; it now shows no date. Counting bills by committee listed "Withdrawn" and the full Council as committees; they are now counted apart. When the local index is older than the days you ask about, the list of recent bills now says so and points to the live tool, instead of coming back empty. The vote tool's own example now works.
- **If you used the old numbers:** Drop any item dated 2027 from a list of recent legislation. If a co-sponsor, voting record, agenda or hearing list from before this release was empty, check the spelling of the name or number and ask again. If you copied counts by committee, take out "Withdrawn" and "City Council".
- **Who it affects:** Everyone who uses these tools. If you keep a local index, the next `index` run after you update rebuilds it in full, once.
- **MCP version:** [nyc-council-mcp 2.12.0](CHANGELOG.md#2120---2026-12-23)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/126) · [Release notes](CHANGELOG.md#2120---2026-12-23)

## 2026-12-14: Live tools work again after Legistar's change

- **Tags:** MCP, Correction
- **What changed:** On December 14, 2026, the Council's Legistar service began refusing requests from programs that put a web address in the name they send. This server sent one, so every live tool was refused and answered from the local copy, or gave an error where there is no copy. The server now names itself without a web address, and the live tools reach Legistar again.
- **If you used the old numbers:** Nothing to redo. Answers from the local copy during the outage said so and gave the copy's date; if one mattered, ask again once you have updated.
- **Who it affects:** Everyone who uses the live tools. Update the server to 2.11.1 (`npx -y @betanyc/nyc-council-mcp@latest`).
- **MCP version:** [nyc-council-mcp 2.11.1](CHANGELOG.md#2111---2026-12-15)
- **More detail:** [Release notes](CHANGELOG.md#2111---2026-12-15)

## 2026-12-13: Live tools answer from the local copy when Legistar is down

- **Tags:** MCP, Correction
- **What changed:** On December 10, 2026, the Council's Legistar service could not be reached, and the live tools gave only an error. Now, on a server that also has the local copy of the Council's records, the live tools for a bill, a search, recent legislation, upcoming hearings, a Council member, a committee and an agenda item's votes answer from that copy when Legistar cannot be reached. Each such answer says Legistar could not be reached, when it was tried, in New York time, and the date of the copy, which may be up to about a day old. The tool for a bill's attached files has no copy: it says Legistar is down and names the tools that still work. A server waits at most 10 seconds to see whether Legistar is reachable; when it then fetches hearing agendas, those keep their normal limits. When Legistar plainly fails, these tools use the copy at once for the next 2 minutes; a slow answer does not count. Every other tool still asks Legistar each time. When Legistar answers that something was not found, or that the token is wrong, that answer stands. Also corrected: the list of Council committees showed "Withdrawn", "City Planning Commission" and "City Council" as if they were committees, and the Cultural Affairs, Libraries and International Intergroup Organizations committee had a stray space at the end of its name and was counted apart from the same committee without it. Now only committees and subcommittees are listed (including an older committee whose name lacks the word "committee"), names have no stray spaces, and the counts for the two spellings are added together. The list also comes back in well under a second; it took about 7 seconds the first time you asked.
- **If you used the old numbers:** If you copied the list of Council committees before this release, drop "Withdrawn", "City Planning Commission" and "City Council", and add the two Cultural Affairs counts that differ only by a trailing space. The numbers for every other committee are the same.
- **Who it affects:** People who run the server with the local copy of the Council's records. Also anyone running the server on Node older than 22.13: update Node first (`node --version`; the LTS version from [nodejs.org](https://nodejs.org/)), then update the server. Node 20 and older no longer get security fixes. From Node.js 22.13, its built-in database works without extra setup. That lets later releases add address and district lookups.
- **MCP version:** [nyc-council-mcp 2.11.0](CHANGELOG.md#2110---2026-12-13)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/111) · [The committees issue](https://github.com/BetaNYC/nyc-council-mcp/issues/118) · [Release notes](CHANGELOG.md#2110---2026-12-13)

## 2026-12-09: Meeting times were missing from the local index

- **Tags:** MCP, Data, Correction
- **What changed:** Answers about Council meetings from the local index gave the date but never the time of day, for every meeting, since the local index was added on May 26, 2026. For example, the November 19, 2026 Stated Meeting showed no time; Legistar lists it at 1:30 PM. Meetings now show the time the Council lists, in New York time, or say "time not listed"; meetings on the same day are in time order, and a list of a meeting's agenda now also says which meeting it is, its date and time.
- **If you used the old numbers:** If an answer gave a meeting with no time, at midnight, or with a time it did not show from the Council's record, check the time on the meeting's page on the Council's calendar at legistar.council.nyc.gov. Dates were right. Answers from the live hearings tool already had times.
- **MCP version:** [nyc-council-mcp 2.10.1](CHANGELOG.md#2101---2026-12-09)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/107) · [Release notes](CHANGELOG.md#2101---2026-12-09)

## 2026-11-19: Answers about the data say plainly whether it is official

- **Tags:** MCP
- **What changed:** When you ask where the data comes from, each answer now says one of three things: the publisher's own record, which BetaNYC did not modify; a copy BetaNYC modified, which should not be considered the official record; or data BetaNYC produced. Each answer names the dataset, its publisher and a link to it. The live Legistar answers now say BetaNYC modified them, because the server corrects known-bad member profile links and shortens very long hearing titles. Every tool now also tells your AI app that it only reads data and never changes anything, so the app does not need to ask you before running it. When the Council's Legistar service is slow or down, the live tools stop waiting after 30 seconds and say plainly what went wrong and what to try. Every answer now ends with where it came from, how current it is and a link to check it, and a list that was cut short says so and how to see the rest. A live answer's source line also says it is a copy BetaNYC modified and that Legistar is the official record, and an answer about a member says which parts come from the City's list of Council terms and which are BetaNYC's own checked facts. If you ask any list for more results than it can give, you get its maximum and a note saying so, instead of an error. When Legistar is slow, down or limiting requests while the server fetches hearing agendas, the server spends at most about 20 seconds on them, keeps the agendas it got, marks the others as unknown rather than empty, and says which are missing and why. Answers from the local index now say BetaNYC modified that copy and how, that it is not the official record, and where the official record is. A search filtered by agency says the filter is BetaNYC's own list of phrases, not an official classification. The list of upcoming meetings now puts meetings on the same day in time order; before, a 1:30 PM meeting could come before a 10:00 AM one. When an agenda item has no votes recorded, the answer now says it may not have been voted on yet, instead of an empty list alone.
- **MCP version:** [nyc-council-mcp 2.10.0](CHANGELOG.md#2100---2026-11-19)
- **More detail:** [Where the data comes from](DATA-SOURCES.json) · [Release notes](CHANGELOG.md#2100---2026-11-19)

## 2026-11-13: Two tools that explain the server and list what changed

- **Tags:** MCP
- **What changed:** Two new tools let your AI assistant answer "what changed in this server?" from this page, and "who built this?" with links to BetaNYC and to the place to report a bug in this server or ask for a new feature. This page is new too. It lists the changes a reader would notice, back to the first release. Answers about where the data comes from now also give BetaNYC's email address for questions and error reports, lab@beta.nyc.
- **MCP version:** [nyc-council-mcp 2.9.0](CHANGELOG.md#290---2026-11-13)
- **More detail:** [Release notes](CHANGELOG.md#290---2026-11-13) · [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/75) · [The contact address issue](https://github.com/BetaNYC/nyc-council-mcp/issues/77)

## 2026-11-13: Ask the server where its data comes from

- **Tags:** MCP, Data
- **What changed:** A new tool answers "where does this come from?", "how current is it?" and "is this official?". For each kind of data it names the source and its publisher, says whether it is an official record or BetaNYC's own curation, how current it is on your copy of the server, and where to check a figure or report an error. The same list of sources is published as a data catalog.
- **MCP version:** [nyc-council-mcp 2.8.0](CHANGELOG.md#280---2026-11-13)
- **More detail:** [Where the data comes from](DATA-SOURCES.json) · [Data catalog](data.json) · [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/48) · [Release notes](CHANGELOG.md#280---2026-11-13)

## 2026-11-13: Committees, chairs and districts for every member, and party for sitting members

- **Tags:** MCP, Data
- **What changed:** The server can now say which committees a member chairs or sits on, who sits on a committee, and who held a Council district on any date since 1999, from the Council's own records and the City's list of Council terms. Answers about the 51 sitting members also carry party, Wikipedia links and office social accounts, checked by BetaNYC and labeled as not an official record. Party is every ballot line the member won on, copied from Board of Elections certified results.
- **Who it affects:** Anyone asking about Council members. When the City's list of terms is behind, the answer says so: on November 12, 2026 it did not list Carl Wilson, District 3, a Council Member since May 13, 2026.
- **MCP version:** [nyc-council-mcp 2.8.0](CHANGELOG.md#280---2026-11-13)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/28) · [How the curated facts were checked](data/README.md) · [Release notes](CHANGELOG.md#280---2026-11-13)

## 2026-11-13: Search the full text of legislation, and find a Local Law by its number

- **Tags:** MCP
- **What changed:** Search now reads each bill's summary and full text, not only its title and sponsors. A new tool finds one piece of legislation by its file number or Local Law number, with its attached files, and another lists a bill's attachments with download links. Every kind of legislation, not only Introductions, now comes with a link to its page on the Council's website. Every answer from the local index now says when the index was built.
- **MCP version:** [nyc-council-mcp 2.8.0](CHANGELOG.md#280---2026-11-13)
- **More detail:** [Search issue](https://github.com/BetaNYC/nyc-council-mcp/issues/31) · [Links issue](https://github.com/BetaNYC/nyc-council-mcp/issues/45) · [Index date issue](https://github.com/BetaNYC/nyc-council-mcp/issues/25) · [Release notes](CHANGELOG.md#280---2026-11-13)

## 2026-11-13: Upcoming meetings that were postponed could show as still on

- **Tags:** MCP, Data, Correction
- **What changed:** Before November 13, 2026, the list of upcoming meetings from the local index could show a meeting as scheduled after the Council had deferred it. The Council's system changed event 22725 to Deferred without marking the record as updated, so the archive the index is built from kept the old status. On November 12, 2026, 10 of 658 meetings in 2026 differed this way. With a Legistar API key set, version 2.8.0 checks each upcoming meeting's status live.
- **If you used the old numbers:** If you planned around a meeting from this list before November 13, 2026, check its status on the Council's calendar at legistar.council.nyc.gov. Without an API key, the list still comes from the archive, so check its status on the Council's calendar before you rely on it.
- **Who it affects:** People who ran the server with a local index.
- **MCP version:** [nyc-council-mcp 2.8.0](CHANGELOG.md#280---2026-11-13)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/42) · [The fix](https://github.com/BetaNYC/nyc-council-mcp/pull/52)

## 2026-11-13: Voting records did not say when each vote happened

- **Tags:** MCP, Correction
- **What changed:** From July 26 to November 13, 2026, a member's voting record listed votes in the order the bills were introduced and gave no vote date, so a 2024 bill voted on in 2026 read like an old vote. Version 2.8.0 gives each vote's date, action and body, newest vote first.
- **If you used the old numbers:** If you dated a member's vote from the bill's introduction date in that period, check the vote's date in the bill's history, on the Council's website or with the current version.
- **MCP version:** [nyc-council-mcp 2.8.0](CHANGELOG.md#280---2026-11-13)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/41) · [The fix](https://github.com/BetaNYC/nyc-council-mcp/pull/50)

## 2026-11-13: Some member names found nobody

- **Tags:** MCP, Correction
- **What changed:** Before November 13, 2026, a member's name had to match the Council's record closely. About 30 of 181 active people in the record have a middle initial, an accent or an extra space, so "Carmen De La Rosa", "Amanda Farias" and "Althea Stevens" found nobody. Version 2.8.0 matches names word by word, ignoring case, accents, middle initials and extra spaces.
- **If you used the old numbers:** If you looked up a member, their voting record or their co-sponsors before November 13, 2026, and got no member or an empty list, that did not mean the member had no record. Ask again with the current version.
- **MCP version:** [nyc-council-mcp 2.8.0](CHANGELOG.md#280---2026-11-13)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/40) · [The fix](https://github.com/BetaNYC/nyc-council-mcp/pull/49)

## 2026-10-11: An index built on Windows was empty

- **Tags:** MCP, Correction
- **What changed:** From May 26 to October 11, 2026, building the local index on Windows found no files, stored nothing, and still reported success. The same happened on any computer when the archive's folder path held characters such as brackets or "(x86)". Version 2.7.0 builds the index on Windows, and stops with an error when it finds no files. Two users diagnosed the problem.
- **If you used the old numbers:** If you built the index on Windows, or from a folder whose path had brackets or "(x86)", before October 11, 2026, it was empty, and an empty answer from it meant nothing. Rebuild the index with the current version and ask again.
- **Who it affects:** People who built a local index on Windows or from such a folder.
- **MCP version:** [nyc-council-mcp 2.7.0](CHANGELOG.md#270---2026-10-11)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/12) · [The fix](https://github.com/BetaNYC/nyc-council-mcp/pull/39)

## 2026-10-11: One member's profile link opened another member's page

- **Tags:** MCP, Data, Correction
- **What changed:** Before October 11, 2026, the Council's record for Council Member Virginia Maloney carried Council Member Elsie Encarnación's profile link, and the server passed it on. Version 2.7.0 corrected the link and flags a profile link that two people in the same answer share. The Council fixed its record later; on November 12, 2026 it gave Council Member Maloney's own page.
- **If you used the old numbers:** If you used a profile link for Council Member Maloney from this server before October 11, 2026, it pointed to Council Member Encarnación's page. Use the member pages on council.nyc.gov.
- **MCP version:** [nyc-council-mcp 2.7.0](CHANGELOG.md#270---2026-10-11)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/38) · [The fix](https://github.com/BetaNYC/nyc-council-mcp/pull/39)

## 2026-07-26: Votes and bill histories without an API key

- **Tags:** MCP, Data
- **What changed:** The local index now holds every recorded roll-call vote and each bill's history, so the vote tools work without an API key. A bill decided in committee and then by the full Council shows both roll calls, each with its own tally, and an absent member is not counted as a vote.
- **MCP version:** [nyc-council-mcp 2.6.0](CHANGELOG.md#260---2026-07-27)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/30) · [Release notes](CHANGELOG.md#260---2026-07-27)

## 2026-07-26: A bill number shared by two kinds of legislation returned only one

- **Tags:** MCP, Correction
- **What changed:** From July 6 to July 26, 2026, looking up a bill by its number without its type returned the first match and hid the others. "0540-2026" returned Int 0540-2026, an Introduction still in committee, and hid Res 0540-2026, the adopted resolution. Version 2.6.0 names every match and asks which one you mean.
- **If you used the old numbers:** If you looked up a bill by a number without "Int", "Res" or "LU" in that period, check that you got the one you meant: look it up again with its type.
- **MCP version:** [nyc-council-mcp 2.6.0](CHANGELOG.md#260---2026-07-27)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/27) · [The fix](https://github.com/BetaNYC/nyc-council-mcp/pull/33)

## 2026-07-26: Meeting agendas were not linked to the bills on them

- **Tags:** MCP, Data, Correction
- **What changed:** From May 26 to July 26, 2026, the local index did not link a meeting's agenda items to the bills on them, though the archive it is built from has those links. Asking which meetings a bill was heard at always found none, and a meeting's agenda listed its items with no bill numbers or statuses. Version 2.6.0 links them.
- **If you used the old numbers:** If you asked which meetings a bill was heard at in that period and got none, that did not mean it had no hearings. If you used a meeting's agenda from the local index, it had no bill numbers. Ask again with the current version, after running its index command, which rebuilds an older index in full.
- **Who it affects:** People who ran the server with a local index.
- **MCP version:** [nyc-council-mcp 2.6.0](CHANGELOG.md#260---2026-07-27)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/26) · [The fix](https://github.com/BetaNYC/nyc-council-mcp/pull/33)

## 2026-07-21: Vote tools answered with an empty list

- **Tags:** MCP, Correction
- **What changed:** From May 26 to July 21, 2026, the tools for how members voted on a bill and for a member's voting record answered from the local index with an empty list, because the index held no votes. An empty list read as "no votes", which was wrong. Version 2.5.0 answered with an error naming the gap instead, and version 2.6.0, on July 26, filled the index with votes.
- **If you used the old numbers:** An empty vote list from this server in that period did not mean the member or the bill had no votes. Ask again with the current version, or check the bill on the Council's website.
- **MCP version:** [nyc-council-mcp 2.5.0](CHANGELOG.md#250---2026-07-22)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/19) · [The fix](https://github.com/BetaNYC/nyc-council-mcp/pull/24)

## 2026-07-21: Tools ignored settings they did not have, without saying so

- **Tags:** MCP, Correction
- **What changed:** From May 19 to July 21, 2026, when an AI assistant passed a setting a tool does not have, the tool dropped it without saying so. The answer looked right but could answer a different question. Version 2.5.0 refuses the call and names the settings the tool does accept.
- **If you used the old numbers:** We know of no wrong answer this caused. If you asked a question then that named something a tool could not filter on, ask it again with the current version.
- **MCP version:** [nyc-council-mcp 2.5.0](CHANGELOG.md#250---2026-07-22)
- **More detail:** [The issue](https://github.com/BetaNYC/nyc-council-mcp/issues/20) · [The fix](https://github.com/BetaNYC/nyc-council-mcp/pull/23)

## 2026-07-16: A link to each Introduction's page

- **Tags:** MCP
- **What changed:** Answers about Introductions now carry a link a person can open, through intro.nyc. Other kinds of legislation got links in version 2.8.0.
- **MCP version:** [nyc-council-mcp 2.3.0](CHANGELOG.md#230---2026-07-17)
- **More detail:** [The pull request](https://github.com/BetaNYC/nyc-council-mcp/pull/13) · [Release notes](CHANGELOG.md#230---2026-07-17)

## 2026-07-07: The local index left out every Resolution and Land Use item

- **Tags:** MCP, Data, Correction
- **What changed:** From May 26 to July 7, 2026, the local index held only Introductions, though the README said it held all bills and resolutions. If you rebuilt your index the usual way after updating, it stayed incomplete until version 2.6.0 on July 26, 2026. About 40% of all matters, 6,030 Resolutions and 2,497 Land Use Applications, were missing, so searches for them found nothing. Live searches with several words also matched almost nothing, because they looked for the words as one exact phrase. Version 2.2.0 indexes all three kinds and matches each word in any order.
- **If you used the old numbers:** If a search between May 26 and July 26, 2026 found no Resolution or Land Use item, or a live search with several words found nothing before July 7, 2026, that did not mean none existed. Search again with the current version, after running its index command, which rebuilds an older index in full. Counts of legislation from the local index between May 26 and July 26, 2026 left out most Resolutions and Land Use items.
- **Who it affects:** People who built a local index, and anyone who used the live search with more than one word.
- **MCP version:** [nyc-council-mcp 2.2.0](CHANGELOG.md#220---2026-07-07)
- **More detail:** [The fix](https://github.com/BetaNYC/nyc-council-mcp/pull/10) · [Release notes](CHANGELOG.md#220---2026-07-07)

## 2026-07-06: Agency filter, multi-word searches and evening dates gave wrong answers

- **Tags:** MCP, Correction
- **What changed:** Until July 6, 2026, the agency setting on the local legislation search did not filter results. A local search with several words matched only that exact phrase. Live searches and member, committee and bill lookups with several words, such as "public housing", found nothing. A bill number without its type found nothing, and date ranges asked for after 8 p.m. New York time were off by one day. Version 2.1.1 fixes all of these.
- **If you used the old numbers:** If you searched by agency before July 6, 2026, the results were not limited to that agency: search again. If a search or a member, committee or bill lookup with several words, or a bill number without its type, found nothing before July 6, 2026, ask again. If you asked for recent or upcoming items after 8 p.m. New York time, the date range may have been a day off: ask again.
- **MCP version:** [nyc-council-mcp 2.1.1](CHANGELOG.md#211---2026-07-06)
- **More detail:** [The fix](https://github.com/BetaNYC/nyc-council-mcp/pull/8) · [Release notes](CHANGELOG.md#211---2026-07-06)

## 2026-07-01: Upcoming hearings list their agenda items

- **Tags:** MCP
- **What changed:** Each upcoming hearing now lists the bills and other items on its agenda.
- **MCP version:** [nyc-council-mcp 2.1.0](CHANGELOG.md#210---2026-07-01)
- **More detail:** [The pull request](https://github.com/BetaNYC/nyc-council-mcp/pull/5) · [Release notes](CHANGELOG.md#210---2026-07-01)

## 2026-05-26: A local index for fast search, beside the live Council data

- **Tags:** MCP
- **What changed:** Version 2 added a local index built from the jehiah/nyc_legislation archive of the Council's records, for fast search without an API key, beside the live tools that ask the Council's Legistar API.
- **MCP version:** [nyc-council-mcp 2.0.0](CHANGELOG.md#200---2026-05-26)
- **More detail:** [The pull request](https://github.com/BetaNYC/nyc-council-mcp/pull/3) · [Release notes](CHANGELOG.md#200---2026-05-26)

## 2026-05-19: First release

- **Tags:** MCP
- **What changed:** The first version of the server: bills, hearings, votes, committees and Council members, from the Council's Legistar API.
- **MCP version:** [nyc-council-mcp 1.0.0](CHANGELOG.md#100---2026-05-19)
- **More detail:** [The release on GitHub](https://github.com/BetaNYC/nyc-council-mcp/releases/tag/v1.0.0) · [Release notes](CHANGELOG.md#100---2026-05-19)
