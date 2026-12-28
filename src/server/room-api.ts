import { isNameAllowed } from "../challenge/name-check";
import { field } from "../game/field";
import { cleanTeamName } from "../game/team-competition";
import { OWN_HILL_SPECS } from "../hills/own-hills";
import type { ListedRoom } from "../multiplayer/room-list";
import {
  ROOM,
  ROOM_ACCESS,
  isRoomId,
  readPlaces,
  readRoomCode,
  roomCode,
  type RoomAccess,
} from "../multiplayer/room-rules";
import type { RemoteRoomList } from "./room-list-types";
import { allowanceNetworkOf, answer, boundedText, networkOf, playerOf, refusal } from "./http";

const ROOMS_API_PATH = "/api/rooms";
/** The header the API uses to hand the network to the room; the room keeps neither the address nor its tags. */
export const ROOM_NETWORK_HEADER = "x-telemark-network";
/**
 * How many bytes of a room-making body are read: enough for a hill id, access, name, places and the JSON around them.
 * @internal Exported for tests; the API uses it in this module.
 */
export const MAX_ROOM_BODY_BYTES = 1024;

/** How many codes are drawn for a new room before giving up. */
const CODE_ATTEMPTS = 5;

export type RoomLimit = "make" | "join" | "list";

/** What a room object needs to make a room. */
export interface CreateRoomRequest {
  id: string;
  code: string;
  hillId: string;
  access: RoomAccess;
  name: string | null;
  places: number;
  nowMs: number;
  /** The hash of the key that makes the room, if known. */
  owner?: string;
}

/** The object of one room as the API reaches it, in another object and therefore asynchronously. */
export interface RemoteRoom {
  /** Makes the room of this object's random id; false when a room lives there already. */
  create: (request: CreateRoomRequest) => Promise<boolean>;
  fetch: (request: Request) => Promise<Response>;
  /** Ends the room when no player other than its owner is connected; false keeps it. */
  endIfEmpty: (owner: string, nowMs: number) => Promise<boolean>;
  /** True when the object still holds a living room. */
  hasRoom: () => Promise<boolean>;
}

/** The one allowance object as rooms reach it: grants rows and takes unspent rows back. */
export interface RemoteAllowance {
  grant: (network: string, rows: number, nowMs: number) => Promise<boolean>;
  returnRows: (rows: number, day: number, nowMs: number) => Promise<void>;
}

export interface RoomsDeps {
  room: (roomId: string) => RemoteRoom;
  list: RemoteRoomList;
  allowance: RemoteAllowance;
  nowMs: () => number;
  /** Draws an integer from 0 to below - 1, for the characters of a room code. */
  random: (below: number) => number;
  /** Draws a random 32-character room id. */
  newId: () => string;
  /** False when this network has made, joined or listed rooms too many lately. */
  withinLimit: (limit: RoomLimit, network: string) => Promise<boolean>;
  /** Whether the server can compute jumps on this hill. */
  isHill: (hillId: string) => boolean;
}

interface RoomInput {
  hillId: string;
  access: RoomAccess;
  name: string | null;
  places: number;
}

function defaultHillId(): string {
  const hill = OWN_HILL_SPECS[0];
  if (hill === undefined) throw new Error("the game has no hill for a room");
  return hill.id;
}

function readName(typed: unknown): { ok: true; name: string | null } | { ok: false; error: "badName" } {
  if (typed === undefined || typed === null) return { ok: true, name: null };
  if (typeof typed !== "string") return { ok: false, error: "badName" };
  const cleaned = cleanTeamName(typed);
  if (cleaned === undefined) return { ok: true, name: null };
  return isNameAllowed(cleaned) ? { ok: true, name: cleaned } : { ok: false, error: "badName" };
}

const isRoomAccess = (v: unknown): v is RoomAccess => typeof v === "string" && ROOM_ACCESS.some((one) => one === v);

function readAccess(typed: unknown): { ok: true; access: RoomAccess } | { ok: false } {
  if (typed === undefined) return { ok: true, access: "hidden" };
  return isRoomAccess(typed) ? { ok: true, access: typed } : { ok: false };
}

async function inputOf(request: Request, deps: RoomsDeps): Promise<{ input: RoomInput } | { refusal: Response }> {
  const read = await boundedText(request, MAX_ROOM_BODY_BYTES);
  if (!read.ok) return { refusal: refusal(read.error) };
  if (read.text.trim() === "")
    return { input: { hillId: defaultHillId(), access: "hidden", name: null, places: ROOM.DEFAULT_PLACES } };
  let body: unknown;
  try {
    body = JSON.parse(read.text) as unknown;
  } catch {
    return { refusal: refusal("badRequest") };
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { refusal: refusal("badRequest") };
  const hillId = field(body, "hillId");
  if (hillId !== undefined && typeof hillId !== "string") return { refusal: refusal("badRequest") };
  const chosenHill = hillId ?? defaultHillId();
  if (typeof chosenHill !== "string" || !deps.isHill(chosenHill)) return { refusal: refusal("badHill") };
  const access = readAccess(field(body, "access"));
  if (!access.ok) return { refusal: refusal("badRequest") };
  const name = readName(field(body, "name"));
  if (!name.ok) return { refusal: refusal(name.error) };
  const places = readPlaces(field(body, "places"));
  if (places === null) return { refusal: refusal("badRequest") };
  return { input: { hillId: chosenHill, access: access.access, name: name.name, places } };
}

/** Takes the rows a new room needs before a code is drawn; a refusal or failure is the answer itself. */
async function takeForRoom(deps: RoomsDeps, network: string, nowMs: number): Promise<Response | null> {
  try {
    return (await deps.allowance.grant(network, ROOM.MAKE_ROOM_ROWS, nowMs)) ? null : refusal("dayFull");
  } catch {
    return refusal("failed");
  }
}

function initialRow(roomId: string, input: RoomInput, nowMs: number): ListedRoom | null {
  if (input.access === "hidden") return null;
  return {
    id: roomId,
    access: input.access,
    name: input.name,
    hostName: null,
    hillId: input.hillId,
    players: 0,
    connected: 0,
    places: input.places,
    state: "waiting",
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    revision: 1,
  };
}

/** Ends the key's earlier empty rooms; false when one of them still has the key and another player. */
async function clearEarlierRooms(deps: RoomsDeps, owner: string, nowMs: number): Promise<boolean> {
  const owned = await deps.list.ownedBy(owner, nowMs);
  const clear = async (index: number): Promise<boolean> => {
    const claim = owned[index];
    if (claim === undefined) return true;
    const room = deps.room(claim.roomId);
    if (!(await room.endIfEmpty(owner, nowMs))) return false;
    if (await room.hasRoom()) await deps.list.disownRoom(claim.roomId, nowMs);
    else await deps.list.releaseRoom(claim.roomId, nowMs);
    return clear(index + 1);
  };
  return clear(0);
}

async function drawRoom(
  deps: RoomsDeps,
  owner: string,
  input: RoomInput,
  nowMs: number,
  attempt: number,
): Promise<Response> {
  const code = roomCode(deps.random);
  const roomId = deps.newId();
  const claim = await deps.list.claimRoom({
    roomId,
    code,
    owner,
    listed: initialRow(roomId, input, nowMs),
    nowMs,
  });
  if (claim === "taken") {
    if (attempt >= CODE_ATTEMPTS) return refusal("failed");
    return drawRoom(deps, owner, input, nowMs, attempt + 1);
  }
  if (claim === "listFull") return refusal("listFull");
  if (claim === "ownerBusy") return refusal("inRoom");
  if (claim === "failed") return refusal("failed");
  const created = await deps.room(roomId).create({
    id: roomId,
    code,
    hillId: input.hillId,
    access: input.access,
    name: input.name,
    places: input.places,
    nowMs,
    owner,
  });
  if (!created) {
    await deps.list.releaseRoom(roomId, nowMs);
    return refusal("failed");
  }
  return answer({ code, id: roomId });
}

async function makeRoom(request: Request, deps: RoomsDeps): Promise<Response> {
  const address = request.headers.get("CF-Connecting-IP") ?? "";
  if (!(await deps.withinLimit("make", networkOf(address)))) return refusal("tooMany");
  const owner = await playerOf(request);
  if (owner === null) return refusal("noKey");
  const read = await inputOf(request, deps);
  if ("refusal" in read) return read.refusal;
  const nowMs = deps.nowMs();
  const cleared = await clearEarlierRooms(deps, owner, nowMs);
  if (!cleared) return refusal("inRoom");
  const refused = await takeForRoom(deps, allowanceNetworkOf(address), nowMs);
  if (refused !== null) return refused;
  return drawRoom(deps, owner, read.input, nowMs, 1);
}

function requestTarget(pathname: string): { kind: "code"; code: string } | { kind: "listId"; id: string } | null {
  if (!pathname.startsWith(`${ROOMS_API_PATH}/`)) return null;
  const raw = pathname.slice(ROOMS_API_PATH.length + 1);
  if (raw === "" || raw.includes("/")) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const code = readRoomCode(decoded);
  if (code !== null) return { kind: "code", code };
  if (isRoomId(decoded)) return { kind: "listId", id: decoded };
  return null;
}

/** The origin a page has for a request's URL, also when the host gives the WebSocket scheme. */
function requestOrigin(url: URL): string {
  if (url.protocol === "ws:") return `http://${url.host}`;
  if (url.protocol === "wss:") return `https://${url.host}`;
  return url.origin;
}

async function joinRoom(
  request: Request,
  target: { kind: "code"; code: string } | { kind: "listId"; id: string },
  deps: RoomsDeps,
): Promise<Response> {
  if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return refusal("badRequest");
  }
  const origin = request.headers.get("Origin");
  if (origin === null || origin !== requestOrigin(new URL(request.url))) return refusal("badRequest");
  const address = request.headers.get("CF-Connecting-IP") ?? "";
  if (!(await deps.withinLimit("join", networkOf(address)))) return refusal("tooMany");
  const nowMs = deps.nowMs();
  const roomId =
    target.kind === "code"
      ? await deps.list.resolveCode(target.code, nowMs)
      : await deps.list.resolveOpen(target.id, nowMs);
  if (roomId === null) return refusal("notFound");
  // The room takes the rows and answers the refusals; the network replaces any header a client sent itself.
  const headers = new Headers(request.headers);
  headers.set(ROOM_NETWORK_HEADER, networkOf(address));
  const room = deps.room(roomId);
  const response = await room.fetch(new Request(request, { headers }));
  if (response.status === 404 && !(await room.hasRoom())) {
    await deps.list.releaseRoom(roomId, nowMs);
  }
  return response;
}

async function listedRooms(request: Request, deps: RoomsDeps): Promise<Response> {
  const address = request.headers.get("CF-Connecting-IP") ?? "";
  if (!(await deps.withinLimit("list", networkOf(address)))) return refusal("tooMany");
  const rooms = await deps.list.rooms(deps.nowMs());
  return answer({ rooms });
}

/** Answers a request for rooms; null when the address is not one of them. */
export async function answerRooms(request: Request, deps: RoomsDeps): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (pathname === ROOMS_API_PATH) {
    if (request.method === "POST") return makeRoom(request, deps);
    if (request.method === "GET") return listedRooms(request, deps);
    return refusal("notFound");
  }
  if (!pathname.startsWith(`${ROOMS_API_PATH}/`)) return null;
  const target = requestTarget(pathname);
  if (target === null) return refusal("notFound");
  return joinRoom(request, target, deps);
}
