import { field } from "../game/field";
import { CHALLENGE_REVISION } from "./challenge-rules";
import {
  CHALLENGE_API_PATH,
  CHALLENGE_ERRORS,
  type ChallengeError,
  type DayTable,
  type JumpResult,
  type Replay,
  type StartedAttempt,
  type TableRow,
} from "./protocol";

/** A request that has no answer after this long counts as one without a network. */
export const ANSWER_TIMEOUT_MS = 10_000;

/** Why the game got no value: the server's refusal, or no answer it can use. */
export type ClientError = ChallengeError | "offline";
export type Answer<T> = { ok: true; value: T } | { ok: false; error: ClientError };

/** A failure that can pass by itself: the same request may get an answer later. */
export type PassingError = "offline" | "tooMany" | "failed";

export const isPassing = (error: ClientError): error is PassingError =>
  error === "offline" || error === "tooMany" || error === "failed";

/** The `fetch` the requests go through. */
export type Send = (url: string, init: RequestInit) => Promise<Response>;

const OFFLINE = { ok: false, error: "offline" } as const;

/** Whether a word is one of the server's refusals. */
export const isError = (v: unknown): v is ChallengeError => typeof v === "string" && Object.hasOwn(CHALLENGE_ERRORS, v);

/** The headers of a request: JSON when it posts, and the player's key when it has one. */
export const requestHeaders = (key: string | null, json: boolean): Record<string, string> => ({
  ...(json ? { "Content-Type": "application/json" } : {}),
  ...(key === null ? {} : { Authorization: `Bearer ${key}` }),
});
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isText = (v: unknown): v is string => typeof v === "string";
const isFlag = (v: unknown): v is boolean => typeof v === "boolean";

function rowOf(v: unknown): TableRow | null {
  const [id, place, name, tag] = [field(v, "id"), field(v, "place"), field(v, "name"), field(v, "tag")];
  const [distanceM, points, fell, own] = ["distanceM", "points", "fell", "own"].map((key) => field(v, key));
  if (!isNumber(id) || !isNumber(place) || !isText(name)) return null;
  if (!isNumber(distanceM) || !isNumber(points) || !isFlag(fell) || !isFlag(own)) return null;
  return { id, place, name, tag: isText(tag) ? tag : null, distanceM, points, fell, own };
}

function tableOf(v: unknown): DayTable | null {
  const [day, hillId, stored] = [field(v, "day"), field(v, "hillId"), field(v, "rows")];
  const [endsAtMs, replaysFromMs, attemptsLeft, playerCount] = [
    "endsAtMs",
    "replaysFromMs",
    "attemptsLeft",
    "playerCount",
  ].map((key) => field(v, key));
  if (!isText(day) || !isText(hillId) || !Array.isArray(stored)) return null;
  if (!isNumber(endsAtMs) || !isNumber(replaysFromMs) || !isNumber(attemptsLeft) || !isNumber(playerCount)) return null;
  const rows = stored.map(rowOf).filter((row) => row !== null);
  if (rows.length !== stored.length) return null;
  const firstDay = field(v, "firstDay");
  // A server without it, as after a return to the release before, offers no way back.
  return {
    day,
    firstDay: isText(firstDay) ? firstDay : day,
    endsAtMs,
    replaysFromMs,
    hillId,
    attemptsLeft,
    playerCount,
    rows,
  };
}

function startedOf(v: unknown): StartedAttempt | null {
  const [hillId, seed, attemptsLeft] = [field(v, "hillId"), field(v, "seed"), field(v, "attemptsLeft")];
  return isText(hillId) && isNumber(seed) && isNumber(attemptsLeft) ? { hillId, seed, attemptsLeft } : null;
}

function usedOf(v: unknown): { attemptsLeft: number } | null {
  const attemptsLeft = field(v, "attemptsLeft");
  return isNumber(attemptsLeft) ? { attemptsLeft } : null;
}

function resultOf(v: unknown): JumpResult | null {
  const [distanceM, points, fell] = [field(v, "distanceM"), field(v, "points"), field(v, "fell")];
  const [place, attemptsLeft] = [field(v, "place"), field(v, "attemptsLeft")];
  if (!isNumber(distanceM) || !isNumber(points) || !isFlag(fell) || !isNumber(attemptsLeft)) return null;
  return place === null || isNumber(place) ? { distanceM, points, fell, place, attemptsLeft } : null;
}

function replayOf(v: unknown): Replay | null {
  const [hillId, inputs, name] = [field(v, "hillId"), field(v, "inputs"), field(v, "name")];
  const [seed, revision] = [field(v, "seed"), field(v, "revision")];
  if (!isText(hillId) || !isText(inputs) || !isText(name) || !isNumber(seed) || !isNumber(revision)) return null;
  return { hillId, seed, inputs, revision, name };
}

interface Ask {
  /** The path under the address of the challenge. */
  path: string;
  key: string | null;
  /** What is posted; a request without it reads. */
  body?: unknown;
}

/** One request, its answer read with `parse`, which gives null for a body of another shape. */
async function ask<T>(send: Send, { path, key, body }: Ask, parse: (v: unknown) => T | null): Promise<Answer<T>> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), ANSWER_TIMEOUT_MS);
  try {
    const response = await send(`${CHALLENGE_API_PATH}/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(key === null ? {} : { Authorization: `Bearer ${key}` }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: abort.signal,
    });
    const json: unknown = await response.json();
    if (!response.ok) {
      const error = field(json, "error");
      return isError(error) ? { ok: false, error } : OFFLINE;
    }
    const value = parse(json);
    return value === null ? OFFLINE : { ok: true, value };
  } catch {
    // No network, no answer in time, or a body that is not JSON.
    return OFFLINE;
  } finally {
    clearTimeout(timer);
  }
}

/** The table of a day, `today` for the current one, as the player of `key` sees it. */
export const fetchDay = async (send: Send, day: string, key: string | null): Promise<Answer<DayTable>> =>
  ask(send, { path: day, key }, tableOf);

export const fetchReplay = async (send: Send, day: string, id: number): Promise<Answer<Replay>> =>
  ask(send, { path: `${day}/replay/${id}`, key: null }, replayOf);

/** An attempt of a day, by the id the game made for it. */
export interface AttemptRef {
  day: string;
  attempt: string;
}

export const requestAttempt = async (
  send: Send,
  key: string,
  { day, attempt }: AttemptRef,
): Promise<Answer<StartedAttempt>> =>
  ask(send, { path: "attempt", key, body: { day, attempt, revision: CHALLENGE_REVISION } }, startedOf);

/** Tells that the jumper of an attempt has left the edge. */
export const reportUse = async (
  send: Send,
  key: string,
  { day, attempt }: AttemptRef,
): Promise<Answer<{ attemptsLeft: number }>> => ask(send, { path: "use", key, body: { day, attempt } }, usedOf);

/** A finished jump as it is sent: the input of its frames, and the revision of the game that made it. */
export interface SentJump extends AttemptRef {
  name: string;
  inputs: string;
  revision: number;
}

export const sendJump = async (send: Send, key: string, jump: SentJump): Promise<Answer<JumpResult>> =>
  ask(send, { path: "jump", key, body: jump }, resultOf);

/** A request whose answer says only that it is done. */
async function tell(send: Send, request: Ask): Promise<Answer<null>> {
  const answer = await ask(send, request, (v) => v);
  return answer.ok ? { ok: true, value: null } : answer;
}

/** Changes the player's name in the table of today, `day` being the one the game shows. */
export const changeName = async (send: Send, key: string, day: string, name: string): Promise<Answer<null>> =>
  tell(send, { path: "name", key, body: { day, name } });

/** Removes the player's jumps and name from one day. */
export const forgetDay = async (send: Send, key: string, day: string): Promise<Answer<null>> =>
  tell(send, { path: "forget", key, body: { day } });

/** A player's key from 32 random bytes, as base64url. */
export const playerKeyFrom = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
