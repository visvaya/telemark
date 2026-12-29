import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { field } from "../game/field";
import { ROOM } from "../multiplayer/room-rules";
import { installCloudflareGlobals } from "./test-support/cloudflare-workers";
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
import worker from "./worker";

const DAY = 86_400_000;

const dayRow = (allowance: ReturnType<typeof testAllowance>): { total: number; day: number } | null => {
  const row = allowance.ctx.database.prepare("SELECT total, day FROM allowance_day WHERE id = 1").get();
  if (row === undefined) return null;
  const total = field(row, "total");
  const day = field(row, "day");
  if (typeof total !== "number" || typeof day !== "number") throw new TypeError("no allowance day row");
  return { total, day };
};

const networkRows = (allowance: ReturnType<typeof testAllowance>) =>
  allowance.ctx.database.prepare("SELECT network, rows FROM allowance_network ORDER BY network").all();

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("unspent rows go back", () => {
  it("gives today's unspent rows back to the day's total after deletion, not to a network's count", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const meter = meterOf(made.ctx);
    const unspent = meter.granted - meter.spent - ROOM.DELETE_ROWS;
    expect(unspent).toBeGreaterThanOrEqual(ROOM.RETURN_MIN_ROWS);
    const before = dayRow(allowance)?.total ?? 0;
    const networksBefore = networkRows(allowance);
    const returnSpy = vi.spyOn(allowance.object, "returnRows");
    vi.setSystemTime(T0 + 20);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "leave" }));
    expect(made.ctx.deleted).toBe(1);
    expect(made.ctx.database.prepare("SELECT name FROM sqlite_master").all()).toEqual([]);
    expect(returnSpy).toHaveBeenCalledTimes(1);
    expect(returnSpy).toHaveBeenCalledWith(unspent, meter.day, T0 + 20);
    expect(dayRow(allowance)?.total ?? 0).toBe(before - unspent + 1);
    expect(networkRows(allowance)).toEqual(networksBefore);
    const written = allowance.ctx.rowsWritten + allowance.list.ctx.rowsWritten + made.ctx.rowsWritten;
    expect(dayRow(allowance)?.total ?? 0).toBeGreaterThanOrEqual(written);
    returnSpy.mockRestore();
  });

  it("does not return when less than 20 rows are unspent", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const state = storedRecord(made.ctx);
    const meter = meterOf(made.ctx);
    if (state === null) throw new Error("no room");
    const low = { ...state, meter: { ...meter, granted: meter.spent + ROOM.DELETE_ROWS + 19 } };
    made.ctx.database.prepare("UPDATE room SET content = ? WHERE id = 1").run(JSON.stringify(low));
    const before = dayRow(allowance)?.total ?? 0;
    const returnSpy = vi.spyOn(allowance.object, "returnRows");
    vi.setSystemTime(T0 + 20);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "leave" }));
    expect(made.ctx.deleted).toBe(1);
    expect(returnSpy).not.toHaveBeenCalled();
    expect(dayRow(allowance)?.total ?? 0).toBe(before);
    returnSpy.mockRestore();
  });

  it("ignores a return for an earlier day, never counts it twice, and never goes below real writes", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const meter = meterOf(made.ctx);
    const day = meter.day;
    // A room ending after midnight does not return yesterday's rows to today.
    const nextDay = T0 + DAY;
    vi.setSystemTime(nextDay);
    const beforeReturn = dayRow(allowance)?.total ?? 0;
    const returnSpy = vi.spyOn(allowance.object, "returnRows");
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "leave" }));
    expect(made.ctx.deleted).toBe(1);
    expect(dayRow(allowance)?.total ?? 0).toBe(beforeReturn);
    returnSpy.mockRestore();
    // A direct return for an earlier day changes nothing.
    await allowance.object.returnRows(100, day, nextDay);
    expect(dayRow(allowance)?.total ?? 0).toBe(beforeReturn);
    // The room has no row after deletion, so no alarm or end can return again.
    const realReturn = vi.spyOn(allowance.object, "returnRows");
    await made.room.alarm();
    expect(await made.room.endIfEmpty("someone", nextDay + 1)).toBe(true);
    expect(realReturn).not.toHaveBeenCalled();
    expect(made.ctx.database.prepare("SELECT name FROM sqlite_master").all()).toEqual([]);
    realReturn.mockRestore();
  });

  it("never lowers the day's total below the rows really written", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    vi.setSystemTime(T0 + 20);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "leave" }));
    expect(made.ctx.deleted).toBe(1);
    const written = allowance.ctx.rowsWritten + allowance.list.ctx.rowsWritten + made.ctx.rowsWritten;
    expect(dayRow(allowance)?.total ?? 0).toBeGreaterThanOrEqual(written);
  });
});

describe("a failed release and a failed deletion", () => {
  it("waits for a failed release, retries it from the alarm, and returns rows from the state at the deletion", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    const original = allowance.list.remote.settle;
    let calls = 0;
    allowance.list.remote.settle = async (want, nowMs) => {
      if (want.kind === "gone") {
        calls += 1;
        if (calls === 1) throw new Error("list down");
      }
      return original(want, nowMs);
    };
    const returns = vi.spyOn(allowance.object, "returnRows");
    vi.setSystemTime(T0 + 20);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "leave" }));
    expect(made.ctx.deleted).toBe(0);
    expect(storedRecord(made.ctx)).toMatchObject({ ended: true, deleteFailures: 1 });
    expect(returns).not.toHaveBeenCalled();
    expect(await allowance.list.object.resolveCode(made.code, T0 + 30)).toBe(made.id);
    const meter = meterOf(made.ctx);
    const expected = meter.granted - meter.spent - ROOM.DELETE_ROWS;
    const retryAt = made.ctx.alarmMs ?? T0 + 80_000;
    vi.setSystemTime(retryAt);
    await made.room.alarm();
    expect(made.ctx.deleted).toBe(1);
    expect(returns).toHaveBeenCalledTimes(1);
    expect(returns).toHaveBeenCalledWith(expected, meter.day, retryAt);
    allowance.list.remote.settle = original;
    returns.mockRestore();
    spy.mockRestore();
  });

  it("returns nothing while a deletion fails and one return after it finally succeeds", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    const failure = new Error("no storage");
    const deleteAll = vi.spyOn(made.ctx.storage, "deleteAll").mockRejectedValueOnce(failure);
    const returns = vi.spyOn(allowance.object, "returnRows");
    vi.setSystemTime(T0 + 20);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "leave" }));
    expect(returns).not.toHaveBeenCalled();
    expect(made.ctx.deleted).toBe(0);
    vi.setSystemTime(made.ctx.alarmMs ?? T0 + 80_000);
    await made.room.alarm();
    expect(made.ctx.deleted).toBe(1);
    expect(returns).toHaveBeenCalledTimes(1);
    deleteAll.mockRestore();
    returns.mockRestore();
    spy.mockRestore();
  });
});

describe("several making requests at once", () => {
  it("returns the unspent rows of the earlier room only once", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0, { access: "open" });
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const gate = Promise.withResolvers<void>();
    const entered = Promise.withResolvers<void>();
    const original = allowance.list.remote.settle;
    let first = true;
    allowance.list.remote.settle = async (want, nowMs) => {
      if (want.kind === "gone" && first) {
        first = false;
        entered.resolve();
        await gate.promise;
      }
      return original(want, nowMs);
    };
    const returns = vi.spyOn(allowance.object, "returnRows");
    vi.setSystemTime(T0 + 20);
    const requests = Promise.all(
      Array.from({ length: 6 }, () =>
        worker.fetch(
          new Request("https://game.example/api/rooms", {
            method: "POST",
            headers: { Authorization: `Bearer ${KEY1}`, "CF-Connecting-IP": "203.0.113.7" },
          }),
          made.env,
        ),
      ),
    );
    await entered.promise;
    await Promise.resolve();
    gate.resolve();
    await requests;
    expect(made.ctx.deleted).toBe(1);
    expect(returns).toHaveBeenCalledTimes(1);
    const row = allowance.ctx.database.prepare("SELECT total FROM allowance_day WHERE id = 1").get();
    const total = Number(field(row, "total"));
    const roomsWritten = [...made.rooms.values()].reduce((sum, one) => sum + one.ctx.rowsWritten, 0);
    const written = allowance.ctx.rowsWritten + allowance.list.ctx.rowsWritten + roomsWritten;
    expect(total).toBeGreaterThanOrEqual(written);
    returns.mockRestore();
  });
});
