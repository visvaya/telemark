import { describe, expect, it } from "vitest";

import { field } from "../game/field";
import { OWN_HILL_SPECS } from "../hills/own-hills";
import { ROOM } from "../multiplayer/room-rules";
import { MAX_ROOM_BODY_BYTES } from "./room-api";
import { memoryRooms } from "./test-support/memory-rooms";

const START_MS = 1_000_000;
const KEY = "A".repeat(43);
const OTHER_KEY = "B".repeat(43);
const ORIGIN = "https://game.example";
const UPGRADE = {
  method: "GET",
  headers: { Upgrade: "websocket", Origin: ORIGIN },
};

/** Draws the characters of five candidate codes: the given ones, then the last again. */
function draws(...codes: string[]): (below: number) => number {
  const padded = Array.from(
    { length: Math.max(5, codes.length) },
    (_, i) => codes[Math.min(i, codes.length - 1)] ?? "ACDEFG",
  );
  const indices = padded.flatMap((code) => Array.from(code, (ch) => ROOM.CODE_ALPHABET.indexOf(ch)));
  let at = 0;
  return (below) => {
    const index = indices[at];
    at += 1;
    if (index === undefined || index < 0 || index >= below) throw new Error("the test drew too many characters");
    return index;
  };
}

const post = (api: ReturnType<typeof memoryRooms>, headers: Record<string, string> = {}, body?: unknown) =>
  api.send("/api/rooms", {
    method: "POST",
    headers: { ...headers, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });

const make = async (api: ReturnType<typeof memoryRooms>, body?: unknown, key = KEY) => {
  const made = await post(api, { Authorization: `Bearer ${key}` }, body);
  if (made.status !== 200) throw new Error(`making a room gave ${made.status}`);
  const code = field(made.body, "code");
  const id = field(made.body, "id");
  if (typeof code !== "string" || typeof id !== "string") throw new TypeError("no room code or id");
  return { code, id };
};

describe("making and joining rooms", () => {
  it("makes a hidden room by default and answers its code and random id", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    const made = await api.send("/api/rooms", { method: "POST", headers: { Authorization: `Bearer ${KEY}` } });
    expect(made.status).toBe(200);
    expect(made.body).toMatchObject({ code: "ACDEFG", id: "00000000000000000000000000000001" });
    expect(api.created).toEqual([
      {
        roomId: "00000000000000000000000000000001",
        code: "ACDEFG",
        hillId: OWN_HILL_SPECS[0]?.id,
        access: "hidden",
        name: null,
        places: ROOM.DEFAULT_PLACES,
        computerLevel: null,
        nowMs: START_MS,
      },
    ]);
    expect(api.grants).toEqual([{ network: "", rows: ROOM.MAKE_ROOM_ROWS, nowMs: START_MS }]);
  });

  it("takes hill, access, name, places and computer jumpers from the request, refusing a bad one before any grant", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    const made = await post(
      api,
      { Authorization: `Bearer ${KEY}` },
      {
        hillId: "own-16",
        access: "open",
        name: "Friends",
        places: 12,
        computerLevel: 0,
      },
    );
    expect(made.status).toBe(200);
    expect(api.created[0]).toMatchObject({
      hillId: "own-16",
      access: "open",
      name: "Friends",
      places: 12,
      computerLevel: 0,
    });

    const cases: [unknown, string][] = [
      [{ hillId: "x".repeat(64) }, "badHill"],
      [{ access: "public" }, "badRequest"],
      [{ access: 4 }, "badRequest"],
      [{ name: "kurwa" }, "badName"],
      [{ name: 7 }, "badName"],
      [{ places: 17 }, "badRequest"],
      [{ places: 1 }, "badRequest"],
      [{ places: 0 }, "badRequest"],
      [{ places: 1.5 }, "badRequest"],
      [{ computerLevel: 6 }, "badRequest"],
      [{ computerLevel: -1 }, "badRequest"],
      [{ computerLevel: "2" }, "badRequest"],
      [{ computerLevel: false }, "badRequest"],
      ["not JSON", "badRequest"],
    ];
    const answers = await Promise.all(
      cases.map(async ([body, error]) => {
        const fresh = memoryRooms(START_MS);
        const refused = await post(fresh, { Authorization: `Bearer ${KEY}` }, body);
        return { body, error, refused, fresh };
      }),
    );
    for (const { body, error, refused, fresh } of answers) {
      if (field(refused.body, "error") !== error) {
        throw new Error(`body ${JSON.stringify(body)} gave ${JSON.stringify(refused.body)}`);
      }
      expect(fresh.grants).toEqual([]);
      expect(fresh.created).toEqual([]);
    }
  });

  it("takes the fewest places a room may have, two", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    const made = await post(api, { Authorization: `Bearer ${KEY}` }, { places: 2 });
    expect(made.status).toBe(200);
    expect(api.created[0]?.places).toBe(2);
  });

  it("treats an empty room name as none", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    const made = await post(api, { Authorization: `Bearer ${KEY}` }, { name: "   " });
    expect(made.status).toBe(200);
    expect(api.created).toHaveLength(1);
    expect(api.created[0]?.name).toBeNull();
  });

  it("answers with security headers that forbid caching", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    const { headers } = await post(api, { Authorization: `Bearer ${KEY}` });
    expect(headers.get("Cache-Control")).toBe("no-store");
    expect(headers.get("Content-Security-Policy")).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(headers.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
    expect(headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it.each([
    ["no key", {}],
    ["a short key", { Authorization: `Bearer ${"A".repeat(42)}` }],
    ["a key with another character", { Authorization: `Bearer ${"A".repeat(42)}!` }],
  ])("refuses to make a room with %s", async (_what, headers) => {
    const api = memoryRooms(START_MS);
    expect(await post(api, headers)).toMatchObject({ status: 401, body: { error: "noKey" } });
    expect(api.asked).toEqual([]);
    expect(api.created).toEqual([]);
  });

  it("draws again when the code is taken, at most five times", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG", "GHJKMN");
    await make(api);
    api.state.random = draws("ACDEFG", "GHJKMN");
    const second = await make(api, undefined, OTHER_KEY);
    expect(second.code).toBe("GHJKMN");
    expect(second.id).toBe("00000000000000000000000000000002");
  });

  it("gives up after five codes all taken as failed and creates nothing", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = () => 0;
    await make(api);
    const before = api.created.length;
    const refused = await post(api, { Authorization: `Bearer ${OTHER_KEY}` });
    expect(refused).toMatchObject({ status: 500, body: { error: "failed" } });
    expect(api.created).toHaveLength(before);
  });

  it("limits making rooms on its own, before asking any room", async () => {
    const api = memoryRooms(START_MS);
    api.state.refused.add("make");
    expect(await post(api, { Authorization: `Bearer ${KEY}` })).toMatchObject({
      status: 429,
      body: { error: "tooMany" },
    });
    expect(api.asked).toEqual([]);
  });

  it("sends a WebSocket upgrade of a living room to its object, the code read as typed", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    await make(api);
    const joined = await api.send("/api/rooms/ac-de-fg", UPGRADE);
    expect(joined).toMatchObject({ status: 200, body: { code: "ACDEFG" } });
    expect(api.seenNetworks).toEqual([""]);
  });

  it("refuses a code that names no living room, writing nothing", async () => {
    const api = memoryRooms(START_MS);
    const joined = await api.send("/api/rooms/YYYYYY", UPGRADE);
    expect(joined).toMatchObject({ status: 404, body: { error: "notFound" } });
    expect(api.created).toEqual([]);
  });

  it.each([
    ["an unknown pattern", "ACD0FG"],
    ["a code too short", "ACDEF"],
    ["a code too long", "ACDEFGH"],
    ["an id too short", "0".repeat(31)],
  ])("refuses %s as no room", async (_what, code) => {
    const api = memoryRooms(START_MS);
    expect(await api.send(`/api/rooms/${code}`, UPGRADE)).toMatchObject({ status: 404, body: { error: "notFound" } });
    expect(api.asked).toEqual([]);
    expect(api.limited).toEqual([]);
  });

  it("refuses an upgrade from another site or with no Origin at all", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    await make(api);
    const origins = [undefined, "https://evil.example", "http://game.example", "https://game.example.evil"];
    const answers = await Promise.all(
      origins.map((Origin) => {
        const headers: Record<string, string> = { Upgrade: "websocket" };
        if (Origin !== undefined) headers["Origin"] = Origin;
        return api.send("/api/rooms/ACDEFG", { method: "GET", headers });
      }),
    );
    for (const answer of answers) expect(answer).toMatchObject({ status: 400, body: { error: "badRequest" } });
    expect(api.asked).toEqual(["00000000000000000000000000000001"]);
    expect(api.limited).toEqual(["make "]);
  });

  it.each([
    ["no Upgrade header", { method: "GET", headers: { Origin: ORIGIN } }],
    ["another Upgrade header", { method: "GET", headers: { Origin: ORIGIN, Upgrade: "h2c" } }],
    ["another method", { method: "POST", headers: { Origin: ORIGIN, Upgrade: "websocket" } }],
  ])("refuses %s as no upgrade", async (_what, init) => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    await make(api);
    expect(await api.send("/api/rooms/ACDEFG", init)).toMatchObject({ status: 400, body: { error: "badRequest" } });
    expect(api.limited).toEqual(["make "]);
  });

  it("limits joining on its own, before asking any room", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    await make(api);
    api.state.refused.add("join");
    expect(await api.send("/api/rooms/ACDEFG", UPGRADE)).toMatchObject({ status: 429, body: { error: "tooMany" } });
    api.state.refused.delete("join");
    expect((await api.send("/api/rooms/ACDEFG", UPGRADE)).status).toBe(200);
  });

  it("counts rooms, joins and requests for the list by network, an IPv6 home under its /64", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    await post(api, { Authorization: `Bearer ${KEY}`, "CF-Connecting-IP": "2001:db8::6" });
    await api.send("/api/rooms/ACDEFG", {
      method: "GET",
      headers: { Upgrade: "websocket", Origin: ORIGIN, "CF-Connecting-IP": "2001:db8::6" },
    });
    await api.send("/api/rooms", { headers: { "CF-Connecting-IP": "2001:db8::6" } });
    expect(api.limited).toEqual(["make 2001:db8:0:0", "join 2001:db8:0:0", "list 2001:db8:0:0"]);
    api.state.refused.add("list");
    expect(await api.send("/api/rooms")).toMatchObject({ status: 429, body: { error: "tooMany" } });
  });

  it("leaves other addresses to the rest of the site", async () => {
    const api = memoryRooms(START_MS);
    expect(await api.send("/api/roomsx")).toMatchObject({ status: 0 });
    expect(await api.send("/api/challenge/today")).toMatchObject({ status: 0 });
  });

  it("passes the real network to the room, never a header the client sent", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    await make(api);
    const answer = await api.send("/api/rooms/ACDEFG", {
      method: "GET",
      headers: {
        Upgrade: "websocket",
        Origin: ORIGIN,
        "CF-Connecting-IP": "203.0.113.7",
        "x-telemark-network": "198.51.100.99",
      },
    });
    expect(answer).toMatchObject({ status: 200 });
    expect(api.seenNetworks).toEqual(["203.0.113.7"]);
    expect(api.grants).toEqual([{ network: "", rows: ROOM.MAKE_ROOM_ROWS, nowMs: START_MS }]);
  });

  it("answers dayFull or failed when the allowance refuses or fails, before drawing a code", async () => {
    const full = memoryRooms(START_MS);
    full.state.allowance = false;
    expect(await post(full, { Authorization: `Bearer ${KEY}` })).toMatchObject({
      status: 503,
      body: { error: "dayFull" },
    });
    expect(full.asked).toEqual([]);
    expect(full.created).toEqual([]);
    expect(full.grants).toEqual([{ network: "", rows: ROOM.MAKE_ROOM_ROWS, nowMs: START_MS }]);

    const broken = memoryRooms(START_MS);
    broken.state.allowance = "throws";
    expect(await post(broken, { Authorization: `Bearer ${KEY}` })).toMatchObject({
      status: 500,
      body: { error: "failed" },
    });
    expect(broken.asked).toEqual([]);
    expect(broken.created).toEqual([]);
    expect(broken.grants).toHaveLength(1);
  });

  it("serves the list on GET /api/rooms and not on a POST to a room", async () => {
    const api = memoryRooms(START_MS);
    expect(await api.send("/api/rooms")).toMatchObject({ status: 200, body: { rooms: [] } });
    expect(await api.send("/api/rooms/", UPGRADE)).toMatchObject({ status: 404 });
    expect(await api.send("/api/rooms/ACDEFG/x", UPGRADE)).toMatchObject({ status: 404 });
    expect(await api.send("/api/rooms/ACDEFG", { method: "POST", headers: { Origin: ORIGIN } })).toMatchObject({
      status: 400,
    });
  });

  it("refuses a room-making body over about 1 kB, also when it arrives in pieces without a length", async () => {
    const big = JSON.stringify({ hillId: "x".repeat(MAX_ROOM_BODY_BYTES) });
    const api = memoryRooms(START_MS);
    expect(await post(api, { Authorization: `Bearer ${KEY}` }, big)).toMatchObject({
      status: 413,
      body: { error: "tooLarge" },
    });
    expect(api.grants).toEqual([]);
    expect(api.asked).toEqual([]);

    const encoder = new TextEncoder();
    let sent = 0;
    const pieces = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent >= big.length) {
          controller.close();
          return;
        }
        const piece = big.slice(sent, sent + 100);
        sent += 100;
        controller.enqueue(encoder.encode(piece));
      },
    });
    const streamed = memoryRooms(START_MS);
    const answer = await streamed.send("/api/rooms", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: pieces,
      duplex: "half",
    } as RequestInit & { duplex: "half" });
    expect(answer).toMatchObject({ status: 413, body: { error: "tooLarge" } });
    expect(streamed.grants).toEqual([]);
    expect(streamed.asked).toEqual([]);
  });
});
