import type { ReactElement } from "react";
import { competitionOf, type CompetitionRun } from "../game/competition-run";
import { contestStageOf } from "../game/contest-stage";
import { CompetitionScreen } from "./competition-screen";
import type { PlayContext } from "./play-context";
import { SharedDeviceLoader } from "./shared-device-loader";

/** A competition between its jumps: its board, or a screen for players who share the device. */
export function contestRoute(run: CompetitionRun, c: PlayContext): ReactElement {
  const stage = contestStageOf(run);
  const state = competitionOf(run);
  const focusId = c.returnFocus["contest"] ?? null;
  const onFocusReturned = () => c.focusReturned("contest");
  const leave = (returnId: string) => c.askLeave("contest", returnId);
  const again = () => c.contest.again(c.save.settings.pointsRule);
  const openSetup = (focus: "players" | "hills") => {
    c.dropResult(run);
    c.navigate({ kind: "contest-setup", competitionKind: "individual", focus });
  };
  if (stage === "result" || (stage === "hand-over" && !c.contest.tableOpen)) {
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
        onOpenTable={c.contest.openTable}
        onLeave={() => leave("hand-over-leave")}
        onAgain={again}
        onChangePlayers={() => openSetup("players")}
        onChangeHill={() => openSetup("hills")}
        onMenu={() => {
          c.dropResult(run);
          c.contest.leave();
        }}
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
      onAgain={again}
      onStandings={c.contest.standings}
      onMenu={() => leave("contest-leave")}
      onLeave={() => leave("contest-leave")}
      onClose={stage === "hand-over" ? c.contest.closeTable : undefined}
      focusOnEntry={c.navigated}
      halfMetres={c.save.settings.halfMetreDistances}
      focusId={focusId}
      onFocusReturned={onFocusReturned}
    />
  );
}
