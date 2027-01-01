import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { challengeHill } from "../challenge/jump-check";
import { pilotJump } from "../challenge/test-support/pilot-jump";
import { cpuCompetitionJump } from "../game/competition-jump";
import { DEFAULT_COMPETITION_SETTINGS } from "../game/competition";
import { parseServerMessage } from "../multiplayer/room-protocol";
import { ROOM } from "../multiplayer/room-rules";
import { isRoomStateShape } from "../multiplayer/room-shape";
import type { RoomState } from "../multiplayer/room";
import { encodeInputs } from "../storage/input-codec";
import { installCloudflareGlobals, type FakeWebSocket } from "./test-support/cloudflare-workers";
import { KEY1, KEY2, T0, connect, hello, makeRoomByApi, storedRecord, testAllowance } from "./test-support/room-world";

const PING_MS = 10_000;
const LEVEL = 2;

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A room with two people, computer jumpers in every other place, and its first round just started. */
async function startedRoom(places = 4) {
  const made = await makeRoomByApi(testAllowance(), T0, { places });
  const sockets: readonly [FakeWebSocket, FakeWebSocket] = [
    await connect(made.ctx, made.room, T0 + 1),
    await connect(made.ctx, made.room, T0 + 2),
  ];
  await hello(made.room, sockets[0], KEY1, "Ala", T0 + 1);
  await hello(made.room, sockets[1], KEY2, "Bo", T0 + 2);
  const send = async (who: 0 | 1, message: Record<string, unknown>, atMs: number) => {
    vi.setSystemTime(atMs);
    await made.room.webSocketMessage(sockets[who], JSON.stringify(message));
  };
  await send(0, { type: "computers", level: LEVEL }, T0 + 500);
  await send(0, { type: "start" }, T0 + 1_000);

  const state = (): RoomState => {
    const stored = storedRecord(made.ctx);
    if (!isRoomStateShape(stored)) throw new Error("the room is gone");
    return stored;
  };
  const computers = () => state().computers;
  /** The first-round jumps the computer jumpers have made. */
  const jumped = () =>
    computers()
      .map((one) => one.jumps[0])
      .filter((jump) => jump !== null);
  const startsAtMs = Number(state().roundStartedAtMs);
  const hillId = String(state().hillIds[0]);

  let now = startsAtMs;
  let pingedAt = startsAtMs;
  /** Moves the time on, ringing the room's alarms and pinging both players as their games do. */
  const advance = async (toMs: number): Promise<void> => {
    const alarmAt = made.ctx.alarmMs ?? Number.POSITIVE_INFINITY;
    now = Math.max(now, Math.min(toMs, pingedAt + PING_MS, alarmAt));
    vi.setSystemTime(now);
    if (now >= pingedAt + PING_MS) {
      pingedAt = now;
      for (const ws of sockets) made.ctx.ping(ws, now);
    }
    if (alarmAt <= now) await made.room.alarm();
    if (now < toMs) await advance(toMs);
  };

  /** Both people jump, each after the time the flight takes. */
  const peopleJump = async (): Promise<number> => {
    const seed = Number(state().roundSeed);
    const jumps = [1, 2].map((tries) => pilotJump(hillId, seed, tries));
    const frames = Math.max(...jumps.map((one) => one.logic.frame));
    const atMs = startsAtMs + Math.ceil((frames / ROOM.FRAMES_PER_SECOND) * 1000) + 1;
    await advance(atMs);
    await send(0, { type: "jump", round: 1, inputs: encodeInputs(jumps[0]?.inputs ?? []) }, atMs);
    await send(1, { type: "jump", round: 1, inputs: encodeInputs(jumps[1]?.inputs ?? []) }, atMs);
    return atMs;
  };

  return { ...made, sockets, state, computers, jumped, startsAtMs, hillId, advance, peopleJump };
}

describe("the computer jumps of a room", () => {
  it("come one after another on the alarm while people are still to jump", async () => {
    const played = await startedRoom();
    const first = played.startsAtMs + ROOM.COMPUTER_FIRST_MS;
    expect(played.computers()).toHaveLength(2);

    await played.advance(first - 1);
    expect(played.jumped()).toHaveLength(0);
    await played.advance(first);
    expect(played.jumped()).toHaveLength(1);
    await played.advance(first + ROOM.COMPUTER_GAP_MS - 1);
    expect(played.jumped()).toHaveLength(1);
    await played.advance(first + ROOM.COMPUTER_GAP_MS);
    expect(played.jumped()).toHaveLength(2);
    expect(played.state().phase).toBe("round");
  });

  it("follow at once, one a call, when the people are done, and then the round ends", async () => {
    const played = await startedRoom(ROOM.MAX_PLAYERS);
    const doneAtMs = await played.peopleJump();
    const before = played.jumped().length;
    const computers = played.computers().length;
    expect(computers - before).toBeGreaterThan(1);

    const ring = async (call: number): Promise<void> => {
      if (before + call > computers) return;
      expect(played.ctx.alarmMs).toBeLessThanOrEqual(doneAtMs + call);
      vi.setSystemTime(doneAtMs + call);
      await played.room.alarm();
      expect(played.jumped()).toHaveLength(before + call);
      expect(played.state().phase).toBe(before + call === computers ? "between" : "round");
      await ring(call + 1);
    };
    await ring(1);

    const view = parseServerMessage(played.sockets[1].lastMessage());
    expect(view).toMatchObject({ type: "room", view: { phase: "between", computerLevel: LEVEL } });
    expect(view?.type === "room" ? view.view.computers.map((one) => one.scores[0]) : []).toEqual(played.jumped());
  });

  it("are the individual competition's jumps, from a seed that is never stored or sent", async () => {
    const played = await startedRoom();
    await played.advance(played.startsAtMs + ROOM.COMPUTER_FIRST_MS - 1);
    const drawn: number[] = [];
    const real = crypto.getRandomValues.bind(crypto);
    vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
      const filled = real(array);
      if (filled instanceof Uint32Array) drawn.push(filled[0] ?? 0);
      return filled;
    });
    await played.advance(played.startsAtMs + ROOM.COMPUTER_FIRST_MS);

    const hill = challengeHill(played.hillId);
    if (hill === null) throw new Error("no hill");
    const record = played.computers()[0]?.record;
    if (record === undefined) throw new Error("no computer jumper");
    const landing = DEFAULT_COMPETITION_SETTINGS.rivalLanding;
    const possible = drawn.map((seed) => cpuCompetitionJump(hill, record, seed, landing, "centimetre").score);
    expect(possible).toContainEqual(played.jumped()[0]);
    const seen = [JSON.stringify(played.state()), ...played.sockets.flatMap((ws) => ws.sent)].join("\n");
    for (const seed of drawn) expect(seen).not.toContain(String(seed));
  });

  it("go on at the next alarm when the call computing one dies", async () => {
    const played = await startedRoom();
    const first = played.startsAtMs + ROOM.COMPUTER_FIRST_MS;
    await played.advance(first - 1);
    const before = JSON.stringify(played.state());
    const real = crypto.getRandomValues.bind(crypto);
    let draws = 0;
    // The first draw of a turn is the one every turn makes; the second is the jump's own.
    const spy = vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
      draws += 1;
      if (draws === 2) throw new Error("the call died");
      return real(array);
    });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.setSystemTime(first);
    await expect(played.room.alarm()).rejects.toThrow("the call died");
    expect(JSON.stringify(played.state())).toBe(before);
    expect(logged).toHaveBeenCalledOnce();

    spy.mockRestore();
    await played.room.alarm();
    expect(played.jumped()).toHaveLength(1);
  });
});
