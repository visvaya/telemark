import { challengeHill } from "../../challenge/jump-check";
import { refusal } from "../http";
import { answerRooms, type RemoteRoom, type RoomLimit, type RoomsDeps } from "../room-api";

const jsonOf = async (response: Response): Promise<unknown> => response.json();

/** The room API over rooms kept in memory, with a clock and a draw the test sets. */
export function memoryRooms(startMs: number) {
  const living = new Set<string>();
  const asked: string[] = [];
  const created: { code: string; hillId: string; nowMs: number }[] = [];
  const limited: string[] = [];
  const state = {
    nowMs: startMs,
    refused: new Set<RoomLimit>(),
    random: (_below: number): number => 0,
  };
  const room = (code: string): RemoteRoom => {
    asked.push(code);
    return {
      create: (hillId, nowMs) => {
        if (living.has(code)) return Promise.resolve(false);
        living.add(code);
        created.push({ code, hillId, nowMs });
        return Promise.resolve(true);
      },
      fetch: () => Promise.resolve(living.has(code) ? Response.json({ code }) : refusal("notFound")),
    };
  };
  const deps: RoomsDeps = {
    room,
    isHill: (hillId) => challengeHill(hillId) !== null,
    nowMs: () => state.nowMs,
    random: (below) => state.random(below) % below,
    withinLimit: async (limit, network) => {
      limited.push(`${limit} ${network}`);
      return Promise.resolve(!state.refused.has(limit));
    },
  };
  const send = async (path: string, init: RequestInit = {}) => {
    const response = await answerRooms(new Request(`https://game.example${path}`, init), deps);
    if (response === null) return { status: 0, body: null, headers: new Headers() };
    return { status: response.status, body: await jsonOf(response), headers: response.headers };
  };
  return { state, living, asked, created, limited, deps, send };
}
