// Checks of the site's security.txt (RFC 9116): who to contact about a vulnerability and until when the file
// holds. RFC 9116 asks for an Expires less than a year ahead, so the file has to be renewed; the check fails
// RENEW_BEFORE_DAYS before it runs out, which gives time to renew it in an ordinary pull request.

const DAY_MS = 24 * 60 * 60 * 1000;
export const RENEW_BEFORE_DAYS = 30;
const MAX_AHEAD_DAYS = 366;
// RFC 9116 takes the Expires date from RFC 3339: date, time and zone. Date.parse alone also takes a bare date
// or a time without a zone, which validators of security.txt refuse.
const RFC_3339_DATE_TIME =
  /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})([.][0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$/i;

/** The time of an RFC 3339 date-time, or NaN. Date.parse rolls over what RFC 3339 refuses (February 30, hour 24). */
function parseRfc3339(value) {
  const match = RFC_3339_DATE_TIME.exec(value);
  if (match === null) return Number.NaN;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number);
  const asUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const inRange =
    asUtc.getUTCFullYear() === year &&
    asUtc.getUTCMonth() === month - 1 &&
    asUtc.getUTCDate() === day &&
    asUtc.getUTCHours() === hour &&
    asUtc.getUTCMinutes() === minute &&
    asUtc.getUTCSeconds() === second;
  return inRange ? Date.parse(value) : Number.NaN;
}

/** An https address with a host: a place a report can go. */
function isHttpsContact(value) {
  return URL.canParse(value) && new URL(value).protocol === "https:" && new URL(value).hostname !== "";
}

/** The values of each field, by lowercase field name. Comments and blank lines are skipped. */
export function parseSecurityTxt(text) {
  /** @type {Map<string, string[]>} */
  const fields = new Map();
  for (const line of String(text).split(/\r?\n/)) {
    const match = /^([A-Za-z-]+):[ \t]*(.+?)[ \t]*$/.exec(line);
    // A comment starts with "#", which the pattern does not take for a field name.
    if (match === null) continue;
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
  if (contacts.length === 0 || !contacts.every(isHttpsContact)) {
    problems.push("security.txt needs at least one Contact, each an https:// address");
  }
  const expires = fields.get("expires") ?? [];
  const expiresMs = expires.length === 1 ? parseRfc3339(expires[0]) : Number.NaN;
  if (Number.isNaN(expiresMs)) {
    problems.push("security.txt needs exactly one Expires with an RFC 3339 date, time and zone");
  } else if (expiresMs - nowMs < RENEW_BEFORE_DAYS * DAY_MS) {
    problems.push(
      `security.txt expires ${expires[0]}: set Expires to a date less than a year ahead in public/.well-known/security.txt`,
    );
  } else if (expiresMs - nowMs > MAX_AHEAD_DAYS * DAY_MS) {
    problems.push(`security.txt expires ${expires[0]}, more than a year ahead: RFC 9116 asks for less`);
  }
  return problems;
}
