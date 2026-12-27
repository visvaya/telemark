// The address of the error reports (the environment variable SENTRY_DSN) goes into the built page, where the game
// reads it (src/start-reports.ts). Without one the game neither asks about reports nor sends any.
import { headersForPath, parseHeadersFile } from "./headers-rules.mjs";

export const ERROR_REPORTS_META = "telemark-error-reports";

// The chunk of the code that sends the reports (src/error-reports/sentry-send.ts), in either bundle: fetched only when
// there is an error to send and the player agreed, so nothing keeps or loads it ahead of that.
export const isReportSenderFile = (path) => /^assets\/sentry-send(?:-legacy)?-[\w-]{8}\.js$/.test(path);

// The hosts the Content-Security-Policy of the page lets it send to.
function connectSources(headersText) {
  const headers = headersForPath(parseHeadersFile(headersText), "/");
  const policy = headers.find((header) => header.name === "Content-Security-Policy")?.value ?? "";
  const directives = policy.split(";").map((directive) => directive.trim().split(/\s+/));
  return directives.find(([name]) => name === "connect-src") ?? [];
}

// The tag for the page; the build fails when the policy would refuse the reports. Messages leave the key out.
export function errorReportsTag(dsn, headersText) {
  const url = URL.canParse(dsn) ? new URL(dsn) : null;
  if (url?.protocol !== "https:" || !/^\w+$/.test(url.username) || !/\/\d+$/.test(url.pathname)) {
    throw new Error("SENTRY_DSN is not the address of a Sentry project");
  }
  if (connectSources(headersText).includes(url.origin) === false) {
    throw new Error(`SENTRY_DSN names ${url.origin}, which connect-src in public/_headers does not allow`);
  }
  return { tag: "meta", attrs: { name: ERROR_REPORTS_META, content: dsn }, injectTo: "head" };
}
