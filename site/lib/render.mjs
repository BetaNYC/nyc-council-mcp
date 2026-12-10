// Page templates for BetaNYC's copy of Council records (issue #112).
// Pure functions: data in, HTML out. build.mjs reads the index and writes the files.
//
// Rules every page keeps (tests in site/test/):
// - BetaNYC's look (archive/betanyc/brand.md, as on the POPS map v6), NYSDS 1.24.0 components hosted
//   with the site, never nys-unavheader, nys-unavfooter, nys-globalheader or nys-globalfooter.
// - The source box: "BetaNYC modified this copy", the archive commit and its date, the build date,
//   and the official record, linked.
// - It never looks like an official City or State site: BetaNYC's logo and name, and "Unofficial" in every page's source box.
// - Relative links only, so the site works at council.beta.nyc and at betanyc.github.io/nyc-council-mcp/.

export const NYSDS_VERSION = "1.24.0";
export const SITE_NAME = "BetaNYC's copy of Council records";
export const LEGISTAR = "https://legistar.council.nyc.gov";
export const OFFICIAL = {
  legislation: { label: "NYC Council Legistar: Legislation", url: `${LEGISTAR}/Legislation.aspx` },
  calendar: { label: "NYC Council Legistar: Calendar", url: `${LEGISTAR}/Calendar.aspx` },
};
/** What the index build changes, in the words the MCP's source line uses (src/tools/local-source.ts). */
export const WHAT_BETANYC_CHANGED =
  "The build trims committee names and role titles, leaves out rows with no ID, and cuts most dates to the day " +
  "(history dates keep their New York time).";

const TZ = "America/New_York";

export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** "2024-02-08" (or an ISO time) → "February 8, 2024". The day as written, never shifted by time zone. */
export function fmtDay(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d ?? ""));
  if (!m) return "";
  const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
  return dt.toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
}

/** Same, with the weekday. */
export function fmtWeekday(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d ?? ""));
  if (!m) return "";
  const dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
  return dt.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

/** An instant → its New York day, "YYYY-MM-DD". */
export function nyDay(date) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g("year")}-${g("month")}-${g("day")}`;
}

/** An instant → "December 10, 2026, 6:05 AM New York time". */
export function nyMinute(date) {
  const s = date.toLocaleString("en-US", { timeZone: TZ, month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  return `${s} New York time`;
}

/** "Int 0001-2024" → "int-0001-2024". build.mjs adds the matter id when two bills share one. */
export function billSlug(fileNumber) {
  return String(fileNumber).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "bill";
}

/** The key the jump box looks up: "Int 0001-2024", "int 1-2024", "INT. 1-2024" → "int1-2024". */
export function jumpKey(s) {
  const t = String(s ?? "").toLowerCase().replace(/[\s.]+/g, "");
  const m = /^([a-z]*)0*(\d+)-(\d{4})([a-z]?)$/.exec(t);
  return m ? `${m[1]}${m[2]}-${m[3]}${m[4]}` : t;
}

export function statusIntent(status) {
  const s = String(status ?? "").toLowerCase();
  if (/enacted|adopted|approved|passed/.test(s)) return "success";
  if (/fail|veto|disapproved|withdrawn/.test(s)) return "danger";
  return "neutral";
}

function badge(label, intent) {
  if (!label) return "";
  // The badge's text is also in the page as plain words (the facts list), so it is never color alone.
  const i = intent === "neutral" ? "" : ` intent="${intent}"`;
  return `<nys-badge${i} label="${esc(label)}"></nys-badge>`;
}

/** The facts behind the source box on every page. */
export function sourceFacts(state) {
  const commit = state.archive_commit || "unknown";
  const commitDate = state.archive_commit_date ? new Date(state.archive_commit_date) : null;
  const built = state.last_indexed_at ? new Date(state.last_indexed_at) : null;
  return {
    commit,
    commitIso: commitDate && !isNaN(commitDate) ? commitDate.toISOString() : null,
    commitText: commitDate && !isNaN(commitDate) ? nyMinute(commitDate) : "unknown",
    builtIso: built && !isNaN(built) ? built.toISOString() : null,
    builtText: built && !isNaN(built) ? nyMinute(built) : "unknown",
  };
}

/** An instant → "Dec 10, 2026, 6:00 a.m." in New York time. */
export function nyShortMinute(date) {
  return date
    .toLocaleString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })
    .replace(/\s?AM$/, " a.m.").replace(/\s?PM$/, " p.m.");
}

/** An instant → its New York day, "December 4, 2026". */
export function nyLongDay(date) {
  return date.toLocaleDateString("en-US", { timeZone: TZ, month: "long", day: "numeric", year: "numeric" });
}

/**
 * The out-of-date notice: what Legistar's API did when this copy was made (facts.legistar, from
 * lib/legistar-check.mjs), and the archive's date. Shown from the start when Legistar was down;
 * otherwise hidden, and site.js shows it when the archive is more than 3 days old.
 */
export function staleNotice(facts) {
  const lg = facts.legistar || { status: "not checked", checked_at: null };
  const at = lg.checked_at ? new Date(lg.checked_at) : null;
  const when = at && !isNaN(at) ? `<time datetime="${esc(at.toISOString())}">${esc(nyShortMinute(at))}</time>` : null;
  let first;
  if (lg.status === "down" && when) first = `When this copy was made (${when}), the Council's Legistar API could not be reached.`;
  else if (lg.status === "up" && when) first = `When this copy was made (${when}), the Council's Legistar API could be reached.`;
  else first = "Whether the Council's Legistar API could be reached when this copy was made was not checked.";
  const d = facts.commitIso ? new Date(facts.commitIso) : null;
  const archive = d && !isNaN(d)
    ? `The archive this copy is built from was last updated on <time datetime="${esc(d.toISOString())}">${esc(nyLongDay(d))}</time>.`
    : "The date the archive this copy is built from was last updated is unknown.";
  const hidden = lg.status === "down" && when ? "" : " hidden";
  return `<div class="stale" data-legistar="${esc(lg.status)}"${hidden}><nys-alert type="warning" heading="This copy may be out of date"><p>${first} ${archive} Legistar may have newer records.</p></nys-alert></div>`;
}

/** An instant → "December 4, 2026, 7:02 p.m." in New York time. */
export function nyLongMinute(date) {
  return date
    .toLocaleString("en-US", { timeZone: TZ, month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })
    .replace(/ at /, ", ").replace(/\s?AM$/, " a.m.").replace(/\s?PM$/, " p.m.");
}

/** The source box at the foot of every page. official: { label, url } for this page's own record. */
export function sourceBox(facts, official) {
  const commitLink = facts.commit !== "unknown"
    ? `<a href="https://github.com/jehiah/nyc_legislation/commit/${esc(facts.commit)}"><code>jehiah/nyc_legislation@${esc(facts.commit)}</code></a>`
    : "<code>jehiah/nyc_legislation</code>";
  const t = (iso) => (iso ? `<time datetime="${esc(iso)}">${esc(nyLongMinute(new Date(iso)))}</time>` : "unknown");
  return `<aside class="source" aria-labelledby="source-h">
<h2 id="source-h" class="source-h">Where this comes from</h2>
<p><strong>Unofficial. BetaNYC modified this copy.</strong> It is built from ${commitLink}, a mirror of the Council's Legistar records. We trim committee names and role titles, leave out rows with no ID, and shorten most dates to the day.</p>
<ul class="source-dates">
<li>Archive last updated: ${t(facts.commitIso)}</li>
<li>This copy built: ${t(facts.builtIso)}</li>
</ul>
<p class="source-tz">Times are New York time.</p>
<p>For the official record, use <a class="official" href="${esc(official.url)}" title="${esc(official.label)}">the Council's Legistar</a>.</p>
</aside>`;
}

const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700&family=Roboto:wght@500;700&display=swap">';

const NAV = [
  ["search", "", "Search"],
  ["meetings", "meetings/", "Meetings"],
  ["bills", "bills/", "Bills by year"],
  ["about", "about/", "About"],
];

/**
 * A whole page.
 * opts: { title, root ("../.."-style prefix ending in "/" or ""), current (nav key), body, facts,
 *         official, description, pagefind: { filters: {name: value}, meta: {name: value} } | null,
 *         scripts: extra script file names under assets/ }
 */
export function page(opts) {
  const r = opts.root;
  const nav = NAV.map(([key, href, label]) =>
    `<li><a href="${r}${href || "./"}"${opts.current === key ? ' aria-current="page"' : ""}>${label}</a></li>`).join("");
  const pf = opts.pagefind;
  const pfAttrs = pf ? " data-pagefind-body" : "";
  const pfData = pf
    ? Object.entries(pf.filters || {}).filter(([, v]) => v).map(([k, v]) => `<span hidden data-pagefind-filter="${esc(k)}">${esc(v)}</span>`).join("") +
      Object.entries(pf.meta || {}).filter(([, v]) => v).map(([k, v]) => `<span hidden data-pagefind-meta="${esc(k)}">${esc(v)}</span>`).join("")
    : "";
  const scripts = (opts.scripts || []).map((s) => `<script src="${r}assets/${s}" defer></script>`).join("");
  return `<!doctype html>
<html lang="en" data-root="${r || "./"}" data-archive-date="${esc(opts.facts.commitIso || "")}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.title)} — BetaNYC's copy</title>
<meta name="description" content="${esc(opts.description || "BetaNYC's unofficial copy of New York City Council records, built from jehiah/nyc_legislation. Not the official record.")}">
<link rel="icon" href="${r}assets/favicon.svg" type="image/svg+xml">
${FONTS}
<link rel="stylesheet" href="${r}assets/nysds/${NYSDS_VERSION}/nysds-full.min.css">
<link rel="stylesheet" href="${r}assets/site.css">
<script src="${r}assets/nysds/${NYSDS_VERSION}/nysds.js" defer></script>
<script src="${r}assets/site.js" defer></script>
${scripts}<script src="${r}assets/betanyc-count.js" defer></script>
</head>
<body>
<nys-skipnav href="#main"></nys-skipnav>
<header class="site">
<a class="brand" href="https://beta.nyc"><img class="logo" src="${r}assets/betanyc-wordmark-blue.svg" alt="BetaNYC" width="89" height="30"></a><span class="sep" aria-hidden="true"></span><a class="crumb" href="${r || "./"}">${esc(SITE_NAME)}</a>
<nav class="sitenav" aria-label="Site"><ul>${nav}</ul></nav>
</header>
${staleNotice(opts.facts)}
<main id="main" tabindex="-1"${pfAttrs}>
${pfData}${opts.body}
</main>
<footer class="site">
${sourceBox(opts.facts, opts.official)}
<p class="foot">Made by <a href="https://beta.nyc">BetaNYC</a>, a civic organization. Not a City or State website. <a href="${r}about/">About this copy</a> · <a href="mailto:lab@beta.nyc">lab@beta.nyc</a></p>
</footer>
<nys-backtotop></nys-backtotop>
</body>
</html>
`;
}

function factRow(label, value) {
  return value ? `<div><dt>${esc(label)}</dt><dd>${value}</dd></div>` : "";
}

function paragraphs(text) {
  return String(text)
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p)}</p>`)
    .join("\n");
}

const VOTE_ORDER = ["Affirmative", "Negative", "Abstain", "Absent", "Excused", "Medical", "Non-voting"];
function voteRank(v) {
  const i = VOTE_ORDER.indexOf(v);
  return i < 0 ? VOTE_ORDER.length : i;
}

export function voteCounts(votes) {
  const c = new Map();
  for (const v of votes) c.set(v.vote_value || "Not recorded", (c.get(v.vote_value || "Not recorded") || 0) + 1);
  return [...c.entries()].sort((a, b) => voteRank(a[0]) - voteRank(b[0]) || a[0].localeCompare(b[0]));
}

/**
 * A bill's page.
 * b: the bills row (+ text, summary). history: matter_history rows in order, each with meetingHref or null.
 * rollCalls: [{ action, votes: [{person_name, vote_value}] }]. attachments: rows. official: {label, url}.
 */
export function billPage({ b, history, rollCalls, attachments, root, facts, official }) {
  const title = `${b.file_number}: ${b.title}`;
  const facts_ = [
    factRow("Status", esc(b.status_name)),
    factRow("Type", esc(b.type_name)),
    factRow("Committee", esc(b.body_name)),
    factRow("Introduced", esc(fmtDay(b.intro_date))),
    factRow("Passed", esc(fmtDay(b.passed_date))),
    factRow("Enacted", esc(fmtDay(b.enact_date))),
    factRow("Local Law", esc(b.local_law)),
    factRow("Version", esc(b.version)),
    factRow("Sponsors", esc(b.sponsor_names)),
  ].join("");

  const hist = history.length
    ? `<nys-table striped><table>
<caption class="vh">History of ${esc(b.file_number)}</caption>
<thead><tr><th scope="col">Date</th><th scope="col">Action</th><th scope="col">By</th><th scope="col">Result</th></tr></thead>
<tbody>
${history.map((h) => `<tr><td>${esc(fmtDay(h.action_date))}</td><td>${esc(h.action_name)}</td><td>${h.meetingHref ? `<a href="${esc(h.meetingHref)}">${esc(h.body_name)}</a>` : esc(h.body_name)}</td><td>${esc(h.passed_flag)}</td></tr>`).join("\n")}
</tbody></table></nys-table>`
    : "<p>No history in this copy.</p>";

  const votes = rollCalls.length
    ? `<nys-accordion headingLevel="3" bordered>
${rollCalls.map((rc, i) => {
  const counts = voteCounts(rc.votes).map(([v, n]) => `${n} ${v}`).join(", ");
  const head = [fmtDay(rc.action?.action_date), rc.action?.body_name, rc.action?.action_name, rc.action?.passed_flag].filter(Boolean).join(" · ");
  const rows = [...rc.votes].sort((a, b) => voteRank(a.vote_value) - voteRank(b.vote_value) || String(a.person_name).localeCompare(String(b.person_name)));
  return `<nys-accordionitem id="rc-${i + 1}" heading="${esc(`${head || "Roll call"}: ${counts}`)}">
<nys-table striped><table>
<caption class="vh">Roll call ${i + 1}: ${esc(head)}</caption>
<thead><tr><th scope="col">Member</th><th scope="col">Vote</th></tr></thead>
<tbody>
${rows.map((v) => `<tr><td>${esc(v.person_name)}</td><td>${esc(v.vote_value)}</td></tr>`).join("\n")}
</tbody></table></nys-table>
</nys-accordionitem>`;
}).join("\n")}
</nys-accordion>`
    : "<p>No roll-call votes in this copy.</p>";

  const att = attachments.length
    ? `<p class="note">These files are on Legistar's servers, so they open only when Legistar is up.</p><ul>${attachments.map((a) => `<li><a href="${esc(a.link)}">${esc(a.name || "Attachment")}</a></li>`).join("")}</ul>`
    : "<p>No attachments listed in this copy.</p>";

  const text = b.text
    ? `<nys-accordion headingLevel="3" bordered><nys-accordionitem id="full-text" heading="Show the full text of ${esc(b.file_number)}"><div class="billtext">${paragraphs(b.text)}</div></nys-accordionitem></nys-accordion>`
    : `<nys-alert type="info" heading="No text in this copy"><p>The archive has no text for this bill. Check <a href="${esc(official.url)}">the official record</a>.</p></nys-alert>`;

  const body = `<div class="wrap">
<p class="kicker">${esc(b.type_name || "Legislation")} ${badge(b.status_name, statusIntent(b.status_name))}</p>
<h1><span class="fileno">${esc(b.file_number)}</span> ${esc(b.title)}</h1>
<p><a class="official-top" href="${esc(official.url)}">Open ${esc(b.file_number)} on Legistar, the official record</a></p>
<dl class="facts">${facts_}</dl>
${b.summary ? `<h2 id="summary">Summary</h2>\n${paragraphs(b.summary)}` : ""}
<h2 id="history">History</h2>
${hist}
<h2 id="votes">Votes</h2>
${votes}
<h2 id="attachments">Attachments</h2>
${att}
<h2 id="text">Text</h2>
${text}
</div>`;
  const year = (b.intro_date || "").slice(0, 4);
  return page({
    title, root, facts, official, current: "bills", body,
    description: `${b.file_number}: ${String(b.title).slice(0, 120)} (BetaNYC's unofficial copy)`,
    pagefind: { filters: { kind: "Bill", type: b.type_name, status: b.status_name, year }, meta: { title: `${b.file_number}: ${b.title}` } },
  });
}

function meetingTime(ev) {
  return [fmtWeekday(ev.date), ev.time].filter(Boolean).join(", ");
}

/** A meeting's page. items: event_items with billHref or null. */
export function meetingPage({ ev, items, root, facts, official }) {
  const title = `${ev.body_name || "Meeting"}, ${fmtDay(ev.date)}`;
  const list = items.length
    ? `<nys-table striped><table>
<caption class="vh">Agenda of ${esc(title)}</caption>
<thead><tr><th scope="col">File</th><th scope="col">Item</th><th scope="col">Action</th></tr></thead>
<tbody>
${items.map((it) => `<tr><td>${it.billHref ? `<a href="${esc(it.billHref)}">${esc(it.file_number)}</a>` : esc(it.file_number || "")}</td><td>${esc(it.title)}</td><td>${esc(it.action_name)}</td></tr>`).join("\n")}
</tbody></table></nys-table>`
    : "<p>No agenda items in this copy.</p>";
  const body = `<div class="wrap">
<p class="kicker">Meeting ${ev.agenda_status ? badge(`Agenda: ${ev.agenda_status}`, "neutral") : ""}</p>
<h1>${esc(title)}</h1>
<p><a class="official-top" href="${esc(official.url)}">Open this meeting on Legistar, the official record</a></p>
<dl class="facts">
${factRow("When", esc(meetingTime(ev)))}
${factRow("Where", esc(ev.location))}
${factRow("Body", esc(ev.body_name))}
${factRow("Agenda status", esc(ev.agenda_status))}
</dl>
<h2 id="agenda">Agenda items</h2>
${list}
</div>`;
  return page({
    title, root, facts, official, current: "meetings", body,
    description: `${title}: agenda in BetaNYC's unofficial copy of Council records`,
    pagefind: { filters: { kind: "Meeting", type: "Meeting", year: (ev.date || "").slice(0, 4) }, meta: { title } },
  });
}

/** Meetings from the build day on, grouped by day. Each row carries its day so site.js hides days that have passed. */
export function upcomingPage({ events, root, facts, years }) {
  const byDay = new Map();
  for (const ev of events) {
    if (!byDay.has(ev.date)) byDay.set(ev.date, []);
    byDay.get(ev.date).push(ev);
  }
  const days = [...byDay.entries()].map(([day, evs]) => `<section class="day" data-day="${esc(day)}" aria-labelledby="d-${esc(day)}">
<h2 id="d-${esc(day)}">${esc(fmtWeekday(day))}</h2>
<nys-table striped><table>
<caption class="vh">Meetings on ${esc(fmtDay(day))}</caption>
<thead><tr><th scope="col">Time</th><th scope="col">Meeting</th><th scope="col">Where</th><th scope="col">Agenda</th></tr></thead>
<tbody>
${evs.map((ev) => `<tr><td>${esc(ev.time)}</td><td><a href="${esc(ev.href)}">${esc(ev.body_name)}</a></td><td>${esc(ev.location)}</td><td>${esc(ev.agenda_status)}</td></tr>`).join("\n")}
</tbody></table></nys-table>
</section>`).join("\n");
  const body = `<div class="wrap">
<h1>Meetings coming up</h1>
<nys-alert type="info" heading="Meetings change"><p>Times, places and agendas change, and this copy is only as new as its archive. Check the <a href="${OFFICIAL.calendar.url}">Council's calendar on Legistar</a> before you go.</p></nys-alert>
${days || "<p>No meetings coming up in this copy.</p>"}
<p class="none-left" hidden>No meetings coming up in this copy.</p>
<h2 id="past">Past meetings by year</h2>
<ul class="years">${years.map((y) => `<li><a href="${root}meetings/${y}/">${y}</a></li>`).join("")}</ul>
</div>`;
  return page({ title: "Meetings coming up", root, facts, official: OFFICIAL.calendar, current: "meetings", body, scripts: ["upcoming.js"] });
}

export function meetingsYearPage({ year, events, root, facts }) {
  const body = `<div class="wrap wide">
<h1>Meetings in ${esc(year)}</h1>
<p>${events.length.toLocaleString("en-US")} meetings, newest first.</p>
<nys-table striped><table>
<caption class="vh">Meetings in ${esc(year)}</caption>
<thead><tr><th scope="col">Date</th><th scope="col">Time</th><th scope="col">Meeting</th><th scope="col">Where</th></tr></thead>
<tbody>
${events.map((ev) => `<tr><td>${esc(fmtDay(ev.date))}</td><td>${esc(ev.time)}</td><td><a href="${esc(ev.href)}">${esc(ev.body_name)}</a></td><td>${esc(ev.location)}</td></tr>`).join("\n")}
</tbody></table></nys-table>
</div>`;
  return page({ title: `Meetings in ${year}`, root, facts, official: OFFICIAL.calendar, current: "meetings", body });
}

export function billsIndexPage({ years, root, facts }) {
  const body = `<div class="wrap">
<h1>Bills by year</h1>
<p>Every bill in this copy, by the year it was introduced.</p>
<ul class="years">${years.map(([y, n]) => `<li><a href="${root}bills/${y}/">${esc(y === "undated" ? "No date" : y)}</a> <span class="count">(${n.toLocaleString("en-US")})</span></li>`).join("")}</ul>
</div>`;
  return page({ title: "Bills by year", root, facts, official: OFFICIAL.legislation, current: "bills", body });
}

export function billsYearPage({ year, bills, root, facts }) {
  const label = year === "undated" ? "with no introduction date" : `introduced in ${year}`;
  const body = `<div class="wrap wide">
<h1>Bills ${esc(label)}</h1>
<p>${bills.length.toLocaleString("en-US")} bills, newest first.</p>
<nys-table striped><table>
<caption class="vh">Bills ${esc(label)}</caption>
<thead><tr><th scope="col">File</th><th scope="col">Title</th><th scope="col">Status</th><th scope="col">Introduced</th></tr></thead>
<tbody>
${bills.map((b) => `<tr><td><a href="${esc(b.href)}">${esc(b.file_number)}</a></td><td>${esc(b.title)}</td><td>${esc(b.status_name)}</td><td>${esc(fmtDay(b.intro_date))}</td></tr>`).join("\n")}
</tbody></table></nys-table>
</div>`;
  return page({ title: `Bills ${label}`, root, facts, official: OFFICIAL.legislation, current: "bills", body });
}

function jumpForm(root) {
  return `<form class="jump" action="${root}bills/" data-jump>
<nys-textinput id="jump-input" name="file" label="Go to a bill by its file number" description="For example: Int 1234-2024, Res 56-2024, LU 78-2024"></nys-textinput>
<nys-button type="submit" label="Go to the bill" variant="filled"></nys-button>
<p class="jump-msg" role="status" aria-live="polite"></p>
</form>`;
}

export function homePage({ root, facts, counts, next }) {
  const body = `<div class="wrap">
<h1>Search New York City Council records</h1>
<p class="lede">An unofficial copy of the Council's bills, votes and meetings, kept by BetaNYC. It works when the Council's Legistar site is down. Use <a href="${LEGISTAR}/">Legistar</a> for the official record.</p>
${jumpForm(root)}
<section class="search" aria-labelledby="search-h" data-search>
<h2 id="search-h">Search bills and meetings</h2>
<noscript><p>Search needs JavaScript. Without it, browse <a href="${root}bills/">bills by year</a> or <a href="${root}meetings/">meetings</a>.</p></noscript>
<div class="search-controls">
<nys-textinput id="q" type="search" label="Words to search for" description="Words in a bill's title, summary or text, a sponsor's name, or a committee"></nys-textinput>
<nys-select id="f-kind" label="Show">
<nys-option value="all" label="Bills and meetings" selected></nys-option>
<nys-option value="Bill" label="Bills only"></nys-option>
<nys-option value="Meeting" label="Meetings only"></nys-option>
</nys-select>
<nys-select id="f-type" label="Type of bill">
<nys-option value="all" label="All types" selected></nys-option>
<nys-option value="Introduction" label="Introductions"></nys-option>
<nys-option value="Resolution" label="Resolutions"></nys-option>
<nys-option value="Land Use Application" label="Land use applications"></nys-option>
</nys-select>
</div>
<p class="search-status" role="status" aria-live="polite"></p>
<ol class="results"></ol>
<nys-button class="more" label="Show more results" variant="outline" hidden></nys-button>
</section>
<h2 id="soon">Meetings in the next week</h2>
${next.length ? `<ul class="soon">${next.map((ev) => `<li data-day="${esc(ev.date)}"><a href="${esc(ev.href)}">${esc(ev.body_name)}</a>, ${esc(meetingTime(ev))}</li>`).join("")}</ul>` : "<p>None in this copy.</p>"}
<p><a href="${root}meetings/">All meetings coming up</a></p>
<h2 id="what">What is in this copy</h2>
<p>${counts.bills.toLocaleString("en-US")} bills, ${counts.events.toLocaleString("en-US")} meetings and ${counts.votes.toLocaleString("en-US")} votes.</p>
</div>`;
  return page({ title: "Search Council records", root, facts, official: OFFICIAL.legislation, current: "search", body, scripts: ["search.js", "upcoming.js"] });
}

export function aboutPage({ root, facts, counts }) {
  const body = `<div class="wrap">
<h1>About this copy</h1>
<h2 id="what">What this is</h2>
<p>BetaNYC keeps a copy of the New York City Council's legislative records: bills, their history and votes, and meetings. You can read it here when the Council's Legistar site is down, and any other time. <strong>It is not the official record.</strong> The official record is <a href="${LEGISTAR}/">the Council's Legistar site</a>.</p>
<p>This is not a City or State website. BetaNYC is a civic organization, not a government agency.</p>
<h2 id="where">Where the data comes from</h2>
<p>The pages are built from <a href="https://github.com/jehiah/nyc_legislation">jehiah/nyc_legislation</a>, an unofficial mirror of the Council's Legistar records kept by Jehiah Czebotar. BetaNYC builds a database from it with the <a href="https://github.com/BetaNYC/nyc-council-mcp">nyc-council-mcp</a> indexer, then builds these pages. The site is rebuilt every morning.</p>
<h2 id="changed">What BetaNYC changed</h2>
<p>${esc(WHAT_BETANYC_CHANGED)} The pages show the data in a new layout and leave out the bills' RTF files. Attachments link to Legistar's own servers.</p>
<p>This copy holds ${counts.bills.toLocaleString("en-US")} bills, ${counts.events.toLocaleString("en-US")} meetings, ${counts.history.toLocaleString("en-US")} history entries and ${counts.votes.toLocaleString("en-US")} votes.</p>
<h2 id="counted">What we count</h2>
<p>We count visits with GoatCounter, which uses no cookies. We send only the page's address without anything after a <code>?</code> or <code>#</code>, its title, the site you came from, and your screen width. Your searches are never sent.</p>
<h2 id="problem">Report a problem</h2>
<p>Write to <a href="mailto:lab@beta.nyc">lab@beta.nyc</a> or open an issue on <a href="https://github.com/BetaNYC/nyc-council-mcp/issues">GitHub</a>.</p>
</div>`;
  return page({ title: "About this copy", root, facts, official: OFFICIAL.legislation, current: "about", body });
}

export function notFoundPage({ facts }) {
  // 404.html is served for any missing path, at any depth, so its links are absolute from the site's base.
  const root = "/";
  const body = `<div class="wrap">
<h1>Page not found</h1>
<p>This copy has no page at this address. It may be a bill or meeting that is not in the archive yet.</p>
<p><a href="${root}">Search bills and meetings</a>, or <a href="${LEGISTAR}/">check Legistar</a>, the official record.</p>
</div>`;
  return page({ title: "Page not found", root, facts, official: OFFICIAL.legislation, current: "", body });
}
