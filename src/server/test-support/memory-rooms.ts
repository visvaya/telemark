import { challengeHill } from "../../challenge/jump-check";
import type { ListedRoom } from "../../multiplayer/room-list";
import { refusal } from "../http";
import { answerRooms, type CreateRoomRequest, type RemoteRoom, type RoomLimit, type RoomsDeps } from "../room-api";
import { ROOM_LIST_NAME, type RemoteRoomList } from "../room-list-types";
import { RoomList } from "../room-list-object";
import { createFakeDurableObjectState } from "./cloudflare-workers";

const jsonOf = async (response: Response): Promise<unknown> => response.json();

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
    nowMs: number;
  }[] = [];
  const limited: string[] = [];
  const grants: { network: string; rows: number; nowMs: number }[] = [];
  const returns: { rows: number; day: number; nowMs: number }[] = [];
  const seenNetworks: (string | null)[] = [];
  const listCtx = createFakeDurableObjectState(ROOM_LIST_NAME);
  const listObject = new RoomList(listCtx);
  const list: RemoteRoomList = {
    claimRoom: (input) => listObject.claimRoom(input),
    releaseRoom: (roomId, code, nowMs) => listObject.releaseRoom(roomId, code, nowMs),
    replaceCode: (roomId, oldCode, candidates, nowMs) => listObject.replaceCode(roomId, oldCode, candidates, nowMs),
    undoReplaceCode: (roomId, oldCode, newCode, nowMs) => listObject.undoReplaceCode(roomId, oldCode, newCode, nowMs),
    retireCode: (roomId, code, nowMs) => listObject.retireCode(roomId, code, nowMs),
    resolveCode: (code, nowMs) => listObject.resolveCode(code, nowMs),
    resolveOpen: (listId, nowMs) => listObject.resolveOpen(listId, nowMs),
    ownedBy: (owner, nowMs) => listObject.ownedBy(owner, nowMs),
    reserveListing: (row: ListedRoom, nowMs) => listObject.reserveListing(row, nowMs),
    report: (report, nowMs) => listObject.report(report, nowMs),
    removeListing: (roomId, nowMs) => listObject.removeListing(roomId, nowMs),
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
      create: (request: CreateRoomRequest) => {
        if (living.has(roomId)) return Promise.resolve(false);
        living.set(roomId, { code: request.code, occupied: false });
        created.push({
          roomId,
          code: request.code,
          hillId: request.hillId,
          access: request.access,
          name: request.name,
          places: request.places,
          nowMs: request.nowMs,
        });
        return Promise.resolve(true);
      },
      fetch: (request) => {
        seenNetworks.push(request.headers.get("x-telemark-network"));
        const known = living.get(roomId);
        if (known === undefined) return Promise.resolve(refusal("notFound"));
        known.occupied = true;
        return Promise.resolve(Response.json({ code: known.code }));
      },
      endIfEmpty: () => {
        const known = living.get(roomId);
        if (known === undefined) return Promise.resolve(true);
        if (known.occupied) return Promise.resolve(false);
        living.delete(roomId);
        return Promise.resolve(true);
      },
      hasRoom: () => Promise.resolve(living.has(roomId)),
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
