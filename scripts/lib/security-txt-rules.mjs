// Checks of the site's security.txt (RFC 9116): who to contact about a vulnerability and until when the file
// holds. RFC 9116 asks for an Expires less than a year ahead, so the file has to be renewed; the check fails
// RENEW_BEFORE_DAYS before it runs out, which gives time to renew it in an ordinary pull request.

const DAY_MS = 24 * 60 * 60 * 1000;
export const RENEW_BEFORE_DAYS = 30;
const MAX_AHEAD_DAYS = 366;

/** The values of each field, by lowercase field name. Comments and blank lines are skipped. */
export function parseSecurityTxt(text) {
  /** @type {Map<string, string[]>} */
  const fields = new Map();
  for (const line of String(text).split(/\r?\n/)) {
    const match = /^([A-Za-z-]+):[ \t]*(.+?)[ \t]*$/.exec(line);
    if (match === null || line.startsWith("#")) continue;
    const name = match[1].toLowerCase();
    fields.set(name, [...(fields.get(name) ?? []), match[2]]);
  }
  return fields;
}

/** What is wrong with the file at the time given, as messages that say how to fix it; empty when it is fine. */
export function findSecurityTxtProblems(text, nowMs) {
  const fields = parseSecurityTxt(text);
  const problems = [];
  const contacts = fields.get("contact") ?? [];
  if (contacts.length === 0 || !contacts.every((value) => value.startsWith("https://"))) {
    problems.push("security.txt needs at least one Contact, each an https:// address");
  }
  const expires = fields.get("expires") ?? [];
  const expiresMs = expires.length === 1 ? Date.parse(expires[0]) : Number.NaN;
  if (Number.isNaN(expiresMs)) {
    problems.push("security.txt needs exactly one Expires with an ISO 8601 date and time");
  } else if (expiresMs - nowMs < RENEW_BEFORE_DAYS * DAY_MS) {
    problems.push(
      `security.txt expires ${expires[0]}: set Expires to a date less than a year ahead in public/.well-known/security.txt`,
    );
  } else if (expiresMs - nowMs > MAX_AHEAD_DAYS * DAY_MS) {
    problems.push(`security.txt expires ${expires[0]}, more than a year ahead: RFC 9116 asks for less`);
  }
  return problems;
}
