/**
 * What a report may hold, and how often one is sent. The report is built anew from the listed fields, so whatever
 * else the event carries (the address, the user, breadcrumbs, contexts, extra data) stays behind.
 */
import type { ErrorEvent, Exception, StackFrame } from "@sentry/browser";

/** What the page says about itself in every report. */
export interface ReportPage {
  origin: string;
  release: string;
  userAgent: string;
}

const TYPE_LENGTH_LIMIT = 80;
const VALUE_LENGTH_LIMIT = 200;

// The engine's own words, in which the quoted part is a name in the code; it is what makes the report useful.
const CODE_NAME_MESSAGE = /^Cannot (?:read|set) properties of (?:undefined|null) \((?:reading|setting) '[\w$]+'\)$/;

/** A message without what it quotes: a quoted part may be a name, a file or a piece of a save. */
function cleanMessage(message: string): string {
  if (CODE_NAME_MESSAGE.test(message)) return message;
  return (
    message
      .replaceAll(/[a-z][a-z+.-]*:\/\/\S+/gi, "<url>")
      // From the first quote to the last, so that a quote inside the quoted text does not end it early.
      .replace(/"[\s\S]*"/, '"…"')
      .replace(/`[\s\S]*`/, "`…`")
      .replace(/'[\s\S]*'/, "'…'")
      .slice(0, VALUE_LENGTH_LIMIT)
  );
}

/** The frames in the game's own files, each with the path of its file and no more. */
function ownFrames(frames: readonly StackFrame[], origin: string): StackFrame[] {
  return frames.flatMap((frame) => {
    const { filename, lineno, colno } = frame;
    if (filename?.startsWith(`${origin}/`) !== true) return [];
    const path = new URL(filename).pathname;
    const name = frame.function?.slice(0, TYPE_LENGTH_LIMIT) ?? "?";
    return [{ filename: path, function: name, lineno: lineno ?? 0, colno: colno ?? 0, in_app: true }];
  });
}

function cleanException({ type, value, stacktrace }: Exception, origin: string): Exception | null {
  const frames = stacktrace?.frames ?? [];
  const own = ownFrames(frames, origin);
  // A stack with none of the game's files is from someone else's script, such as a browser extension.
  if (frames.length > 0 && own.length === 0) return null;
  return {
    type: (type ?? "Error").slice(0, TYPE_LENGTH_LIMIT),
    value: cleanMessage(value ?? ""),
    stacktrace: { frames: own },
  };
}

/** The report to send for an event, or null when there is nothing of the game's to say. */
export function scrubbedEvent(
  event: ErrorEvent,
  seen: { atMs: number; screen: string },
  page: ReportPage,
): ErrorEvent | null {
  const values = (event.exception?.values ?? []).flatMap((exception) => cleanException(exception, page.origin) ?? []);
  if (values.length === 0) return null;
  return {
    type: undefined,
    ...(event.event_id === undefined ? {} : { event_id: event.event_id }),
    timestamp: seen.atMs / 1000,
    platform: "javascript",
    level: "error",
    release: page.release,
    tags: { screen: seen.screen },
    // Sentry reads the browser and the system from this.
    request: { headers: { "User-Agent": page.userAgent } },
    exception: { values },
  };
}

/** Lets the same error through once, and only so many in all, while the page is open. */
export function reportLimit(cap: number): (event: ErrorEvent) => boolean {
  const sent = new Set<string>();
  return (event) => {
    const [first] = event.exception?.values ?? [];
    const key = JSON.stringify([first?.type, first?.value, first?.stacktrace?.frames?.at(-1)]);
    if (sent.size >= cap || sent.has(key)) return false;
    sent.add(key);
    return true;
  };
}
