import { challengeHill } from "../challenge/jump-check";
import { field } from "../game/field";
import { OWN_HILL_SPECS } from "../hills/own-hills";
import { roomCode, readRoomCode } from "../multiplayer/room-rules";
import { answer, hashPlayerKey, networkOf, playerOf, refusal } from "./http";

const ROOMS_API_PATH = "/api/rooms";

/** How many codes are drawn for a new room before giving up. */
const CODE_ATTEMPTS = 5;

export type RoomLimit = "make" | "join";

/** The object of one room as the API reaches it, in another object and therefore asynchronously. */
export interface RemoteRoom {
  /** Makes the room of this object's code; false when a room lives there already. */
  create: (hillId: string, nowMs: number) => Promise<boolean>;
  fetch: (request: Request) => Promise<Response>;
}

export interface RoomsDeps {
  room: (code: string) => RemoteRoom;
  nowMs: () => number;
  /** Draws an integer from 0 to below - 1, for the characters of a room code. */
  random: (below: number) => number;
  /** False when this network has made or joined too many rooms lately. */
  withinLimit: (limit: RoomLimit, network: string) => Promise<boolean>;
  /** Whether the server can compute jumps on this hill. */
  isHill?: (hillId: string) => boolean;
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
  const text = await request.text();
  if (text.trim() === "") return { hillId: defaultHillId() };
  let body: unknown;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    return { refusal: refusal("badRequest") };
  }
  const hillId = field(body, "hillId");
  if (typeof hillId !== "string") return { refusal: refusal("badRequest") };
  const known = deps.isHill ?? ((id: string) => challengeHill(id) !== null);
  return known(hillId) ? { hillId } : { refusal: refusal("badHill") };
}

async function makeRoom(request: Request, deps: RoomsDeps): Promise<Response> {
  const network = networkOf(request.headers.get("CF-Connecting-IP") ?? "");
  if (!(await deps.withinLimit("make", network))) return refusal("tooMany");
  if ((await playerOf(request)) === null) return refusal("noKey");
  const hill = await hillOf(request, deps);
  if ("refusal" in hill) return hill.refusal;
  return drawRoom(deps, hill.hillId, deps.nowMs(), 1);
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
  const network = networkOf(request.headers.get("CF-Connecting-IP") ?? "");
  if (!(await deps.withinLimit("join", network))) return refusal("tooMany");
  // The object refuses a code that names no living room by reading, without writing anything. Only the hash of the
  // network is passed along, for the row budget of that network.
  const forwarded = new Request(request, {
    headers: new Headers([...request.headers, ["x-telemark-network", await hashPlayerKey(network)]]),
  });
  return deps.room(code).fetch(forwarded);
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
