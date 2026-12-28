import { describe, expect, it } from "vitest";

import { OWN_HILL_SPECS } from "../hills/own-hills";
import { ROOM } from "../multiplayer/room-rules";
import { MAX_ROOM_BODY_BYTES } from "./room-api";
import { memoryRooms } from "./test-support/memory-rooms";

const START_MS = 1_000_000;
const KEY = "A".repeat(43);
const ORIGIN = "https://game.example";
const UPGRADE = {
  method: "GET",
  headers: { Upgrade: "websocket", Origin: ORIGIN },
};

/** Draws the characters of the given codes in order, then fails if asked for more. */
function draws(...codes: string[]): (below: number) => number {
  const indices = codes.flatMap((code) => Array.from(code, (ch) => ROOM.CODE_ALPHABET.indexOf(ch)));
  let at = 0;
  return (below) => {
    const index = indices[at];
    at += 1;
    if (index === undefined || index < 0 || index >= below) throw new Error("the test drew too many characters");
    return index;
  };
}

describe("making and joining rooms", () => {
  it("makes a room and answers its code", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    const made = await api.send("/api/rooms", { method: "POST", headers: { Authorization: `Bearer ${KEY}` } });
    expect(made).toMatchObject({ status: 200, body: { code: "ACDEFG" } });
    expect(api.created).toEqual([{ code: "ACDEFG", hillId: OWN_HILL_SPECS[0]?.id, nowMs: START_MS }]);
    expect(api.living).toEqual(new Set(["ACDEFG"]));
    expect(api.grants).toEqual([{ network: "", rows: ROOM.MAKE_ROOM_ROWS, nowMs: START_MS }]);
  });

  it("takes the hill of the new room from the request and checks it", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    const made = await api.send("/api/rooms", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ hillId: "own-16" }),
    });
    expect(made).toMatchObject({ status: 200, body: { code: "ACDEFG" } });
    expect(api.created).toEqual([{ code: "ACDEFG", hillId: "own-16", nowMs: START_MS }]);

    const unknown = memoryRooms(START_MS);
    const refused = await unknown.send("/api/rooms", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ hillId: "x".repeat(64) }),
    });
    expect(refused).toMatchObject({ status: 422, body: { error: "badHill" } });
    expect(unknown.asked).toEqual([]);
    expect(unknown.created).toEqual([]);

    const malformed = await unknown.send("/api/rooms", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: "not JSON",
    });
    expect(malformed).toMatchObject({ status: 400, body: { error: "badRequest" } });
  });

  it("answers with security headers that forbid caching", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = draws("ACDEFG");
    const { headers } = await api.send("/api/rooms", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}` },
    });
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
    expect(await api.send("/api/rooms", { method: "POST", headers })).toMatchObject({
      status: 401,
      body: { error: "noKey" },
    });
    expect(api.asked).toEqual([]);
    expect(api.created).toEqual([]);
  });

  it("draws again when the code is taken, at most five times", async () => {
    const api = memoryRooms(START_MS);
    api.living.add("ACDEFG");
    api.state.random = draws("ACDEFG", "GHJKMN");
    const made = await api.send("/api/rooms", { method: "POST", headers: { Authorization: `Bearer ${KEY}` } });
    expect(made).toMatchObject({ status: 200, body: { code: "GHJKMN" } });
    expect(api.asked).toEqual(["ACDEFG", "GHJKMN"]);
    expect(api.created.map(({ code }) => code)).toEqual(["GHJKMN"]);
    expect(api.living.has("ACDEFG")).toBe(true);
  });

  it("gives up after five codes all lived in", async () => {
    const api = memoryRooms(START_MS);
    api.state.random = () => 0;
    api.living.add("333333");
    const made = await api.send("/api/rooms", { method: "POST", headers: { Authorization: `Bearer ${KEY}` } });
    expect(made).toMatchObject({ status: 500, body: { error: "failed" } });
    expect(api.asked).toHaveLength(5);
    expect(api.created).toEqual([]);
    expect(api.living).toEqual(new Set(["333333"]));
  });

  it("limits making rooms on its own, before asking any room", async () => {
    const api = memoryRooms(START_MS);
    api.state.refused.add("make");
    expect(await api.send("/api/rooms", { method: "POST", headers: { Authorization: `Bearer ${KEY}` } })).toMatchObject(
      {
        status: 429,
        body: { error: "tooMany" },
      },
    );
    expect(api.asked).toEqual([]);
    api.state.refused.delete("make");
    api.state.refused.add("join");
    api.state.random = draws("ACDEFG");
    expect((await api.send("/api/rooms", { method: "POST", headers: { Authorization: `Bearer ${KEY}` } })).status).toBe(
      200,
    );
  });

  it("sends a WebSocket upgrade of a living room to its object, the code read as typed", async () => {
    const api = memoryRooms(START_MS);
    api.living.add("ACDEFG");
    const joined = await api.send("/api/rooms/ac-de-fg", UPGRADE);
    expect(joined).toMatchObject({ status: 200, body: { code: "ACDEFG" } });
    expect(api.asked).toEqual(["ACDEFG"]);
    expect(api.created).toEqual([]);
  });

  it("refuses a code that names no living room, writing nothing", async () => {
    const api = memoryRooms(START_MS);
    const joined = await api.send("/api/rooms/YYYYYY", UPGRADE);
    expect(joined).toMatchObject({ status: 404, body: { error: "notFound" } });
    expect(api.living).toEqual(new Set());
    expect(api.created).toEqual([]);
  });

  it.each([
    ["an unknown pattern", "ACD0FG"],
    ["a code too short", "ACDEF"],
    ["a code too long", "ACDEFGH"],
  ])("refuses %s as no room", async (_what, code) => {
    const api = memoryRooms(START_MS);
    expect(await api.send(`/api/rooms/${code}`, UPGRADE)).toMatchObject({ status: 404, body: { error: "notFound" } });
    expect(api.asked).toEqual([]);
    expect(api.limited).toEqual([]);
  });

  it("refuses an upgrade from another site or with no Origin at all", async () => {
    const api = memoryRooms(START_MS);
    api.living.add("ACDEFG");
    const origins = [undefined, "https://evil.example", "http://game.example", "https://game.example.evil"];
    const answers = await Promise.all(
      origins.map((Origin) => {
        const headers: Record<string, string> = { Upgrade: "websocket" };
        if (Origin !== undefined) headers["Origin"] = Origin;
        return api.send("/api/rooms/ACDEFG", { method: "GET", headers });
      }),
    );
    expect(answers).toHaveLength(origins.length);
    for (const answer of answers) {
      expect(answer).toMatchObject({ status: 400, body: { error: "badRequest" } });
    }
    expect(api.asked).toEqual([]);
    expect(api.limited).toEqual([]);
  });

  it.each([
    ["no Upgrade header", { method: "GET", headers: { Origin: ORIGIN } }],
    ["another Upgrade header", { method: "GET", headers: { Origin: ORIGIN, Upgrade: "h2c" } }],
    ["another method", { method: "POST", headers: { Origin: ORIGIN, Upgrade: "websocket" } }],
  ])("refuses %s as no upgrade", async (_what, init) => {
    const api = memoryRooms(START_MS);
    api.living.add("ACDEFG");
    expect(await api.send("/api/rooms/ACDEFG", init)).toMatchObject({
      status: 400,
      body: { error: "badRequest" },
    });
    expect(api.asked).toEqual([]);
  });

  it("limits joining on its own, before asking any room", async () => {
    const api = memoryRooms(START_MS);
    api.living.add("ACDEFG");
    api.state.refused.add("join");
    expect(await api.send("/api/rooms/ACDEFG", UPGRADE)).toMatchObject({ status: 429, body: { error: "tooMany" } });
    expect(api.asked).toEqual([]);
    api.state.refused.delete("join");
    api.state.refused.add("make");
    expect((await api.send("/api/rooms/ACDEFG", UPGRADE)).status).toBe(200);
  });

  it("counts rooms and joins by network, an IPv6 home under its /64", async () => {
    const api = memoryRooms(START_MS);
    api.living.add("ACDEFG");
    api.state.random = draws("GHJKMN");
    await api.send("/api/rooms", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "CF-Connecting-IP": "2001:db8::6" },
    });
    await api.send("/api/rooms/ACDEFG", {
      method: "GET",
      headers: { Upgrade: "websocket", Origin: ORIGIN, "CF-Connecting-IP": "2001:db8::6" },
    });
    expect(api.limited).toEqual(["make 2001:db8:0:0", "join 2001:db8:0:0"]);
  });

  it("leaves other addresses to the rest of the site", async () => {
    const api = memoryRooms(START_MS);
    expect(await api.send("/api/roomsx")).toMatchObject({ status: 0 });
    expect(await api.send("/api/challenge/today")).toMatchObject({ status: 0 });
  });

  it("passes the real network to the room, never a header the client sent", async () => {
    const api = memoryRooms(START_MS);
    api.living.add("ACDEFG");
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
    expect(api.grants).toEqual([]);

    const making = memoryRooms(START_MS);
    making.state.random = draws("ACDEFG");
    expect(
      await making.send("/api/rooms", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${KEY}`,
          "CF-Connecting-IP": "203.0.113.8",
          "x-telemark-network": "198.51.100.99",
        },
      }),
    ).toMatchObject({ status: 200 });
    expect(making.grants).toEqual([{ network: "203.0.113.8", rows: ROOM.MAKE_ROOM_ROWS, nowMs: START_MS }]);
  });

  it("answers dayFull or failed when the allowance refuses or fails, before drawing a code", async () => {
    const full = memoryRooms(START_MS);
    full.state.allowance = false;
    expect(
      await full.send("/api/rooms", { method: "POST", headers: { Authorization: `Bearer ${KEY}` } }),
    ).toMatchObject({ status: 503, body: { error: "dayFull" } });
    expect(full.asked).toEqual([]);
    expect(full.created).toEqual([]);
    expect(full.grants).toEqual([{ network: "", rows: ROOM.MAKE_ROOM_ROWS, nowMs: START_MS }]);

    const broken = memoryRooms(START_MS);
    broken.state.allowance = "throws";
    expect(
      await broken.send("/api/rooms", { method: "POST", headers: { Authorization: `Bearer ${KEY}` } }),
    ).toMatchObject({ status: 500, body: { error: "failed" } });
    expect(broken.asked).toEqual([]);
    expect(broken.created).toEqual([]);
    expect(broken.grants).toHaveLength(1);
  });

  it("takes no grant for a refused key, hill or body", async () => {
    const api = memoryRooms(START_MS);
    await api.send("/api/rooms", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    await api.send("/api/rooms", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ hillId: "x".repeat(64) }),
    });
    await api.send("/api/rooms", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
      body: "not JSON",
    });
    expect(api.grants).toEqual([]);
    expect(api.asked).toEqual([]);
  });

  it("refuses a room-making body over about 1 kB, also when it arrives in pieces without a length", async () => {
    const big = JSON.stringify({ hillId: "x".repeat(MAX_ROOM_BODY_BYTES) });
    const api = memoryRooms(START_MS);
    expect(
      await api.send("/api/rooms", {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
        body: big,
      }),
    ).toMatchObject({ status: 413, body: { error: "tooLarge" } });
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

  it("refuses a GET without a room code and a POST to a room", async () => {
    const api = memoryRooms(START_MS);
    expect(await api.send("/api/rooms")).toMatchObject({ status: 404 });
    expect(await api.send("/api/rooms/", UPGRADE)).toMatchObject({ status: 404 });
    expect(await api.send("/api/rooms/ACDEFG/x", UPGRADE)).toMatchObject({ status: 404 });
    expect(await api.send("/api/rooms/ACDEFG", { method: "POST", headers: { Origin: ORIGIN } })).toMatchObject({
      status: 400,
    });
  });
});
