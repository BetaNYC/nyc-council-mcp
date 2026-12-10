/**
 * Every tool failure as one isError answer (#92): a plain sentence saying what went wrong and
 * what to try, no stack trace, an upstream body cut to 500 characters, and the Legistar token
 * removed wherever it might appear (#87). Built on toolError from the shared module.
 */

import { ZodError } from "zod";
import { errorSummary, toolError, type ToolResult } from "../betanyc-tools.js";
import { LegistarError, isEdgeAccessDenied, isLegistarDown, legistarDownReason } from "../legistar.js";
import { nyMinuteString } from "../dates.js";
import { unknownParamMessage } from "./unknown-param.js";

type ToolDefLike = Parameters<typeof unknownParamMessage>[2][number];

function legistarHint(status: number | null): string {
  if (status === 401 || status === 403) return "Check that LEGISTAR_TOKEN is a valid Legistar API token.";
  if (status === 400 || status === 404) return "Check the id or file number, then try again.";
  if (status === 429) return "Legistar is limiting requests: try again in a minute.";
  return "Try again in a minute. If it keeps failing, the local-index tools (search_legislation, get_matter, get_bill_history) still work.";
}

export function failure(
  err: unknown,
  toolName: string,
  defs: readonly ToolDefLike[],
  token: string | null = null
): ToolResult {
  const secrets = [token];
  const unknown = unknownParamMessage(err, toolName, defs);
  if (unknown) return toolError(unknown, { secrets });
  if (err instanceof ZodError) {
    const what = err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
    return toolError(`${toolName} got arguments it cannot use (${what}). Check the arguments and try again.`, { secrets });
  }
  if (isLegistarDown(err)) {
    // The edge's HTML page is named in the reason, not repeated; any other body is kept.
    const body = isEdgeAccessDenied(err.body) ? null : err.body;
    return toolError(legistarDownMessage(err, toolName), { upstreamBody: body, secrets });
  }
  if (err instanceof LegistarError) {
    return toolError(`${err.message} ${legistarHint(err.status)}`, { upstreamBody: err.body, secrets });
  }
  // One plain line (errorSummary, shared module 1.5.2): never a stack frame, at most 300
  // characters. toolError then removes the token.
  return toolError(errorSummary(err), { secrets });
}

/**
 * The error a live tool gives when Legistar cannot be reached and it has no local answer (#111):
 * get_bill_attachments, every live tool when the server has no local index, and get_bill_history
 * in live-only mode. It says Legistar is down, when it was tried, and which tools still answer.
 * The edge's HTML page is not repeated: the reason names it.
 */
export function legistarDownMessage(err: LegistarError, toolName: string): string {
  const head = `Legistar is down: it could not be reached when this server tried it at ${nyMinuteString(err.triedAt)} (${legistarDownReason(err)}).`;
  const local =
    toolName === "get_bill_attachments"
      ? " get_bill_attachments has no copy in the local index, so it cannot answer until Legistar is back. " +
        "The local tools still answer from BetaNYC's copy of the Council's records: get_matter (by file number) lists the attachments the index has, with download links; " +
        "search_legislation and get_bill_history work too (they need LEGISTAR_DB_PATH)."
      : " Try again in a few minutes. The local tools (search_legislation, get_matter, get_bill_history, upcoming_events) still answer from BetaNYC's copy of the Council's records (they need LEGISTAR_DB_PATH).";
  return head + local;
}
