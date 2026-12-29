import { ANSWER_TIMEOUT_MS, isError, requestHeaders, type Answer, type Send } from "../challenge/challenge-client";
import { isHillId } from "../game/competition";
import { field } from "../game/field";
import type { ListedRoomView } from "./room-list";
import { ROOM, isRoomId, readRoomCode, type RoomAccess } from "./room-rules";

const ROOMS_API_PATH = "/api/rooms";
const OFFLINE = { ok: false, error: "offline" } as const;

/** A room as its maker asks for it: the hill, who may find it, its optional name, its places and the maker's key. */
export interface RoomToMake {
  hillId: string;
  access: RoomAccess;
  name: string | null;
  places: number;
  key: string;
}

/** The code and the list id a newly made room answers with. */
export interface MadeRoom {
  code: string;
  id: string;
}

const isText = (v: unknown): v is string => typeof v === "string";
const isInteger = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const isListedAccess = (v: unknown): v is "closed" | "open" => v === "closed" || v === "open";

function madeRoomOf(v: unknown): MadeRoom | null {
  const code = field(v, "code");
  const id = field(v, "id");
  if (!isText(code) || !isRoomId(id)) return null;
  const normal = readRoomCode(code);
  return normal === null || normal !== code ? null : { code: normal, id };
}

function listedRoomOf(v: unknown): ListedRoomView | null {
  const [id, access, name, hostName] = ["id", "access", "name", "hostName"].map((key) => field(v, key));
  const [hillId, players, places, state] = ["hillId", "players", "places", "state"].map((key) => field(v, key));
  if (!isRoomId(id) || !isListedAccess(access)) return null;
  if (!(name === null || isText(name)) || !(hostName === null || isText(hostName))) return null;
  if (!isHillId(hillId)) return null;
  if (!isInteger(players) || players < 0) return null;
  if (!isInteger(places) || places < ROOM.MIN_PLACES || places > ROOM.MAX_PLAYERS) return null;
  if (players > places) return null;
  if (state !== "waiting" && state !== "playing") return null;
  return { id, access, name, hostName, hillId, players, places, state };
}

function roomsOf(v: unknown): readonly ListedRoomView[] | null {
  const rooms = field(v, "rooms");
  if (!Array.isArray(rooms)) return null;
  const parsed: ListedRoomView[] = [];
  for (const item of rooms) {
    const one = listedRoomOf(item);
    if (one === null) return null;
    parsed.push(one);
  }
  return parsed;
}

function requestInit(method: "GET" | "POST", key: string | null, body: unknown, signal: AbortSignal): RequestInit {
  const headers = requestHeaders(key, method === "POST");
  return method === "POST" ? { method, headers, body: JSON.stringify(body), signal } : { method, headers, signal };
}

async function respond<T>(
  send: Send,
  method: "GET" | "POST",
  key: string | null,
  body: unknown,
  parse: (v: unknown) => T | null,
  signal: AbortSignal,
): Promise<Answer<T>> {
  const response = await send(ROOMS_API_PATH, requestInit(method, key, body, signal));
  const json: unknown = await response.json();
  if (!response.ok) {
    const error = field(json, "error");
    return isError(error) ? { ok: false, error } : OFFLINE;
  }
  const value = parse(json);
  return value === null ? OFFLINE : { ok: true, value };
}

/** Sends one request, gives up after 10 s and gives null for an answer of another shape. */
async function ask<T>(
  send: Send,
  method: "GET" | "POST",
  key: string | null,
  body: unknown,
  parse: (v: unknown) => T | null,
): Promise<Answer<T>> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), ANSWER_TIMEOUT_MS);
  try {
    return await respond(send, method, key, body, parse, abort.signal);
  } catch {
    return OFFLINE;
  } finally {
    clearTimeout(timer);
  }
}

/** Makes a room of the given hill, access, name and places for the player of `key`. */
export const makeRoom = (send: Send, room: RoomToMake): Promise<Answer<MadeRoom>> =>
  ask(
    send,
    "POST",
    room.key,
    { hillId: room.hillId, access: room.access, name: room.name, places: room.places },
    madeRoomOf,
  );

/** Reads the listed rooms as everybody sees them. */
export const fetchRooms = (send: Send): Promise<Answer<readonly ListedRoomView[]>> =>
  ask(send, "GET", null, null, roomsOf);
