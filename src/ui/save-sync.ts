import type { CompetitionKind } from "../game/competition";
import { mergedSave, withTeamOf, type SaveData } from "../storage/save-data";
import { readSave, saveSave, type StorageBackend } from "../storage/save-store";
import type { RecordWrite } from "./record-save";

/** Where the windows of the game tell each other that the stored save changed. */
const SAVE_CHANNEL = "telemark-save";

/** What was read, with an unread competition only of the kinds the window still holds as unread. */
function stillUnread(stored: SaveData, current: SaveData): SaveData {
  const of = (kind: CompetitionKind): unknown =>
    current.unreadContests?.[kind] === undefined ? undefined : stored.unreadContests?.[kind];
  return { ...stored, unreadContests: { individual: of("individual"), team: of("team") } };
}

/** A change of the save, and who hears how its write went or that it left the save as it was. */
interface SaveChange {
  next: (current: SaveData) => SaveData;
  onStored: (write: RecordWrite) => void;
}

/** Told after the update under way, never inside it. */
function tellUnchanged(onStored: SaveChange["onStored"]): void {
  void Promise.resolve().then(() => onStored("unchanged"));
}

/**
 * Keeps one window's save in step with the storage and with the other windows of the game. Every change is stored;
 * a change made before the stored save was read is applied to it once it is in (see `loaded`), so nothing is
 * written over a save not yet seen. A write is merged with what another window stored meanwhile (see mergedSave),
 * and what it stored comes back into this window. After a write it tells the other windows, and it reads
 * the save again when another window wrote and when the page is shown again, so the hill list and the check for a
 * new record work on the records of every window. What is read comes in by the same rule as a write (mergedSave):
 * per hill the record that stands, and the settings as stored, the last written, unless this window is storing
 * its own meanwhile.
 */
export function saveSync(backend: StorageBackend, setSave: (update: (current: SaveData) => SaveData) => void) {
  let channel: BroadcastChannel | null = null;
  // Saves of this window begun and not yet ended, and how many were begun in all.
  let inFlight = 0;
  let begun = 0;
  // Reads begun, and the latest of them taken in: a storage may answer them out of order.
  let reads = 0;
  let taken = 0;
  // The changes made while the stored save is being read; null once it is in.
  let early: SaveChange[] | null = [];
  /** This window begins to store the save; the call it gives back ends that, saying whether it was stored. */
  const saving = () => {
    inFlight += 1;
    begun += 1;
    return (stored: boolean) => {
      inFlight -= 1;
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a BroadcastChannel has no target origin
      if (stored) channel?.postMessage("written");
    };
  };
  const write = (data: SaveData, told: readonly SaveChange["onStored"][]) => {
    const done = saving();
    saveSave(backend, data).then(
      (stored) => {
        done(true);
        setSave((current) => mergedSave(stored, current));
        for (const onStored of told) onStored("stored");
      },
      () => {
        done(false);
        for (const onStored of told) onStored("failed");
      },
    );
  };
  const refresh = () => {
    const begunBefore = begun;
    const read = ++reads;
    void readSave(backend).then((result) => {
      // Nothing readable (no save, a broken one, a failing storage), or older than what came in: nothing to take in.
      if (result === null || read < taken) return;
      taken = read;
      // A save of this window under way, or begun since the read, may hold settings newer than the ones read: then
      // only the records come in, and this window's settings stay until its save is stored. The read may also be
      // older than that save, so an unread competition comes in only if this window still holds one.
      const ownSettings = inFlight > 0 || begun !== begunBefore;
      setSave((current) => {
        const stored = result.teamRead ? result.save : withTeamOf(result.save, current);
        if (!ownSettings) return mergedSave(current, stored, stored);
        return mergedSave(stored, current, stillUnread(stored, current));
      });
    });
  };
  return {
    refresh,
    saving,
    /** Changes the save and stores it; a change made before the stored save is in is stored with it. */
    update: ({ next, onStored }: SaveChange) => {
      if (early !== null) {
        early.push({ next, onStored });
        setSave(next);
        return;
      }
      setSave((current) => {
        const changed = next(current);
        if (changed === current) tellUnchanged(onStored);
        else write(changed, [onStored]);
        return changed;
      });
    },
    /**
     * The stored save has been read: applies the changes made meanwhile to it, stores the result when they changed
     * anything, and gives it back.
     */
    loaded: (read: SaveData): SaveData => {
      let save = read;
      const told: SaveChange["onStored"][] = [];
      for (const { next, onStored } of early ?? []) {
        const changed = next(save);
        if (changed === save) tellUnchanged(onStored);
        else told.push(onStored);
        save = changed;
      }
      early = null;
      setSave(() => save);
      if (save !== read) write(save, told);
      return save;
    },
    /** Listens for the other windows and for the page being shown again; gives back the means to stop. */
    connect: () => {
      const page = typeof document === "object" ? document : null;
      const onVisible = () => {
        if (page?.visibilityState === "visible") refresh();
      };
      try {
        channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(SAVE_CHANNEL) : null;
      } catch {
        channel = null;
      }
      channel?.addEventListener("message", refresh);
      page?.addEventListener("visibilitychange", onVisible);
      return () => {
        page?.removeEventListener("visibilitychange", onVisible);
        channel?.close();
        channel = null;
      };
    },
  };
}
