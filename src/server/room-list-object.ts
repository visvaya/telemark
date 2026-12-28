import { DurableObject } from "cloudflare:workers";
import {
  claimsOwnedBy,
  codeIsFree,
  dropExpiredClaims,
  emptyList,
  isRowStale,
  renewedRow,
  roomOfCode,
  sameListedContent,
  staleRows,
  visibleRooms,
  type ClaimOutcome,
  type CodeClaim,
  type ListedRoom,
  type ListedRoomView,
} from "../multiplayer/room-list";
import { ROOM } from "../multiplayer/room-rules";
import type { ListReport, OwnedRoom, RemoteRoomList } from "./room-list-types";
import { createRoomListStorage } from "./room-list-storage";

function activeListed(listed: readonly ListedRoom[], nowMs: number): ListedRoom[] {
  return listed.filter((row) => !isRowStale(row, nowMs));
}

/** Forgets unrenewed rows before a list operation counts or shows them. */
function withoutStale(listed: readonly ListedRoom[], nowMs: number): ListedRoom[] {
  return activeListed(listed, nowMs);
}

/** The one object that keeps the list of public rooms and every room's code; its rules live in `src/multiplayer`. */
export class RoomList extends DurableObject implements RemoteRoomList {
  readonly #data: ReturnType<typeof createRoomListStorage>;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(ctx: ConstructorParameters<typeof DurableObject>[0], env?: unknown) {
    super(ctx, env);
    this.#data = createRoomListStorage(ctx.storage);
  }

  #serial<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(task, task);
    this.#queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  claimRoom(input: {
    roomId: string;
    code: string;
    owner: string;
    listed: ListedRoom | null;
    nowMs: number;
  }): Promise<ClaimOutcome> {
    return this.#serial(async () => {
      const result = await this.#data.commit<ClaimOutcome>((data) => {
        const base = data ?? emptyList();
        const nowMs = input.nowMs;
        const listed = withoutStale(base.listed, nowMs);
        const codes = dropExpiredClaims(base.codes, nowMs);
        if (claimsOwnedBy(codes, input.owner).length > 0) return { result: "ownerBusy" };
        if (!codeIsFree(codes, input.code, nowMs)) return { result: "taken" };
        if (input.listed !== null && listed.length >= ROOM.LIST_MAX_ROOMS) return { result: "listFull" };
        const nextCodes: readonly CodeClaim[] = [
          ...codes,
          { code: input.code, roomId: input.roomId, owner: input.owner, retiredUntilMs: null },
        ];
        const nextListed = input.listed === null ? listed : [...listed, input.listed];
        return {
          next: { ...base, codes: nextCodes, listed: nextListed },
          result: "ok",
        };
      });
      return result ?? "failed";
    });
  }

  ownedBy(owner: string, nowMs: number): Promise<OwnedRoom[]> {
    return this.#serial(() => {
      const data = this.#data.read();
      if (data === null) return Promise.resolve([]);
      const codes = dropExpiredClaims(data.codes, nowMs);
      return Promise.resolve(claimsOwnedBy(codes, owner).map((claim) => ({ roomId: claim.roomId, code: claim.code })));
    });
  }

  resolveCode(code: string, _nowMs: number): Promise<string | null> {
    return this.#serial(() => Promise.resolve(roomOfCode(this.#data.read()?.codes ?? [], code)));
  }

  resolveOpen(listId: string, nowMs: number): Promise<string | null> {
    return this.#serial(() => {
      const data = this.#data.read();
      if (data === null) return Promise.resolve(null);
      const row = data.listed.find((one) => one.id === listId && !isRowStale(one, nowMs));
      return Promise.resolve(row?.access === "open" ? row.id : null);
    });
  }

  replaceCode(roomId: string, oldCode: string, candidates: readonly string[], nowMs: number): Promise<string | null> {
    return this.#serial(async () => {
      const result = await this.#data.commit((data) => {
        if (data === null) return { result: null };
        const old = data.codes.find(
          (claim) => claim.code === oldCode && claim.roomId === roomId && claim.retiredUntilMs === null,
        );
        if (old === undefined) return { result: null };
        const codes = dropExpiredClaims(data.codes, nowMs);
        const fresh = candidates.find((code) => code !== oldCode && codeIsFree(codes, code, nowMs));
        if (fresh === undefined) return { result: null };
        const nextCodes: readonly CodeClaim[] = [
          ...codes.map((claim) => (claim === old ? { ...claim, retiredUntilMs: nowMs + ROOM.CODE_RETIRE_MS } : claim)),
          { code: fresh, roomId, owner: old.owner, retiredUntilMs: null },
        ];
        return { next: { ...data, codes: nextCodes }, result: fresh };
      });
      return result;
    });
  }

  /** Restores the old code and retires the new one when a replacement is not applied. */
  undoReplaceCode(roomId: string, oldCode: string, newCode: string, nowMs: number): Promise<void> {
    return this.#serial(async () => {
      await this.#data.commit((data) => {
        if (data === null) return { result: undefined };
        const fresh = data.codes.find(
          (claim) => claim.code === newCode && claim.roomId === roomId && claim.retiredUntilMs === null,
        );
        const old = data.codes.find(
          (claim) => claim.code === oldCode && claim.roomId === roomId && claim.retiredUntilMs !== null,
        );
        if (fresh === undefined || old === undefined) return { result: undefined };
        const codes = data.codes.map((claim) => {
          if (claim === old) return { ...claim, retiredUntilMs: null };
          if (claim === fresh) return { ...claim, retiredUntilMs: nowMs + ROOM.CODE_RETIRE_MS };
          return claim;
        });
        return { next: { ...data, codes }, result: undefined };
      });
    });
  }

  /** Retires a claimed code the room did not apply, leaving every other code as it is. */
  retireCode(roomId: string, code: string, nowMs: number): Promise<void> {
    return this.#serial(async () => {
      await this.#data.commit((data) => {
        if (data === null) return { result: undefined };
        const claim = data.codes.find(
          (one) => one.code === code && one.roomId === roomId && one.retiredUntilMs === null,
        );
        if (claim === undefined) return { result: undefined };
        const codes = data.codes.map((one) =>
          one === claim ? { ...one, retiredUntilMs: nowMs + ROOM.CODE_RETIRE_MS } : one,
        );
        return { next: { ...data, codes }, result: undefined };
      });
    });
  }

  releaseRoom(roomId: string, code: string, nowMs: number): Promise<void> {
    return this.#serial(async () => {
      const result = await this.#data.commit((data) => {
        if (data === null) return { result: undefined };
        const claim = data.codes.find((one) => one.roomId === roomId && one.retiredUntilMs === null);
        const listed = data.listed.filter((row) => row.id !== roomId);
        const changedCodes =
          claim !== undefined && (claim.code === code || claim.roomId === roomId)
            ? data.codes.map((one) => (one === claim ? { ...one, retiredUntilMs: nowMs + ROOM.CODE_RETIRE_MS } : one))
            : data.codes;
        if (changedCodes === data.codes && listed.length === data.listed.length) return { result: undefined };
        return { next: { ...data, codes: changedCodes, listed }, result: undefined };
      });
      if (result === null) throw new Error("the list has no rows to release a room");
    });
  }

  reserveListing(row: ListedRoom, nowMs: number): Promise<boolean> {
    return this.#serial(async () => {
      const result = await this.#data.commit((data) => {
        const base = data ?? emptyList();
        const listed = withoutStale(base.listed, nowMs);
        if (listed.some((one) => one.id === row.id)) return { result: true };
        if (listed.length >= ROOM.LIST_MAX_ROOMS) return { result: false };
        return {
          next: { ...base, listed: [...listed, { ...row, updatedAtMs: nowMs }] },
          result: true,
        };
      });
      return result ?? false;
    });
  }

  report(report: ListReport, nowMs: number): Promise<"ok" | "listFull"> {
    return this.#serial(async () => {
      const result = await this.#data.commit((data) => {
        const base = data ?? emptyList();
        const listed = withoutStale(base.listed, nowMs);
        const existing = listed.find((row) => row.id === report.row.id);
        if (existing !== undefined && report.row.revision < existing.revision) {
          return { result: "ok" as const };
        }
        if (existing !== undefined && !report.renew && sameListedContent(existing, report.row)) {
          return { result: "ok" as const };
        }
        if (existing === undefined && listed.length >= ROOM.LIST_MAX_ROOMS) {
          return { result: "listFull" as const };
        }
        const nextRow = existing === undefined ? { ...report.row, updatedAtMs: nowMs } : renewedRow(report.row, nowMs);
        const nextListed =
          existing === undefined ? [...listed, nextRow] : listed.map((row) => (row.id === nextRow.id ? nextRow : row));
        return { next: { ...base, listed: nextListed }, result: "ok" as const };
      });
      return result ?? "listFull";
    });
  }

  removeListing(roomId: string, _nowMs: number): Promise<void> {
    return this.#serial(async () => {
      const result = await this.#data.commit((data) => {
        if (data === null) return { result: undefined };
        const listed = data.listed.filter((row) => row.id !== roomId);
        if (listed.length === data.listed.length) return { result: undefined };
        return { next: { ...data, listed }, result: undefined };
      });
      if (result === null) throw new Error("the list has no rows to remove a room");
    });
  }

  rooms(nowMs: number): Promise<ListedRoomView[]> {
    return this.#serial(async () => {
      const data = this.#data.read();
      if (data === null) return [];
      const stale = staleRows(data.listed, nowMs);
      if (stale.length === 0) return visibleRooms(data.listed, nowMs);
      const dropped = await this.#data.commit<boolean>((current) => {
        if (current === null) return { result: false };
        const kept = current.listed.filter((row) => !isRowStale(row, nowMs));
        if (kept.length === current.listed.length) return { result: false };
        return { next: { ...current, listed: kept }, result: true };
      });
      return visibleRooms(dropped === true ? (this.#data.read()?.listed ?? data.listed) : data.listed, nowMs);
    });
  }
}
