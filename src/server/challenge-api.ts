import { dayAt, firstKeptDay, keptDayStartMs } from "../challenge/challenge-day";
import { CHALLENGE_REVISION } from "../challenge/challenge-rules";
import { MAX_INPUTS_CHARS } from "../challenge/jump-check";
import { isNameAllowed } from "../challenge/name-check";
import { CHALLENGE_API_PATH, isAttemptId, type DayTable } from "../challenge/protocol";
import { field } from "../game/field";
import { cleanTeamName } from "../game/team-competition";
import { answer, networkOf, playerOf, refusal } from "./http";
import type { DayStore } from "./day-store";

/** The store of a day as the API reaches it, in another object and therefore asynchronously. */
export type RemoteDay = {
  [K in Exclude<keyof DayStore, "dropEmptyAttempts">]: (
    ...args: Parameters<DayStore[K]>
  ) => Promise<ReturnType<DayStore[K]>>;
};

export interface ApiDeps {
  dayStore: (day: string) => RemoteDay;
  nowMs: () => number;
  /** The day the challenge began. */
  firstDay: string;
  /** False when this network has asked too often lately. */
  withinLimit: (limit: Limit, network: string) => Promise<boolean>;
}

/** Any request, and those that make a day write without a limit of its own: a start of an attempt, a change of name. */
type Limit = "ask" | "start";

/** The input of a jump, and room for the rest of the message. */
const MAX_BODY_BYTES = MAX_INPUTS_CHARS + 1000;

type Body = { ok: true; value: unknown } | { ok: false; error: "badRequest" | "tooLarge" };

/** The JSON of a request, read no further than the largest message allowed. */
async function bodyOf(request: Request): Promise<Body> {
  if (request.headers.get("Content-Type") !== "application/json" || request.body === null) {
    return { ok: false, error: "badRequest" };
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let sizeBytes = 0;
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- the parts of one body come one after another
    const { done, value } = await reader.read();
    if (done) break;
    sizeBytes += value.byteLength;
    if (sizeBytes > MAX_BODY_BYTES) return { ok: false, error: "tooLarge" };
    text += decoder.decode(value, { stream: true });
  }
  try {
    return { ok: true, value: JSON.parse(text + decoder.decode()) };
  } catch {
    return { ok: false, error: "badRequest" };
  }
}

type Handler = (deps: ApiDeps, player: string, body: unknown) => Promise<Response>;

const startAttempt: Handler = async ({ dayStore, nowMs }, player, body) => {
  const attempt = field(body, "attempt");
  if (!isAttemptId(attempt)) return refusal("badRequest");
  if (field(body, "revision") !== CHALLENGE_REVISION) return refusal("otherRevision");
  const now = nowMs();
  // The day the game showed: past midnight the attempt would otherwise go to a hill the player has not seen.
  const day = dayAt(now);
  if (field(body, "day") !== day) return refusal("dayOver");
  const outcome = await dayStore(day).issue(player, attempt, CHALLENGE_REVISION, now);
  return outcome.ok ? answer(outcome.started) : refusal(outcome.error);
};

const useAttempt: Handler = async ({ dayStore, nowMs }, player, body) => {
  const [day, attempt] = [field(body, "day"), field(body, "attempt")];
  if (typeof day !== "string" || !isAttemptId(attempt)) return refusal("badRequest");
  if (keptDayStartMs(day, nowMs()) === null) return refusal("unknownAttempt");
  const outcome = await dayStore(day).use(player, attempt, nowMs());
  return outcome.ok ? answer({ attemptsLeft: outcome.attemptsLeft }) : refusal(outcome.error);
};

const sendJump: Handler = async ({ dayStore, nowMs }, player, body) => {
  const [day, attempt, inputs] = ["day", "attempt", "inputs"].map((key) => field(body, key));
  const name = cleanTeamName(field(body, "name"));
  if (typeof day !== "string" || !isAttemptId(attempt) || typeof inputs !== "string" || name === undefined) {
    return refusal("badRequest");
  }
  if (field(body, "revision") !== CHALLENGE_REVISION) return refusal("otherRevision");
  if (!isNameAllowed(name)) return refusal("badName");
  const now = nowMs();
  if (keptDayStartMs(day, now) === null) return refusal("unknownAttempt");
  const outcome = await dayStore(day).record({ player, attempt, name, inputs }, now);
  return outcome.ok ? answer(outcome.result) : refusal(outcome.error);
};

const renamePlayer: Handler = async ({ dayStore, nowMs }, player, body) => {
  const name = cleanTeamName(field(body, "name"));
  if (name === undefined) return refusal("badRequest");
  if (!isNameAllowed(name)) return refusal("badName");
  const day = dayAt(nowMs());
  if (field(body, "day") !== day) return refusal("dayOver");
  return (await dayStore(day).rename(player, name)) ? answer({}) : refusal("notFound");
};

const forgetPlayer: Handler = async ({ dayStore, nowMs }, player, body) => {
  const day = field(body, "day");
  if (typeof day !== "string") return refusal("badRequest");
  const now = nowMs();
  // A day that is not kept holds nothing of the player.
  if (keptDayStartMs(day, now) !== null) await dayStore(day).forget(player, now);
  return answer({});
};

const POST_HANDLERS: ReadonlyMap<string, Handler> = new Map([
  ["attempt", startAttempt],
  ["use", useAttempt],
  ["jump", sendJump],
  ["name", renamePlayer],
  ["forget", forgetPlayer],
]);

async function read({ dayStore, nowMs, firstDay }: ApiDeps, request: Request, path: string): Promise<Response> {
  const now = nowMs();
  const [first = "", replays, id, ...rest] = path.split("/");
  const day = first === "today" ? dayAt(now) : first;
  if (keptDayStartMs(day, now) === null) return refusal("notFound");
  if (replays === undefined) {
    const table = await dayStore(day).table(await playerOf(request));
    return answer({ ...table, firstDay: firstKeptDay(now, firstDay) } satisfies DayTable);
  }
  if (replays !== "replay" || id === undefined || !/^\d{1,9}$/.test(id) || rest.length > 0) return refusal("notFound");
  const replay = await dayStore(day).replay(Number(id), now);
  return replay === null ? refusal("notFound") : answer(replay);
}

/** Answers a request of the daily challenge; null when the address is not one of the challenge. */
export async function answerChallenge(request: Request, deps: ApiDeps): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith(`${CHALLENGE_API_PATH}/`)) return null;
  const path = pathname.slice(CHALLENGE_API_PATH.length + 1);
  const network = networkOf(request.headers.get("CF-Connecting-IP") ?? "");
  if (!(await deps.withinLimit("ask", network))) return refusal("tooMany");
  if (request.method === "GET") return read(deps, request, path);
  const handler = request.method === "POST" ? POST_HANDLERS.get(path) : undefined;
  if (handler === undefined) return refusal("notFound");
  const writes = handler === startAttempt || handler === renamePlayer;
  if (writes && !(await deps.withinLimit("start", network))) return refusal("tooMany");
  const player = await playerOf(request);
  if (player === null) return refusal("noKey");
  const body = await bodyOf(request);
  return body.ok ? handler(deps, player, body.value) : refusal(body.error);
}
