import type { ReactElement } from "react";
import { competitionOf, type CompetitionRun } from "../game/competition-run";
import { contestStageOf } from "../game/contest-stage";
import type { HistoryScreen } from "./back-history";
import { CompetitionScreen } from "./competition-screen";
import type { PlayContext } from "./play-context";
import { SharedDeviceLoader } from "./shared-device-loader";

/**
 * Plays the competition of the run again. A competition of its kind that another window has stored meanwhile is not
 * overwritten unasked; back from the question, the focus returns to `returnFocus`.
 */
export function playAgain(run: CompetitionRun, c: PlayContext, returnFocus: Partial<Record<HistoryScreen, string>>) {
  const { kind } = run.settings;
  const begin = () => c.contest.again(c.save.settings.pointsRule);
  if (c.replaced[kind] === null || c.contest.owns(c.save.contests[kind])) begin();
  else c.askReplace(kind, begin, returnFocus);
}

/**
 * A competition between its jumps: its board, or a screen for players who share the device. `screen` tells the board
 * opened from a hand over screen apart, which has its own place in the history.
 */
export function contestRoute(run: CompetitionRun, c: PlayContext, screen: "contest" | "contest-table"): ReactElement {
  const stage = contestStageOf(run);
  const state = competitionOf(run);
  const tableOpen = screen === "contest-table";
  const focusId = c.returnFocus[screen] ?? null;
  const onFocusReturned = () => c.focusReturned(screen);
  const leave = (returnId: string) => c.askLeave(screen, returnId);
  const openSetup = (focus: "players" | "hills") => {
    c.contest.discard();
    // The setup opens with the people and the hill of this competition, which a kept or read one brings with it.
    c.onSettings({ competition: { ...run.settings, team: c.save.settings.competition.team } });
    c.navigate({ kind: "contest-setup", competitionKind: "individual", focus });
  };
  if (stage === "result" || (stage === "hand-over" && !tableOpen)) {
    return (
      <SharedDeviceLoader
        key={`${stage}-${run.cup.index}-${state.round}-${state.position}`}
        stage={stage}
        run={run}
        halfMetres={c.save.settings.halfMetreDistances}
        focusOnEntry={c.navigated}
        focusId={focusId}
        onFocusReturned={onFocusReturned}
        onJump={c.contest.next}
        onOpenTable={() => c.navigate({ kind: "contest-table", hill: run.hill })}
        onLeave={() => leave("hand-over-leave")}
        onAgain={() => playAgain(run, c, { contest: "contest-result-rematch" })}
        onChangePlayers={() => openSetup("players")}
        onChangeHill={() => openSetup("hills")}
        onMenu={c.contest.finish}
        onBack={c.back}
      />
    );
  }
  return (
    <CompetitionScreen
      key={`${run.cup.index}-${state.round}-${state.position}-${run.log.length}`}
      run={run}
      record={c.save.records[run.hill.id]}
      onNext={c.contest.next}
      onAgain={() => playAgain(run, c, { contest: "contest-again" })}
      onStandings={c.contest.standings}
      onMenu={() => leave("contest-leave")}
      onLeave={() => leave("contest-leave")}
      onClose={stage === "hand-over" ? c.back : undefined}
      focusOnEntry={c.navigated}
      halfMetres={c.save.settings.halfMetreDistances}
      focusId={focusId}
      onFocusReturned={onFocusReturned}
    />
  );
}
