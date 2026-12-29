import { DurableObject } from "cloudflare:workers";
import {
  claimsOwnedBy,
  isRowStale,
  planSettle,
  roomOfCode,
  staleRows,
  visibleRooms,
  type ListedRoomView,
  type SettleAnswer,
  type SettleWant,
} from "../multiplayer/room-list";
import type { OwnedRoom, RemoteRoomList } from "./room-list-types";
import { createRoomListStorage } from "./room-list-storage";

/** The one object that keeps the list of public rooms and every room's code; its rules live in `src/multiplayer`. */
export class RoomList extends DurableObject implements RemoteRoomList {
  readonly #data: ReturnType<typeof createRoomListStorage>;

  constructor(ctx: ConstructorParameters<typeof DurableObject>[0], env?: unknown) {
    super(ctx, env);
    this.#data = createRoomListStorage(ctx.storage);
  }

  settle(want: SettleWant, nowMs: number): Promise<SettleAnswer> {
    const result = this.#data.commit<SettleAnswer>((data) => {
      const planned = planSettle(data, want, nowMs);
      return planned.next === undefined ? { result: planned.answer } : { next: planned.next, result: planned.answer };
    });
    return Promise.resolve(result);
  }

  ownedBy(owner: string, _nowMs: number): Promise<OwnedRoom[]> {
    const data = this.#data.read();
    if (data === null) return Promise.resolve([]);
    return Promise.resolve(
      claimsOwnedBy(data.codes, owner).map((claim) => ({ roomId: claim.roomId, code: claim.code })),
    );
  }

  resolveCode(code: string, _nowMs: number): Promise<string | null> {
    return Promise.resolve(roomOfCode(this.#data.read()?.codes ?? [], code));
  }

  resolveOpen(listId: string, nowMs: number): Promise<string | null> {
    const data = this.#data.read();
    if (data === null) return Promise.resolve(null);
    const row = data.listed.find((one) => one.id === listId && !isRowStale(one, nowMs));
    return Promise.resolve(row?.access === "open" ? row.id : null);
  }

  rooms(nowMs: number): Promise<ListedRoomView[]> {
    const data = this.#data.read();
    if (data === null) return Promise.resolve([]);
    const stale = staleRows(data.listed, nowMs);
    if (stale.length === 0) return Promise.resolve(visibleRooms(data.listed, nowMs));
    this.#data.commit<boolean>((current) => {
      if (current === null) return { result: false };
      const kept = current.listed.filter((row) => !isRowStale(row, nowMs));
      if (kept.length === current.listed.length) return { result: false };
      return { next: { ...current, listed: kept }, result: true };
    });
    return Promise.resolve(visibleRooms(this.#data.read()?.listed ?? data.listed, nowMs));
  }
}
