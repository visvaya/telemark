import type { CompetitionKind } from "../game/competition";
import { isSameContest, type SavedContest } from "../game/contest-save";
import { withContest, type SaveData } from "../storage/save-data";
import type { RecordWrite } from "./record-save";

const holds = (states: readonly SavedContest[], contest: SavedContest | null): boolean =>
  states.some((state) => isSameContest(contest, state));

/** A change of the save, what it keeps of the save read at the write, and who hears how the write went. */
export interface ContestRemoval {
  readonly next: (save: SaveData) => SaveData;
  readonly keep: (local: SaveData, stored: SaveData) => SaveData;
  readonly onStored: (write: RecordWrite) => void;
}

/**
 * The states of a competition this window has put in the save, from the last one known to be stored on: a write may
 * be refused, and then the storage still holds an earlier one. A removal takes out any of them and nothing else, so
 * a competition another window has stored stays, also when this window has not seen it yet.
 */
export function ownContests() {
  let put: readonly SavedContest[] = [];
  let removed: readonly SavedContest[] = [];
  return {
    /** Notes a state put in the save; the call it gives back is to hear how its write went. */
    put: (contest: SavedContest) => {
      put = [...put, contest];
      // Put again after its removal, from a file: a removal the storage has refused must not take it out later.
      if (removed.length > 0) removed = removed.filter((state) => !isSameContest(contest, state));
      return (write: RecordWrite) => {
        if (write === "stored") put = put.slice(Math.max(0, put.indexOf(contest)));
      };
    },
    /** Whether the kept competition is still the one this window put there last. */
    owns: (kept: SavedContest | null): boolean => holds(put.slice(-1), kept),
    /** The removal of this window's competition of the kind. */
    remove: (kind: CompetitionKind): ContestRemoval => {
      const now = put.filter((state) => state.settings.kind === kind);
      put = put.filter((state) => state.settings.kind !== kind);
      removed = [...removed, ...now];
      return {
        next: (save) => (holds(removed, save.contests[kind]) ? withContest(save, kind, null) : save),
        keep: (local, stored) => {
          const mine = local.contests[kind];
          // The window has put another competition there since the removal: that one stands.
          if (mine !== null && !holds(removed, mine)) return local;
          const held = stored.contests[kind];
          return withContest(local, kind, holds(removed, held) ? null : held);
        },
        onStored: (write) => {
          if (write === "stored") removed = removed.filter((state) => !now.includes(state));
        },
      };
    },
  };
}
