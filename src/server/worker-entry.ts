import { CHALLENGE } from "../challenge/challenge-rules";
import { challengeHill } from "../challenge/jump-check";
import { ROOM_ALLOWANCE_NAME } from "./allowance-store";
import { answerChallenge } from "./challenge-api";
import { HEADERS, refusal } from "./http";
import { answerRooms, type RoomLimit } from "./room-api";
import { ROOM_LIST_NAME } from "./room-list-types";
import type { Env } from "./worker-env";

export interface EntryDeps {
  nowMs: () => number;
  random: (below: number) => number;
  newId: () => string;
  logFailure: (error: unknown) => void;
  waitUntil: (promise: Promise<unknown>) => void;
}

/** The Worker's fetch entry: the daily challenge's requests, then the rooms'. */
export function handleFetch(request: Request, env: Env, deps: EntryDeps): Promise<Response> {
  const answer = answerFetch(request, env, deps).catch((error: unknown) => {
    // For whoever follows the server's log: the player gets an answer the game can explain, without the details.
    deps.logFailure(error);
    return refusal("failed");
  });
  deps.waitUntil(answer);
  return answer;
}

async function answerFetch(request: Request, env: Env, deps: EntryDeps): Promise<Response> {
  const response =
    (await answerChallenge(request, {
      dayStore: (day) => env.CHALLENGE_DAYS.getByName(day),
      nowMs: deps.nowMs,
      firstDay: CHALLENGE.FIRST_DAY,
      withinLimit: async (limit, network) => {
        const limiter = limit === "start" ? env.START_LIMIT : env.API_LIMIT;
        return (await limiter.limit({ key: network })).success;
      },
    })) ??
    (await answerRooms(request, {
      room: (roomId) => env.ROOMS.getByName(roomId),
      list: env.ROOM_LIST.getByName(ROOM_LIST_NAME),
      allowance: env.ROOM_ALLOWANCE.getByName(ROOM_ALLOWANCE_NAME),
      nowMs: deps.nowMs,
      random: deps.random,
      newId: deps.newId,
      isHill: (hillId) => challengeHill(hillId) !== null,
      withinLimit: async (limit: RoomLimit, network: string) => {
        const limiter = limit === "make" ? env.ROOM_LIMIT : limit === "join" ? env.JOIN_LIMIT : env.LIST_LIMIT;
        return (await limiter.limit({ key: network })).success;
      },
    }));
  return response ?? new Response(null, { status: 404, headers: HEADERS });
}
