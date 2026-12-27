// The server of the daily challenge for the browser tests: its own rules (answerChallenge over days kept in memory),
// answering under the page's address.
import { expect, test, type Page } from "@playwright/test";
import { playerKeyFrom } from "../../src/challenge/challenge-client";
import { DAY_MS, dayAt, dayStartMs } from "../../src/challenge/challenge-day";
import { CHALLENGE, CHALLENGE_REVISION } from "../../src/challenge/challenge-rules";
import { CHALLENGE_ERRORS } from "../../src/challenge/protocol";
import { pilotJump } from "../../src/challenge/test-support/pilot-jump";
import { field } from "../../src/game/field";
import { memoryApi } from "../../src/server/test-support/memory-api";
import { encodeInputs } from "../../src/storage/input-codec";

const API = "/api/challenge/";
/** The player whose jump of yesterday the server is given. */
export const OTHER_PLAYER_KEY = playerKeyFrom(new Uint8Array(32).fill(7));

/**
 * The challenge's server under the page's address, with the real clock; `down` cuts the page off from it, and
 * `aheadMs` puts its clock ahead.
 */
export async function serveChallenge(page: Page, prepared?: ReturnType<typeof memoryApi>) {
  const api = prepared ?? memoryApi(Date.now());
  const net = { down: false, aheadMs: 0, posts: [] as { action: string; body: unknown }[] };
  await page.route(`**${API}**`, async (route) => {
    if (net.down) return route.abort("internetdisconnected");
    api.state.nowMs = Date.now() + net.aheadMs;
    const request = route.request();
    const { pathname } = new URL(request.url());
    const body = request.postData();
    if (body !== null) net.posts.push({ action: pathname.slice(API.length), body: JSON.parse(body) });
    const answer = await api.send(pathname, { method: request.method(), headers: await request.allHeaders(), body });
    return route.fulfill({ status: answer.status, json: answer.body });
  });
  return { api, net };
}

/** Holds the server's answers under a path until the returned call lets them go. */
export async function hold(page: Page, path: string): Promise<() => void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  await page.route(`**/api/challenge/${path}`, async (route) => {
    await promise;
    await route.fallback();
  });
  return () => resolve();
}

/** Has the server refuse what is asked under a path. */
export async function refuse(page: Page, path: string, error: keyof typeof CHALLENGE_ERRORS): Promise<void> {
  await page.route(`**/api/challenge/${path}`, (route) =>
    route.fulfill({ status: CHALLENGE_ERRORS[error], json: { error } }),
  );
}

/** The paths of the tables the page asks for from now on, as they come. */
export function tablesAsked(page: Page): readonly string[] {
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() === "GET" && pathname.startsWith(API)) asked.push(pathname);
  });
  return asked;
}

interface SeededJump {
  key: string;
  name: string;
  startMs: number;
}

/** A server with a jump of each player given: played by the computer, taken as any jump is. */
export async function apiWithJumps(jumps: readonly SeededJump[]) {
  const api = memoryApi(Date.now());
  for (const { key, name, startMs } of jumps) {
    const day = dayAt(startMs);
    const attempt = "00000000-0000-4000-8000-000000000001";
    api.state.nowMs = startMs;
    const started = await api.start(key, day, attempt);
    const [hillId, seed] = [field(started.body, "hillId"), field(started.body, "seed")];
    if (typeof hillId !== "string" || typeof seed !== "number") throw new TypeError("The server gave no conditions");
    const { inputs } = pilotJump(hillId, seed, 1);
    api.state.nowMs = startMs + 60_000;
    const jump = { day, attempt, name, inputs: encodeInputs(inputs), revision: CHALLENGE_REVISION };
    const taken = await api.post("jump", key, jump);
    expect(taken.status, "the server takes the seeded jump").toBe(200);
  }
  return api;
}

/** Longer than these tests normally take: one begun this near to midnight could end on the next day. */
const MIDNIGHT_MARGIN_MS = 2 * 60_000;

/**
 * A server with a jump of yesterday by the other player, "Jussi". It can be watched only some minutes into the new
 * day, so a test begun around midnight UTC is skipped.
 */
export async function apiWithYesterdaysJump() {
  const intoDayMs = Date.now() % DAY_MS;
  test.skip(
    intoDayMs < CHALLENGE.ATTEMPT_LIFETIME_MS || intoDayMs > DAY_MS - MIDNIGHT_MARGIN_MS,
    "around midnight UTC yesterday's jumps cannot be watched",
  );
  const yesterdayMs = dayStartMs(dayAt(Date.now() - DAY_MS)) ?? 0;
  return apiWithJumps([{ key: OTHER_PLAYER_KEY, name: "Jussi", startMs: yesterdayMs + DAY_MS / 2 }]);
}
