/**
 * Shared date helper: format a Date as YYYY-MM-DD in America/New_York.
 *
 * The Council operates on New York time. Using toISOString() (UTC) shifts the
 * calendar date after 8pm/7pm ET, which made "today"-anchored windows (upcoming
 * hearings, recent bills) off by one day in the evening. en-CA locale yields
 * ISO-style YYYY-MM-DD directly.
 */
const NY_DATE_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
});

export function nyDateString(d: Date = new Date()): string {
  return NY_DATE_FMT.format(d);
}

const NY_MINUTE_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short",
});

/** A time as "2026-12-10 09:57 EST (New York time)", the form the source lines use (#111). */
export function nyMinuteString(d: Date = new Date()): string {
  const parts = NY_MINUTE_FMT.formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")} ${get("timeZoneName")} (New York time)`;
}
