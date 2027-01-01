import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { field } from "../game/field";
import { ROOM } from "../multiplayer/room-rules";
import { hashPlayerKey } from "./http";
import { ROOM_NETWORK_HEADER } from "./room-api";
import {
  installCloudflareGlobals,
  withUpgradeResponse,
  type FakeDurableObjectState,
  type FakeWebSocket,
} from "./test-support/cloudflare-workers";
import {
  KEY1,
  T0,
  connect,
  hello,
  makeRoomByApi,
  meterOf,
  storedRecord,
  testAllowance,
} from "./test-support/room-world";
import { MultiplayerRoom } from "./worker";

const DAY = 86_400_000;
const NETWORKS = ["198.51.100.1", "198.51.100.2", "203.0.113.7"];

const messagesOf = (value: unknown): unknown[] => {
  if (typeof value !== "object" || value === null || !("messages" in value)) return [];
  const messages = value.messages;
  return Array.isArray(messages) ? messages : [];
};
const ACCESS = ["hidden", "closed", "open"] as const;
const HILLS = ["own-15", "own-16", "not-a-hill"];

function generator(seed: number): (below: number) => number {
  let state = seed >>> 0;
  return (below: number): number => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
}

const keyOf = (i: number): string => `${"A".repeat(42)}${i}`;

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the meter of a room over random histories", () => {
  it("never lets a room write more rows than it was granted, at any step with any seed", async () => {
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    const seen = {
      join: 0,
      message: 0,
      ping: 0,
      loss: 0,
      midnight: 0,
      restart: 0,
      deleteFail: 0,
      deleted: 0,
      access: 0,
      newCode: 0,
      ban: 0,
      replace: 0,
    };
    const keys = Array.from({ length: 8 }, (_value, i) => keyOf(i));
    const playerByHash = new Map(await Promise.all(keys.map(async (key, i) => [await hashPlayerKey(key), i] as const)));
    try {
      const runSeed = async (seed: number): Promise<void> => {
        if (seed > 40) return;
        const rand = generator(seed);
        const midnight = (Math.floor(T0 / DAY) + 1) * DAY;
        const startAt = midnight - 120_000;
        let now = startAt;
        vi.setSystemTime(now);
        const allowance = testAllowance();
        const body = seed % 3 === 0 ? {} : { access: ACCESS[seed % 3] ?? "closed" };
        const made = await makeRoomByApi(allowance, startAt, body);
        let ctx: FakeDurableObjectState = made.ctx;
        let room = made.room;
        let sockets: FakeWebSocket[] = [];
        let lastGranted = meterOf(ctx).granted;
        let lastSpent = meterOf(ctx).spent;
        let deleteFails = false;
        /** Alarms set after a deletion failed in a room with no rows left to count them. */
        let uncounted = 0;

        const guardDelete = (): void => {
          const real = ctx.storage.deleteAll.bind(ctx.storage);
          vi.spyOn(ctx.storage, "deleteAll").mockImplementation(() =>
            deleteFails ? Promise.reject(new Error("delete failed")) : real(),
          );
        };
        guardDelete();

        const readRoom = (): Record<string, unknown> | null => {
          try {
            return storedRecord(ctx);
          } catch {
            return null;
          }
        };

        const listCtx = allowance.list.ctx;
        const checkList = (): void => {
          const total = listCtx.rowsWritten + allowance.ctx.rowsWritten + ctx.rowsWritten;
          if (total > ROOM.MAX_ROWS_PER_DAY) {
            throw new Error(`seed ${seed}: all objects wrote ${total} rows in a day`);
          }
        };

        const checkRowsPaid = (spent: number): void => {
          const written = listCtx.rowsWritten + ctx.rowsWritten;
          const allowed = spent + ROOM.DELETE_ROWS + uncounted;
          if (written > allowed) {
            throw new Error(
              `seed ${seed}: list and room wrote ${written} rows, the meter spent ${spent} with ${ROOM.DELETE_ROWS} reserved and ${uncounted} uncounted`,
            );
          }
        };

        const check = (): void => {
          checkList();
          const state = readRoom();
          if (state === null) {
            checkRowsPaid(lastSpent);
            if (ctx.rowsWritten > lastGranted + uncounted) {
              throw new Error(
                `seed ${seed}: the room wrote ${ctx.rowsWritten} of ${lastGranted} granted, ${uncounted} uncounted`,
              );
            }
            return;
          }
          const meter = meterOf(ctx);
          lastGranted = meter.granted;
          lastSpent = meter.spent;
          checkRowsPaid(meter.spent);
          if (ctx.rowsWritten > meter.spent + uncounted || meter.spent > meter.granted) {
            throw new Error(
              `seed ${seed}: the room wrote ${ctx.rowsWritten}, counted ${meter.spent}, was granted ${meter.granted}`,
            );
          }
        };

        const ringUntil = async (target: number): Promise<void> => {
          const step = async (): Promise<void> => {
            const alarmMs = ctx.alarmMs;
            if (alarmMs === null || alarmMs > target || readRoom() === null) {
              now = Math.max(now, target);
              vi.setSystemTime(now);
              return;
            }
            now = Math.max(now, alarmMs);
            vi.setSystemTime(now);
            try {
              await room.alarm();
            } catch (error) {
              if (!deleteFails) throw error;
            }
            check();
            if (ctx.alarmMs === null || ctx.alarmMs <= now) {
              now = Math.max(now, target);
              vi.setSystemTime(now);
              return;
            }
            return step();
          };
          await step();
        };

        const reconnect = async (player: number): Promise<FakeWebSocket | null> => {
          const network = NETWORKS[rand(NETWORKS.length)] ?? "203.0.113.7";
          const response = await withUpgradeResponse(() =>
            room.fetch(
              new Request(`https://game.example/api/rooms/${String(field(readRoom(), "code"))}`, {
                headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: network },
              }),
            ),
          );
          if (response.status !== 101) return null;
          seen.join += 1;
          check();
          const ws = ctx.lastSocket();
          sockets.push(ws);
          await hello(room, ws, keyOf(player), `P${player}`, now);
          return ws;
        };

        const sendMessage = async (present: FakeWebSocket[]): Promise<void> => {
          seen.message += 1;
          const ws = present[rand(Math.max(1, present.length))];
          if (ws !== undefined) {
            const messages = [
              { type: "ready", ready: rand(2) === 0 },
              { type: "settings", hillIds: [HILLS[rand(HILLS.length)] ?? "own-15"], doubleCup: false },
              { type: "start" },
              { type: "rematch" },
              { type: "leave" },
              { type: "phase", phase: "flying", round: 1 },
              { type: "jump", round: 1, inputs: "1:!" },
              { type: "access", access: ACCESS[rand(ACCESS.length)] ?? "hidden" },
              { type: "newCode" },
              { type: "ban", id: `p${1 + rand(6)}`, network: rand(2) === 0 },
              { type: "unban", id: `p${1 + rand(6)}` },
              { type: "remove", id: `p${1 + rand(6)}` },
            ];
            const chosen = messages[rand(messages.length)] ?? { type: "start" };
            if (chosen.type === "access") seen.access += 1;
            if (chosen.type === "newCode") seen.newCode += 1;
            if (chosen.type === "ban") seen.ban += 1;
            await room.webSocketMessage(ws, JSON.stringify(chosen));
          }
          now += rand(10_000);
          vi.setSystemTime(now);
          await ringUntil(now);
        };

        const ping = async (present: FakeWebSocket[]): Promise<void> => {
          seen.ping += 1;
          const ws = present[rand(Math.max(1, present.length))];
          if (ws !== undefined) ctx.ping(ws, now);
          now += rand(5_000);
          vi.setSystemTime(now);
          await ringUntil(now);
        };

        const loss = async (present: FakeWebSocket[]): Promise<void> => {
          seen.loss += 1;
          const state = readRoom();
          if (state?.["phase"] === "round") {
            now += 32_000;
            await ringUntil(now);
            return;
          }
          const ws = present[rand(Math.max(1, present.length))];
          if (ws === undefined) return;
          ws.answerClose();
          await room.webSocketClose(ws, 1000, "bye");
          check();
        };

        const jumpMidnight = async (): Promise<void> => {
          if (now >= midnight) {
            now += rand(4_000);
            vi.setSystemTime(now);
            await ringUntil(now);
            return;
          }
          seen.midnight += 1;
          const state = readRoom();
          const lastActivity = Number(state?.["lastActivityMs"] ?? now);
          const target = midnight + rand(60_000);
          if (target >= now && target < lastActivity + ROOM.IDLE_ROOM_MS - 1_000) await ringUntil(target);
        };

        const restart = (): void => {
          seen.restart += 1;
          const keep = rand(4) !== 0;
          ctx = ctx.restart(keep);
          room = new MultiplayerRoom(ctx, allowance.env);
          if (!keep) sockets = [];
          guardDelete();
          check();
        };

        const failDelete = async (): Promise<void> => {
          seen.deleteFail += 1;
          const state = readRoom();
          if (state === null) return;
          now = Math.max(now, Number(state["lastActivityMs"]) + ROOM.IDLE_ROOM_MS);
          vi.setSystemTime(now);
          deleteFails = true;
          const meter = meterOf(ctx);
          try {
            await room.alarm();
          } catch (error) {
            if (!(error instanceof Error) || error.message !== "delete failed") throw error;
            seen.deleted += 1;
            if (meter.spent + 2 + ROOM.DELETE_ROWS > meter.granted) uncounted += 1;
          } finally {
            deleteFails = false;
          }
          check();
        };

        const replaceLeaderWhileListHeld = async (): Promise<void> => {
          const state = readRoom();
          if (state === null) return;
          const leaderId = typeof state["hostId"] === "string" ? state["hostId"] : null;
          if (leaderId === null) return;
          const leaderPlayer = playerByHash.get(leaderId);
          if (leaderPlayer === undefined) return;
          const leader = sockets.find((ws) => {
            const session = ws.deserializeAttachment();
            return (
              typeof session === "object" &&
              session !== null &&
              (session as { player?: unknown }).player === leaderId &&
              ws.readyState === ws.OPEN
            );
          });
          if (leader === undefined) return;
          const meter = meterOf(ctx);
          const day = 86_400_000;
          const oldOutsideRound = meter.day < Math.floor(now / day) && state["phase"] !== "round";
          const low = meter.granted - meter.spent < 2 * ROOM.LIST_CODE_ROWS + 2 + ROOM.DELETE_ROWS;
          const recentChanges = Array.isArray(state["listChangesAtMs"])
            ? state["listChangesAtMs"].filter((at): at is number => typeof at === "number" && now - at < 600_000).length
            : 0;
          const recentMessages = messagesOf(leader.deserializeAttachment()).filter(
            (at): at is number => typeof at === "number" && now - at < 10_000,
          ).length;
          if (oldOutsideRound || low || recentChanges >= ROOM.LIST_CHANGE_LIMIT || recentMessages >= 18) return;
          seen.replace += 1;
          const original = allowance.list.remote.settle;
          const entered = Promise.withResolvers<void>();
          const gate = Promise.withResolvers<void>();
          allowance.list.remote.settle = async (want, nowMs) => {
            if (want.kind === "live" && want.codes.length > 1) {
              entered.resolve();
              await gate.promise;
            }
            return original(want, nowMs);
          };
          vi.setSystemTime(now);
          const changing = room.webSocketMessage(leader, JSON.stringify({ type: "newCode" }));
          await entered.promise;
          now += 500;
          vi.setSystemTime(now);
          await reconnect(leaderPlayer);
          gate.resolve();
          await changing;
          allowance.list.remote.settle = original;
          check();
        };

        const runStep = async (): Promise<void> => {
          const present = sockets.filter((ws) => ws.readyState === ws.OPEN && ctx.getWebSockets().includes(ws));
          sockets = present;
          const kind = rand(13);
          if (kind <= 3) {
            await reconnect(rand(8));
            return;
          }
          if (kind <= 6) {
            await sendMessage(present);
            return;
          }
          if (kind === 7) {
            await ping(present);
            return;
          }
          if (kind === 8) {
            await loss(present);
            return;
          }
          if (kind === 9) {
            await jumpMidnight();
            return;
          }
          if (kind === 10) {
            restart();
            return;
          }
          if (kind === 11) {
            await failDelete();
            return;
          }
          await replaceLeaderWhileListHeld();
        };

        await reconnect(0);
        await reconnect(1);
        check();
        if (seed % 2 === 0) {
          // Near the end of its grant, where only the hard stop keeps the room from writing on.
          const state = readRoom();
          const meter = meterOf(ctx);
          const low = { ...state, meter: { ...meter, granted: meter.spent + ROOM.DELETE_ROWS + rand(12) } };
          ctx.database.prepare("UPDATE room SET content = ? WHERE id = 1").run(JSON.stringify(low));
          check();
        }
        const runSteps = async (step: number): Promise<void> => {
          if (step >= 70 || readRoom() === null) return;
          await runStep();
          check();
          if (ctx.alarmMs !== null && ctx.alarmMs <= now) {
            await ringUntil(now);
            check();
          }
          return runSteps(step + 1);
        };
        await runSteps(0);
        expect(allowance.grants.length).toBeGreaterThan(1);
        return runSeed(seed + 1);
      };
      await runSeed(1);
      expect(seen.join).toBeGreaterThan(0);
      expect(seen.message).toBeGreaterThan(0);
      expect(seen.ping).toBeGreaterThan(0);
      expect(seen.loss).toBeGreaterThan(0);
      expect(seen.midnight).toBeGreaterThan(0);
      expect(seen.restart).toBeGreaterThan(0);
      expect(seen.deleted).toBeGreaterThan(0);
      expect(seen.access).toBeGreaterThan(0);
      expect(seen.newCode).toBeGreaterThan(0);
      expect(seen.ban).toBeGreaterThan(0);
      expect(seen.replace).toBeGreaterThan(0);
    } finally {
      spy.mockRestore();
    }
  }, 60_000);
});

describe("a room that shows a hidden room and then ends", () => {
  it("has written no more rows in the list and the room than its meter spent and the deletion reserve", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    vi.setSystemTime(T0 + 20);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "access", access: "open" }));
    const settle = async (): Promise<void> => {
      if (made.ctx.background.length === 0) return;
      await Promise.all(made.ctx.background.splice(0));
      return settle();
    };
    await settle();
    const spent = meterOf(made.ctx).spent;
    vi.setSystemTime(T0 + 30);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "leave" }));
    expect(made.ctx.deleted).toBe(1);
    const written = allowance.list.ctx.rowsWritten + made.ctx.rowsWritten;
    expect(written).toBeLessThanOrEqual(spent + ROOM.DELETE_ROWS);
  });
});
