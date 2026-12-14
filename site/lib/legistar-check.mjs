// Was the Council's Legistar API reachable when this copy was made? One GET, no token, no retry,
// a short timeout. The result goes in build-stats.json and in the out-of-date notice on every page.
//
// The outage rule is PR #113's (#111), copied exactly from src/legistar.ts on
// feature/111-legistar-down-fallback (isEdgeAccessDenied, isLegistarDown): no answer (a network
// error), no answer in time, a 5xx, or the edge network's HTML "Access Denied" 403 means down.
// Any other HTTP answer (a 2xx, a 404, a 400, a 429, a 401 or 403 from Legistar itself) is
// Legistar answering, so it is up. We do not read the body except to spot the edge page.
// Anything this code cannot decide is "not checked", never a guess.

/** The same endpoint family the server's live tools use (src/legistar.ts BASE_URL). No token. */
export const LEGISTAR_CHECK_URL = "https://webapi.legistar.com/v1/nyc/bodies?$top=1";
/** LEGISTAR_DOWN_TIMEOUT_MS in #113. */
export const LEGISTAR_CHECK_TIMEOUT_MS = 10_000;
// No web address: Legistar's edge refuses a User-Agent with a URL in it (2026-12-14).
const USER_AGENT = "BetaNYC council-site build (beta.nyc)";

/** #113's isEdgeAccessDenied, unchanged. */
export function isEdgeAccessDenied(body) {
  const b = (body ?? "").trim();
  return /^<(!doctype\s+)?html[\s>]/i.test(b) && /<title>\s*Access Denied\s*<\/title>/i.test(b);
}

/** #113's isLegistarDown, for one reply: status null means no answer. */
export function isDown({ status, timedOut = false, body = null }) {
  if (timedOut) return true;
  if (status === null) return true;
  if (status >= 500) return true;
  return status === 403 && isEdgeAccessDenied(body);
}

/** A result for when no check was made. */
export function notChecked(reason = "the build was run without the Legistar check") {
  return { status: "not checked", checked_at: null, url: LEGISTAR_CHECK_URL, reason };
}

/**
 * Try Legistar once. opts.fetch and opts.clock are for tests (a fake fetch, a frozen clock).
 * Returns { status: "up" | "down" | "not checked", checked_at (ISO), http_status, url, reason }.
 */
export async function checkLegistar({ fetch: f = globalThis.fetch, clock = () => new Date(), timeoutMs = LEGISTAR_CHECK_TIMEOUT_MS } = {}) {
  if (typeof f !== "function") return notChecked("this Node has no fetch");
  const at = clock();
  const result = (status, http_status, reason) => ({ status, checked_at: at.toISOString(), http_status, url: LEGISTAR_CHECK_URL, reason });
  let res;
  try {
    res = await f(LEGISTAR_CHECK_URL, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    const name = err?.name ?? "";
    if (name === "TimeoutError" || name === "AbortError") {
      return result("down", null, `the Legistar API did not answer within ${timeoutMs / 1000} seconds`);
    }
    // #113: any other failure before a reply is "Could not reach the Legistar API", which is down.
    return result("down", null, `could not reach the Legistar API (${String(err?.cause?.code || err?.message || err).split("\n")[0]})`);
  }
  if (!res || typeof res.status !== "number") return notChecked("the check got no HTTP status");
  let body = null;
  if (res.status === 403) {
    try {
      body = await res.text();
    } catch {
      return notChecked("Legistar answered HTTP 403 but its reply could not be read");
    }
  } else {
    await res.body?.cancel?.().catch(() => {});
  }
  if (isDown({ status: res.status, body })) {
    const why = res.status === 403
      ? 'the Legistar API\'s edge network answered HTTP 403 "Access Denied", before reading any token'
      : `the Legistar API answered HTTP ${res.status}`;
    return result("down", res.status, why);
  }
  return result("up", res.status, `the Legistar API answered HTTP ${res.status}`);
}
