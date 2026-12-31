import type { CompetitionKind } from "../game/competition";
import { emptySave, mergedSave, withTeamOf, type SaveData } from "../storage/save-data";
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

/**
 * What a write keeps of the save read just now (`stored`), taking the window's (`local`) for the rest; `local`
 * itself when there is nothing to take out of `stored`.
 */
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

/** The window's `save` after `change`. */
const applied = (save: SaveData, { next, keep }: SaveChange): SaveData => {
  const after = next(save);
  return keep === undefined ? after : keep(after, save);
};

/** Told after the call that made the change, never inside it. */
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
  // The window's save as the screen is to show it. Only this module changes it, so a change is made and stored here,
  // and the screen's state takes the result alone.
  let shown = emptySave();
  const show = (next: SaveData) => {
    shown = next;
    setSave(() => next);
  };
  // Saves of this window begun and not yet ended, and how many were begun in all.
  let inFlight = 0;
  let begun = 0;
  // Reads begun, and the latest of them taken in: a storage may answer them out of order.
  let reads = 0;
  let taken = 0;
  // The changes made while the stored save is being read; null once it is in.
  let early: SaveChange[] | null = [];
  // The `keep` of every removal this window has not read back as done. Until a read taken in whole has nothing left
  // for it to take out, it holds for the writes and the reads, or what this window has emptied would be written over
  // what another window has put there.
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
      const disk = result.teamRead ? result.save : withTeamOf(result.save, shown);
      const stored = takenOut(owed, disk);
      if (ownSettings) {
        show(mergedSave(stored, shown, stillUnread(stored, shown)));
        return;
      }
      owed = owed.filter((keep) => keep(disk, disk) !== disk);
      show(mergedSave(shown, stored, stored));
    });
  };
  const write = (
    data: SaveData,
    told: readonly SaveChange["onStored"][],
    keeps: readonly (Keep | undefined)[],
    change?: (stored: SaveData) => SaveData,
  ) => {
    owed = [...owed, ...keeps.filter((keep) => keep !== undefined)];
    const made = change ?? keptChange(owed, data);
    const done = saving();
    saveSave(backend, data, made).then(
      (stored) => {
        done(true);
        show(mergedSave(stored, shown));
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
        show(next(shown));
        return;
      }
      const changed = next(shown);
      if (changed === shown) {
        tellUnchanged(onStored);
        return;
      }
      show(changed);
      write(changed, [onStored], [keep]);
    },
    /**
     * The stored save has been read: shows it with the changes made meanwhile and, when they changed anything, makes
     * them again to what is stored by now, as another window may have stored since the read.
     */
    loaded: (read: SaveData) => {
      let save = read;
      const told: SaveChange["onStored"][] = [];
      const changes = early ?? [];
      for (const change of changes) {
        const changed = applied(save, change);
        if (changed === save) tellUnchanged(change.onStored);
        else told.push(change.onStored);
        save = changed;
      }
      early = null;
      show(save);
      if (save !== read) {
        write(
          read,
          told,
          changes.map(({ keep }) => keep),
          (stored) => changes.reduce((now, change) => applied(now, change), stored),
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
