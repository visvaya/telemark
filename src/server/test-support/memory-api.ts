import { CHALLENGE_REVISION } from "../../challenge/challenge-rules";
import { answerChallenge, type ApiDeps, type RemoteDay } from "../challenge-api";
import { memoryDay } from "./memory-day";

const jsonOf = async (response: Response): Promise<unknown> => response.json();

/** The API over days kept in memory, with a clock the test sets; the challenge began long before any day of a test. */
export function memoryApi(startMs: number, firstDay = "2000-01-01") {
  const days = new Map<string, RemoteDay>();
  const asked: string[] = [];
  const players = new Set<string>();
  const limited: string[] = [];
  const state = { nowMs: startMs, refused: new Set<Parameters<ApiDeps["withinLimit"]>[0]>() };
  const deps: ApiDeps = {
    dayStore: (day) => {
      asked.push(day);
      const known = days.get(day);
      if (known !== undefined) return known;
      const { store } = memoryDay(day);
      const remote: RemoteDay = {
        issue: async (...args) => {
          players.add(args[0]);
          return Promise.resolve(store.issue(...args));
        },
        use: async (...args) => Promise.resolve(store.use(...args)),
        record: async (...args) => Promise.resolve(store.record(...args)),
        rename: async (...args) => Promise.resolve(store.rename(...args)),
        table: async (...args) => Promise.resolve(store.table(...args)),
        replay: async (...args) => Promise.resolve(store.replay(...args)),
        forget: async (...args) => {
          await Promise.resolve();
          store.forget(...args);
        },
      };
      days.set(day, remote);
      return remote;
    },
    nowMs: () => state.nowMs,
    firstDay,
    withinLimit: async (limit, network) => {
      limited.push(`${limit} ${network}`);
      return Promise.resolve(!state.refused.has(limit));
    },
  };
  const send = async (path: string, init: RequestInit = {}) => {
    const response = await answerChallenge(new Request(`https://game.example${path}`, init), deps);
    if (response === null) return { status: 0, body: null, headers: new Headers() };
    return { status: response.status, body: await jsonOf(response), headers: response.headers };
  };
  const post = async (action: string, key: string | null, body: unknown) =>
    send(`/api/challenge/${action}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key === null ? {} : { Authorization: `Bearer ${key}` }),
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  const get = async (path: string, key?: string) =>
    send(`/api/challenge/${path}`, key === undefined ? {} : { headers: { Authorization: `Bearer ${key}` } });
  const start = async (key: string, day: string, attempt: string) =>
    post("attempt", key, { day, attempt, revision: CHALLENGE_REVISION });
  return { state, asked, limited, players, send, post, get, start };
}
