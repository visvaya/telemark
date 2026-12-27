/**
 * Sends reports to Sentry. This module and the library are one chunk, fetched only when there is an error to send
 * and the player agreed; its file name keeps it out of the offline cache (scripts/lib/release-rules.mjs). Nothing of
 * the game's code is imported here but types: the chunk must load also when the game's own failed as it was
 * evaluated.
 */
import { BrowserClient, defaultStackParser, makeFetchTransport, Scope } from "@sentry/browser";
import type { SeenError } from "./error-watch";
import type { SendReport } from "./reporter";
import { reportLimit, scrubbedEvent, type ReportPage } from "./scrub";

const REPORTS_PER_LOAD_LIMIT = 5;

/** What the sender below gave with the error, on its way through the library. */
const isSeenError = (data: unknown): data is SeenError =>
  typeof data === "object" && data !== null && "error" in data && data.error instanceof Error;

export function sentrySender(dsn: string, page: ReportPage, allowed: () => boolean): SendReport {
  const passes = reportLimit(REPORTS_PER_LOAD_LIMIT);
  const client = new BrowserClient({
    dsn,
    release: page.release,
    transport: makeFetchTransport,
    stackParser: defaultStackParser,
    // None of the library's own additions: no breadcrumbs, sessions, context or global handlers.
    integrations: [],
    sendClientReports: false,
    // Nothing about the user: with this off, Sentry is also told not to take the IP address from the connection.
    dataCollection: { userInfo: false },
    beforeSend(event, hint) {
      // Asked here, at the last moment, so taking the consent back stops a report already on its way.
      const seen: unknown = hint.data;
      if (!allowed() || !isSeenError(seen)) return null;
      const report = scrubbedEvent(event, seen, page);
      return report !== null && passes(report) ? report : null;
    },
  });
  const scope = new Scope();
  scope.setClient(client);
  client.init();
  return (seen) => {
    scope.captureException(seen.error, { data: seen });
  };
}
