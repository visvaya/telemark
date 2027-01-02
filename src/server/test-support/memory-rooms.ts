import { challengeHill } from "../../challenge/jump-check";
import { refusal } from "../http";
import { answerRooms, type CreateRoomRequest, type RemoteRoom, type RoomLimit, type RoomsDeps } from "../room-api";
import { ROOM_LIST_NAME, type RemoteRoomList } from "../room-list-types";
import { RoomList } from "../room-list-object";
import { createFakeDurableObjectState } from "./cloudflare-workers";

const jsonOf = async (response: Response): Promise<unknown> => response.json();

const listedOf = (roomId: string, request: CreateRoomRequest) => {
  if (request.access === "hidden") return null;
  return {
    id: roomId,
    access: request.access,
    name: request.name,
    hostName: null,
    hillId: request.hillId,
    hillCount: 1,
    players: 0,
    connected: 0,
    places: request.places,
    state: "waiting" as const,
    createdAtMs: request.nowMs,
    updatedAtMs: request.nowMs,
    revision: 1,
  };
};

/** The room API over rooms kept in memory, with a clock, a draw and an allowance the test sets. */
export function memoryRooms(startMs: number) {
  const living = new Map<string, { code: string; occupied: boolean }>();
  const asked: string[] = [];
  const created: {
    roomId: string;
    code: string;
    hillId: string;
    access: string;
    name: string | null;
    places: number;
    computerLevel: number | null;
    nowMs: number;
  }[] = [];
  const limited: string[] = [];
  const grants: { network: string; rows: number; nowMs: number }[] = [];
  const returns: { rows: number; day: number; nowMs: number }[] = [];
  const seenNetworks: (string | null)[] = [];
  const listCtx = createFakeDurableObjectState(ROOM_LIST_NAME);
  const listObject = new RoomList(listCtx);
  const list: RemoteRoomList = {
    settle: (want, nowMs) => listObject.settle(want, nowMs),
    resolveCode: (code) => listObject.resolveCode(code),
    resolveOpen: (listId, nowMs) => listObject.resolveOpen(listId, nowMs),
    ownedBy: (owner) => listObject.ownedBy(owner),
    rooms: (nowMs) => listObject.rooms(nowMs),
  };
  let nextId = 1;
  const state = {
    nowMs: startMs,
    refused: new Set<RoomLimit>(),
    random: (_below: number): number => 0,
    allowance: true as boolean | "throws",
    nextId: (): string => (nextId++).toString(16).padStart(32, "0"),
  };
  const room = (roomId: string): RemoteRoom => {
    asked.push(roomId);
    return {
      create: async (request: CreateRoomRequest) => {
        if (living.has(roomId)) return { ok: false as const, reason: "failed" as const };
        const listed = listedOf(roomId, request);
        const answer = await listObject.settle(
          {
            kind: "live",
            roomId,
            codes: request.codes,
            owner: request.owner ?? null,
            listed,
          },
          request.nowMs,
        );
        if (!answer.ok) return { ok: false as const, reason: answer.reason };
        if (answer.code === null) return { ok: false as const, reason: "failed" as const };
        living.set(roomId, { code: answer.code, occupied: false });
        created.push({
          roomId,
          code: answer.code,
          hillId: request.hillId,
          access: request.access,
          name: request.name,
          places: request.places,
          computerLevel: request.computerLevel,
          nowMs: request.nowMs,
        });
        return { ok: true as const, code: answer.code };
      },
      fetch: (request) => {
        seenNetworks.push(request.headers.get("x-telemark-network"));
        const known = living.get(roomId);
        if (known === undefined) return Promise.resolve(refusal("notFound"));
        known.occupied = true;
        return Promise.resolve(Response.json({ code: known.code }));
      },
      endIfEmpty: async () => {
        const known = living.get(roomId);
        if (known === undefined) {
          await listObject.settle({ kind: "gone", roomId }, state.nowMs);
          return true;
        }
        if (known.occupied) return false;
        living.delete(roomId);
        await listObject.settle({ kind: "gone", roomId }, state.nowMs);
        return true;
      },
    };
  };
  const deps: RoomsDeps = {
    room,
    list,
    allowance: {
      grant: (network, rows, nowMs) => {
        grants.push({ network, rows, nowMs });
        if (state.allowance === "throws") return Promise.reject(new Error("the allowance failed"));
        return Promise.resolve(state.allowance);
      },
      returnRows: (rows, day, nowMs) => {
        returns.push({ rows, day, nowMs });
        return Promise.resolve();
      },
    },
    isHill: (hillId) => challengeHill(hillId) !== null,
    nowMs: () => state.nowMs,
    random: (below) => state.random(below) % below,
    newId: () => state.nextId(),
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
  return { state, living, asked, created, limited, grants, returns, seenNetworks, deps, send, listCtx, listObject };
}
