import { isSameContest, type SavedContest } from "../game/contest-save";
import { withContest, type SaveData } from "../storage/save-data";

/** The change that removes `put` from the save, where the save still holds it. */
export const removal =
  (put: SavedContest) =>
  (save: SaveData): SaveData =>
    isSameContest(save.contests[put.settings.kind], put) ? withContest(save, put.settings.kind, null) : save;

/**
 * What the removal of `put` keeps of the save read at the moment of the write: another window's competition stays,
 * also when this window has not seen it yet.
 */
export const keepUnless =
  (put: SavedContest) =>
  (local: SaveData, stored: SaveData): SaveData => {
    const { kind } = put.settings;
    const mine = local.contests[kind];
    // The window has put another competition there since the removal: that one stands.
    if (mine !== null && !isSameContest(mine, put)) return local;
    const held = stored.contests[kind];
    return withContest(local, kind, isSameContest(held, put) ? null : held);
  };
