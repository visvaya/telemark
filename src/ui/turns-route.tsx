import { useCallback, useEffect, useRef, type ReactElement } from "react";
import type { CompetitionSettings } from "../game/competition";
import type { CompetitionRun } from "../game/competition-run";
import type { HillChoice } from "../game/hill-choice";
import { keptOf, type SavedContest } from "../game/contest-save";
import { isKnownTurns, turnsCompetitionSettings, type TurnsSetup } from "../game/turns";
import { withContest, type SaveData } from "../storage/save-data";
import type { Screen } from "./app-screen";
import type { PlayContext } from "./play-context";
import { TurnsLoader } from "./turns-loader";

/** The screens of turns on one device, with the ways through them tied to the saved game and the history. */
export function turnsRoute(screen: Extract<Screen, { kind: "turns-setup" | "turns" }>, c: PlayContext): ReactElement {
  const run = c.contest.run;
  const base: CompetitionSettings = { ...c.save.settings.competition, kind: "individual" };
  /** `rematchOf` is the finished game played again: kept still, it is replaced without a question. */
  const start = (hill: HillChoice, setup: TurnsSetup, rematchOf?: SavedContest) => {
    const settings = turnsCompetitionSettings(base, setup.players, hill.id);
    const begin = () => c.contest.start([hill], settings, c.save.settings.pointsRule);
    const kept = c.save.contests.individual;
    const ownResult = rematchOf !== undefined && isKnownTurns(kept, rematchOf);
    if (c.replaced.individual !== null && !ownResult) c.askReplace("individual", begin, true);
    else begin();
  };
  const openSetup = (focus: "players" | "hill") => {
    if (run?.settings.turns === true) {
      c.onSettings({ competition: base, turns: { players: run.settings.players, hillId: run.hill.id } });
    }
    c.navigate({ kind: "turns-setup", focus });
  };
  const again = () => {
    if (run?.settings.turns !== true) return;
    start(run.hill, { players: run.settings.players, hillId: run.hill.id }, keptOf(run, "board"));
  };
  const state = run?.cup.competition;
  const stage = `${state?.round ?? 0}-${state?.position ?? 0}-${state?.finished === true ? 1 : 0}-${run?.log.length ?? 0}-${c.contest.tableOpen ? 1 : 0}`;
  const key = screen.kind === "turns-setup" ? `turns-setup-${screen.focus ?? "all"}` : `turns-${stage}`;
  const focusKey = screen.kind === "turns-setup" ? "turns-setup" : "turns";
  // The board from the table row returns to the hand over screen; the board between rounds goes to round two.
  const boardNext = c.contest.next;
  return (
    <TurnsLoader
      key={key}
      screen={screen}
      hills={c.hills}
      competition={base}
      turns={c.save.settings.turns}
      records={c.save.records}
      folds={c.setupFolds}
      onTurnsChange={(turns) => c.onSettings({ turns })}
      onStart={start}
      onEditPlayer={(slot) => c.openPlayerEdit(slot, "turns-setup")}
      onBack={c.back}
      focusOnEntry={c.navigated}
      focusId={c.returnFocus[focusKey] ?? null}
      onFocusReturned={() => c.focusReturned(focusKey)}
      run={run}
      halfMetres={c.save.settings.halfMetreDistances}
      tableOpen={c.contest.tableOpen}
      onJump={boardNext}
      onOpenTable={c.contest.openTable}
      onCloseTable={c.contest.closeTable}
      onNextRound={boardNext}
      onLeave={(id) => c.askLeave("turns", id, true)}
      onAgain={again}
      onChangePlayers={() => openSetup("players")}
      onChangeHill={() => openSetup("hill")}
      onMenu={c.contest.finish}
      onResultDrawn={c.onTurnsResultDrawn}
    />
  );
}

/** The change that empties the individual contest's place when it holds the window's game, with nothing unseen. */
export const clearTurns =
  (known: SavedContest) =>
  (save: SaveData): SaveData =>
    isKnownTurns(save.contests.individual, known) ? withContest(save, "individual", null) : save;

/** The change kept of the save read at the moment of the write: its contest stays unless it is that game. */
export const keepStoredUnlessTurns =
  (known: SavedContest) =>
  (local: SaveData, stored: SaveData): SaveData => {
    const mine = local.contests.individual;
    // The window has put another competition there since it removed the game: that one stands.
    if (mine !== null && !isKnownTurns(mine, known)) return local;
    const held = stored.contests.individual;
    const kept = isKnownTurns(held, known) ? null : held;
    return local.contests.individual === kept ? local : withContest(local, "individual", kept);
  };

/**
 * Leaving the result of a game of turns removes that game, so the next one asks nothing. A result counts only once
 * it is drawn: its screen reports the game through the returned function, which the frame that loads the screens, or
 * says that they failed, never does.
 */
export function useLeaveTurnsResult(
  screen: Screen,
  kept: { readonly contest: { readonly run: CompetitionRun | null }; readonly dropTurns: (game: SavedContest) => void },
): (game: SavedContest) => void {
  const run = kept.contest.run;
  const onResult = screen.kind === "turns" && run?.settings.turns === true && run.cup.competition.finished;
  const drop = kept.dropTurns;
  const drawn = useRef<SavedContest | null>(null);
  useEffect(() => {
    const left = onResult ? null : drawn.current;
    if (left === null) return;
    drawn.current = null;
    drop(left);
  }, [onResult, drop]);
  return useCallback((game: SavedContest) => {
    drawn.current = game;
  }, []);
}
