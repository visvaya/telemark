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

/** What a write keeps of the save read just now (`stored`), taking the window's (`local`) for the rest. */
type Keep = (local: SaveData, stored: SaveData) => SaveData;

/** The stored save with everything taken out that the writes of `keeps` were to take out. */
const takenOut = (keeps: readonly Keep[], stored: SaveData): SaveData =>
  keeps.reduce((now, keep) => keep(now, now), stored);

/** The change of a write of the window's `local` save while `keeps` are not yet stored; none with no keep. */
function keptChange(keeps: readonly Keep[], local: SaveData) {
  if (keeps.length === 0) return undefined;
  return (stored: SaveData) => {
    const left = takenOut(keeps, stored);
    return keeps.reduce((now, keep) => keep(now, left), local);
  };
}

/** A change of the save, and who hears how its write went or that it left the save as it was. */
interface SaveChange {
  next: (current: SaveData) => SaveData;
  onStored: (write: RecordWrite) => void;
  keep?: Keep;
}

/** Told after the update under way, never inside it. */
function tellUnchanged(onStored: SaveChange["onStored"]): void {
  void Promise.resolve().then(() => onStored("unchanged"));
}

/**
 * Keeps one window's save in step with the storage and with the other windows of the game. Every change is stored;
 * a change made before the stored save was read is shown at once and, once that save is in, made to what is stored
 * by then (see `loaded`), so nothing is written over a save not yet seen. A write is merged with what another window stored meanwhile (see mergedSave),
 * and what it stored comes back into this window. After a write it tells the other windows, and it reads
 * the save again when another window wrote (told by it or by the storage) and when the page is shown again, so the hill list and the check for a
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
  // The `keep` of every write not yet stored: until a later write is, it holds for that one and for the reads,
  // or what this window has emptied would be written over what another window has put there.
  let owed: readonly Keep[] = [];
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
  const refresh = () => {
    const begunBefore = begun;
    const read = ++reads;
    void readSave(backend).then((result) => {
      // Nothing readable (no save, a broken one, a failing storage), or older than what came in: nothing to take in.
      if (result === null || read < taken) return;
      taken = read;
      // A save of this window under way, begun since the read, or waiting for the startup read may hold settings newer
      // than the ones read: then only the records come in, and this window's settings stay until its save is stored.
      // The read may also be older than that save, so an unread competition comes in only if this window still holds
      // one.
      const ownSettings = inFlight > 0 || begun !== begunBefore || Boolean(early?.length);
      setSave((current) => {
        const stored = takenOut(owed, result.teamRead ? result.save : withTeamOf(result.save, current));
        if (!ownSettings) return mergedSave(current, stored, stored);
        return mergedSave(stored, current, stillUnread(stored, current));
      });
    });
  };
  const write = (
    data: SaveData,
    told: readonly SaveChange["onStored"][],
    keeps: readonly (Keep | undefined)[],
    change?: (stored: SaveData) => SaveData,
  ) => {
    owed = [...owed, ...keeps.filter((keep) => keep !== undefined)];
    const held = owed;
    const made = change ?? keptChange(held, data);
    const done = saving();
    saveSave(backend, data, made).then(
      (stored) => {
        done(true);
        owed = owed.filter((keep) => !held.includes(keep));
        setSave((current) => mergedSave(stored, current));
        // A change made to what was stored by then may have met what this window has not seen: take that in.
        if (made !== undefined) refresh();
        for (const onStored of told) onStored("stored");
      },
      () => {
        done(false);
        for (const onStored of told) onStored("failed");
      },
    );
  };
  return {
    refresh,
    /** Changes the save and stores it; a change made before the stored save is in is stored with it. */
    update: ({ next, onStored, keep }: SaveChange) => {
      if (early !== null) {
        early.push({ next, onStored, ...(keep === undefined ? {} : { keep }) });
        setSave(next);
        return;
      }
      setSave((current) => {
        const changed = next(current);
        if (changed === current) tellUnchanged(onStored);
        else write(changed, [onStored], [keep]);
        return changed;
      });
    },
    /**
     * The stored save has been read: shows it with the changes made meanwhile and, when they changed anything, makes
     * them again to what is stored by now, as another window may have stored since the read.
     */
    loaded: (read: SaveData) => {
      let save = read;
      const told: SaveChange["onStored"][] = [];
      const changes = early ?? [];
      for (const { next, onStored, keep } of changes) {
        const after = next(save);
        const changed = keep === undefined ? after : keep(after, save);
        if (changed === save) tellUnchanged(onStored);
        else told.push(onStored);
        save = changed;
      }
      early = null;
      setSave(() => save);
      if (save !== read) {
        write(
          read,
          told,
          changes.map(({ keep }) => keep),
          (stored) =>
            changes.reduce((now, { next, keep }) => {
              const after = next(now);
              return keep === undefined ? after : keep(after, now);
            }, stored),
        );
      }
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
      // Chromium and WebKit can bring the message before the other window's write to localStorage; the storage
      // event comes with the value.
      const view = typeof addEventListener === "function" ? globalThis : null;
      view?.addEventListener("storage", refresh);
      return () => {
        view?.removeEventListener("storage", refresh);
        page?.removeEventListener("visibilitychange", onVisible);
        channel?.close();
        channel = null;
      };
    },
  };
}
