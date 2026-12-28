import { DurableObject } from "cloudflare:workers";
import {
  claimsOwnedBy,
  codeIsFree,
  emptyList,
  isRowStale,
  pruneClaims,
  roomOfCode,
  staleRows,
  visibleRooms,
  type ClaimOutcome,
  type CodeClaim,
  type ListedRoom,
  type ListedRoomView,
} from "../multiplayer/room-list";
import { ROOM } from "../multiplayer/room-rules";
import type { OwnedRoom, RemoteRoomList } from "./room-list-types";
import { createRoomListStorage } from "./room-list-storage";

/** Forgets stale and unjoined rows before a list operation counts or shows them. */
function withoutStale(listed: readonly ListedRoom[], nowMs: number): ListedRoom[] {
  return listed.filter((row) => !isRowStale(row, nowMs));
}

/** The one object that keeps the list of public rooms and every room's code; its rules live in `src/multiplayer`. */
export class RoomList extends DurableObject implements RemoteRoomList {
  readonly #data: ReturnType<typeof createRoomListStorage>;

  constructor(ctx: ConstructorParameters<typeof DurableObject>[0], env?: unknown) {
    super(ctx, env);
    this.#data = createRoomListStorage(ctx.storage);
  }

  claimRoom(input: {
    roomId: string;
    code: string;
    owner: string;
    listed: ListedRoom | null;
    nowMs: number;
  }): Promise<ClaimOutcome> {
    const result = this.#data.commit<ClaimOutcome>((data) => {
      const base = data ?? emptyList();
      const nowMs = input.nowMs;
      const listed = withoutStale(base.listed, nowMs);
      const codes = pruneClaims(base.codes, nowMs);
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

  replaceCode(roomId: string, candidates: readonly string[], nowMs: number): Promise<string | null> {
    const result = this.#data.commit<string | null>((data) => {
      if (data === null) return { result: null };
      const codes = pruneClaims(data.codes, nowMs);
      const active = codes.find((claim) => claim.roomId === roomId && claim.retiredUntilMs === null);
      if (active === undefined) return { result: null };
      const fresh = candidates.find((code) => code !== active.code && codeIsFree(codes, code, nowMs));
      if (fresh === undefined) return { result: active.code };
      const nextCodes = pruneClaims(
        [
          ...codes.map((claim) =>
            claim === active ? { ...claim, retiredUntilMs: nowMs + ROOM.CODE_RETIRE_MS } : claim,
          ),
          { code: fresh, roomId, owner: active.owner, retiredUntilMs: null },
        ],
        nowMs,
      );
      return { next: { ...data, codes: nextCodes }, result: fresh };
    });
    return Promise.resolve(result);
  }

  /** Restores the old code and retires the active one when a replacement is not applied. */
  undoReplaceCode(roomId: string, oldCode: string, newCode: string, nowMs: number): Promise<void> {
    this.#data.commit<undefined>((data) => {
      if (data === null) return { result: undefined };
      const codes = pruneClaims(data.codes, nowMs);
      const active = codes.find((claim) => claim.roomId === roomId && claim.retiredUntilMs === null);
      const old = codes.find(
        (claim) => claim.code === oldCode && claim.roomId === roomId && claim.retiredUntilMs !== null,
      );
      if (active?.code !== newCode || old === undefined) return { result: undefined };
      const nextCodes = pruneClaims(
        codes.map((claim) => {
          if (claim === old) return { ...claim, retiredUntilMs: null };
          if (claim === active) return { ...claim, retiredUntilMs: nowMs + ROOM.CODE_RETIRE_MS };
          return claim;
        }),
        nowMs,
      );
      return { next: { ...data, codes: nextCodes }, result: undefined };
    });
    return Promise.resolve();
  }

  releaseRoom(roomId: string, nowMs: number): Promise<void> {
    this.#data.commit<undefined>((data) => {
      if (data === null) return { result: undefined };
      const codes = pruneClaims(data.codes, nowMs);
      const claim = codes.find((one) => one.roomId === roomId && one.retiredUntilMs === null);
      const listed = data.listed.filter((row) => row.id !== roomId);
      if (claim === undefined && listed.length === data.listed.length) return { result: undefined };
      const nextCodes =
        claim === undefined
          ? codes
          : pruneClaims(
              codes.map((one) => (one === claim ? { ...one, retiredUntilMs: nowMs + ROOM.CODE_RETIRE_MS } : one)),
              nowMs,
            );
      return { next: { ...data, codes: nextCodes, listed }, result: undefined };
    });
    return Promise.resolve();
  }

  disownRoom(roomId: string, nowMs: number): Promise<void> {
    this.#data.commit<undefined>((data) => {
      if (data === null) return { result: undefined };
      const codes = pruneClaims(data.codes, nowMs);
      const claim = codes.find((one) => one.roomId === roomId && one.retiredUntilMs === null);
      if (claim === undefined) return { result: undefined };
      if (claim.owner === null) return { result: undefined };
      const nextCodes = codes.map((one) => (one === claim ? { ...one, owner: null } : one));
      return { next: { ...data, codes: nextCodes }, result: undefined };
    });
    return Promise.resolve();
  }

  reserveListing(row: ListedRoom, nowMs: number): Promise<boolean> {
    const result = this.#data.commit<boolean>((data) => {
      const base = data ?? emptyList();
      const listed = withoutStale(base.listed, nowMs);
      if (listed.some((one) => one.id === row.id)) return { result: true };
      if (listed.length >= ROOM.LIST_MAX_ROOMS) return { result: false };
      return {
        next: { ...base, listed: [...listed, { ...row, updatedAtMs: nowMs }] },
        result: true,
      };
    });
    return Promise.resolve(result);
  }

  report(row: ListedRoom, nowMs: number): Promise<"ok" | "listFull"> {
    const result = this.#data.commit<"ok" | "listFull">((data) => {
      const base = data ?? emptyList();
      const listed = withoutStale(base.listed, nowMs);
      const existing = listed.find((one) => one.id === row.id);
      if (existing !== undefined && row.revision < existing.revision) {
        return { result: "ok" as const };
      }
      if (existing === undefined && listed.length >= ROOM.LIST_MAX_ROOMS) {
        return { result: "listFull" as const };
      }
      const nextRow: ListedRoom = { ...row, updatedAtMs: nowMs };
      const nextListed =
        existing === undefined ? [...listed, nextRow] : listed.map((one) => (one.id === nextRow.id ? nextRow : one));
      return { next: { ...base, listed: nextListed }, result: "ok" as const };
    });
    return Promise.resolve(result);
  }

  removeListing(roomId: string, _nowMs: number): Promise<void> {
    this.#data.commit<undefined>((data) => {
      if (data === null) return { result: undefined };
      const listed = data.listed.filter((row) => row.id !== roomId);
      if (listed.length === data.listed.length) return { result: undefined };
      return { next: { ...data, listed }, result: undefined };
    });
    return Promise.resolve();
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
