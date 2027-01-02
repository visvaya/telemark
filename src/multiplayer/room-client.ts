import { ask, type Answer, type Send } from "../challenge/challenge-client";
import { isHillId, type CpuLevelSetting } from "../game/competition";
import { field } from "../game/field";
import type { ListedRoomView } from "./room-list";
import { parseAll } from "./room-protocol";
import { ROOM, isRoomId, readRoomCode, type RoomAccess } from "./room-rules";

const ROOMS = { api: "/api", path: "rooms" } as const;

/** A room as its maker asks for it: the hill, who may find it, its name, places and computer jumpers, and the key. */
export interface RoomToMake {
  hillId: string;
  access: RoomAccess;
  name: string | null;
  places: number;
  computerLevel: CpuLevelSetting | null;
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
  const [hillId, hillCount] = ["hillId", "hillCount"].map((key) => field(v, key));
  const [players, places, state] = ["players", "places", "state"].map((key) => field(v, key));
  if (!isRoomId(id) || !isListedAccess(access)) return null;
  if (!(name === null || isText(name)) || !(hostName === null || isText(hostName))) return null;
  if (!isHillId(hillId) || !isInteger(hillCount) || hillCount < 1) return null;
  if (!isInteger(players) || players < 0) return null;
  if (!isInteger(places) || places < ROOM.MIN_PLACES || places > ROOM.MAX_PLAYERS) return null;
  if (players > places) return null;
  if (state !== "waiting" && state !== "playing") return null;
  return { id, access, name, hostName, hillId, hillCount, players, places, state };
}

/** Makes a room of the given hill, access, name and places for the player of `key`. */
export const makeRoom = (send: Send, { key, ...room }: RoomToMake): Promise<Answer<MadeRoom>> =>
  ask(send, { ...ROOMS, key, body: room }, madeRoomOf);

/** Reads the listed rooms as everybody sees them. */
export const fetchRooms = (send: Send): Promise<Answer<readonly ListedRoomView[]>> =>
  ask(send, { ...ROOMS, key: null }, (v) => parseAll(field(v, "rooms"), listedRoomOf));
