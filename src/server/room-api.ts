import { field } from "../game/field";
import { OWN_HILL_SPECS } from "../hills/own-hills";
import { ROOM, roomCode, readRoomCode } from "../multiplayer/room-rules";
import { allowanceNetworkOf, answer, boundedText, networkOf, playerOf, refusal } from "./http";

const ROOMS_API_PATH = "/api/rooms";
/** The header the API uses to hand the network to the room; the room keeps neither the address nor its tags. */
export const ROOM_NETWORK_HEADER = "x-telemark-network";
/**
 * How many bytes of a room-making body are read: enough for a hill id and the JSON around it.
 * @internal Exported for tests; the API uses it in this module.
 */
export const MAX_ROOM_BODY_BYTES = 1024;

/** How many codes are drawn for a new room before giving up. */
const CODE_ATTEMPTS = 5;

export type RoomLimit = "make" | "join";

/** The object of one room as the API reaches it, in another object and therefore asynchronously. */
export interface RemoteRoom {
  /** Makes the room of this object's code; false when a room lives there already. */
  create: (hillId: string, nowMs: number) => Promise<boolean>;
  fetch: (request: Request) => Promise<Response>;
}

/** The one allowance object as the API reaches it: whether the rows were granted. */
export interface RemoteAllowance {
  grant: (network: string, rows: number, nowMs: number) => Promise<boolean>;
}

export interface RoomsDeps {
  room: (code: string) => RemoteRoom;
  allowance: RemoteAllowance;
  nowMs: () => number;
  /** Draws an integer from 0 to below - 1, for the characters of a room code. */
  random: (below: number) => number;
  /** False when this network has made or joined too many rooms lately. */
  withinLimit: (limit: RoomLimit, network: string) => Promise<boolean>;
  /** Whether the server can compute jumps on this hill. */
  isHill: (hillId: string) => boolean;
}

function defaultHillId(): string {
  const hill = OWN_HILL_SPECS[0];
  if (hill === undefined) throw new Error("the game has no hill for a room");
  return hill.id;
}

async function drawRoom(deps: RoomsDeps, hillId: string, nowMs: number, attempt: number): Promise<Response> {
  const code = roomCode(deps.random);
  if (await deps.room(code).create(hillId, nowMs)) return answer({ code });
  if (attempt >= CODE_ATTEMPTS) return refusal("failed");
  return drawRoom(deps, hillId, nowMs, attempt + 1);
}

async function hillOf(request: Request, deps: RoomsDeps): Promise<{ hillId: string } | { refusal: Response }> {
  const read = await boundedText(request, MAX_ROOM_BODY_BYTES);
  if (!read.ok) return { refusal: refusal(read.error) };
  if (read.text.trim() === "") return { hillId: defaultHillId() };
  let body: unknown;
  try {
    body = JSON.parse(read.text) as unknown;
  } catch {
    return { refusal: refusal("badRequest") };
  }
  const hillId = field(body, "hillId");
  if (typeof hillId !== "string") return { refusal: refusal("badRequest") };
  return deps.isHill(hillId) ? { hillId } : { refusal: refusal("badHill") };
}

/** Takes the rows a new room needs before a code is drawn; a refusal or failure is the answer itself. */
async function takeForRoom(deps: RoomsDeps, network: string, nowMs: number): Promise<Response | null> {
  try {
    return (await deps.allowance.grant(network, ROOM.MAKE_ROOM_ROWS, nowMs)) ? null : refusal("dayFull");
  } catch {
    return refusal("failed");
  }
}

async function makeRoom(request: Request, deps: RoomsDeps): Promise<Response> {
  const address = request.headers.get("CF-Connecting-IP") ?? "";
  if (!(await deps.withinLimit("make", networkOf(address)))) return refusal("tooMany");
  if ((await playerOf(request)) === null) return refusal("noKey");
  const hill = await hillOf(request, deps);
  if ("refusal" in hill) return hill.refusal;
  const nowMs = deps.nowMs();
  const refused = await takeForRoom(deps, allowanceNetworkOf(address), nowMs);
  if (refused !== null) return refused;
  return drawRoom(deps, hill.hillId, nowMs, 1);
}

function requestCode(pathname: string): string | null {
  if (!pathname.startsWith(`${ROOMS_API_PATH}/`)) return null;
  const raw = pathname.slice(ROOMS_API_PATH.length + 1);
  if (raw === "" || raw.includes("/")) return null;
  try {
    return readRoomCode(decodeURIComponent(raw));
  } catch {
    return null;
  }
}

/** The origin a page has for a request's URL, also when the host gives the WebSocket scheme. */
function requestOrigin(url: URL): string {
  if (url.protocol === "ws:") return `http://${url.host}`;
  if (url.protocol === "wss:") return `https://${url.host}`;
  return url.origin;
}

async function joinRoom(request: Request, code: string, deps: RoomsDeps): Promise<Response> {
  if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return refusal("badRequest");
  }
  const origin = request.headers.get("Origin");
  if (origin === null || origin !== requestOrigin(new URL(request.url))) return refusal("badRequest");
  const address = request.headers.get("CF-Connecting-IP") ?? "";
  if (!(await deps.withinLimit("join", networkOf(address)))) return refusal("tooMany");
  // The room takes the rows and answers the refusals; the network replaces any header a client sent itself.
  const headers = new Headers(request.headers);
  headers.set(ROOM_NETWORK_HEADER, allowanceNetworkOf(address));
  return deps.room(code).fetch(new Request(request, { headers }));
}

/** Answers a request for rooms; null when the address is not one of them. */
export async function answerRooms(request: Request, deps: RoomsDeps): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (pathname === ROOMS_API_PATH) {
    return request.method === "POST" ? makeRoom(request, deps) : refusal("notFound");
  }
  if (!pathname.startsWith(`${ROOMS_API_PATH}/`)) return null;
  const code = requestCode(pathname);
  if (code === null) return refusal("notFound");
  return joinRoom(request, code, deps);
}
