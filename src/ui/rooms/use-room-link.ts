import { useEffect, useState, useSyncExternalStore } from "react";
import { CHALLENGE_REVISION } from "../../challenge/challenge-rules";
import type { RoomConnectionState } from "../../multiplayer/room-connection";
import { createRoomLink, type RoomLink } from "../../multiplayer/room-link";
import { browserLinkOptions } from "./link-adapter";
import { createLinkSlot } from "./link-slot";

export interface RoomLinkStart {
  readonly target: string;
  readonly key: string;
  readonly name: string;
}

interface LinkSnapshot {
  readonly link: RoomLink | null;
  readonly state: RoomConnectionState | null;
}

/** The store the screen reads the link and its latest view from; the link is an external resource. */
function createRoomLinkStore() {
  const listeners = new Set<() => void>();
  let held: RoomLink | null = null;
  let stopLink: (() => void) | null = null;
  let snapshot: LinkSnapshot = { link: null, state: null };

  const notify = () => {
    for (const listener of listeners) listener();
  };
  const refresh = () => {
    const state = held?.getState() ?? null;
    if (snapshot.link === held && snapshot.state === state) return;
    snapshot = { link: held, state };
    notify();
  };
  const attach = (next: RoomLink | null) => {
    if (held === next) return;
    stopLink?.();
    stopLink = null;
    held = next;
    if (next !== null) stopLink = next.subscribe(refresh);
    refresh();
  };
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    attach,
  };
}

/**
 * Owns the one RoomLink of the multiplayer screens: creates it around the browser's WebSocket, subscribes to its
 * store, retries when the page returns to view and closes it when the player leaves the screens.
 */
export function useRoomLink(start: RoomLinkStart | null) {
  const [store] = useState(createRoomLinkStore);
  const [slot] = useState(() =>
    createLinkSlot<RoomLink>((held) => {
      held.close();
    }),
  );
  const target = start?.target ?? null;
  const key = start?.key ?? null;
  const name = start?.name ?? "";

  useEffect(() => {
    if (target === null || key === null) {
      slot.discard();
      store.attach(null);
      return undefined;
    }
    const identity = `${target}\u0000${key}\u0000${name}`;
    const created = slot.acquire(identity, () =>
      createRoomLink(browserLinkOptions({ target, key, name, revision: CHALLENGE_REVISION })),
    );
    store.attach(created);
    const onVisibility = () => {
      if (document.visibilityState === "visible") created.retryNow();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      slot.release(identity);
    };
  }, [target, key, name, slot, store]);

  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
