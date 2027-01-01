import { useRef, useState } from "react";
import {
  currentJumper,
  type CompetitionKind,
  type CompetitionSettings,
  type Competitor,
  type JumpScore,
} from "../game/competition";
import { contestJumpHud } from "../game/competition-board";
import { cpuCompetitionJump, type CpuJumpOutcome } from "../game/competition-jump";
import { keptOf, runOfKept, type ContestPlace, type SavedContest } from "../game/contest-save";
import { cupLeaders, cupPhase } from "../game/cup";
import {
  competitionOf,
  roundJustEnded,
  startRun,
  withNextCompetition,
  withNextRound,
  withRivalSeed,
  withScore,
  withUnwatchedJumps,
  withoutLog,
  type CompetitionRun,
} from "../game/competition-run";
import { contestStageOf } from "../game/contest-stage";
import type { HillChoice } from "../game/hill-choice";
import type { Outfit } from "../game/outfit";
import { newSeed, startComputedJump } from "../game/training-session";
import type { PointsRule } from "../sim/jump-logic";
import { UI_TEXT } from "../text/ui-text";
import { chosenOf, competitorName, competitorOutfit, competitorRecordHolder, rivalsOf } from "./competition-names";
import { ownContests, type ContestRemoval } from "./contest-removal";
import { recordedInput, type ReplaySource } from "./jump-replay";
import type { ContestJump } from "./jump-screen";
import type { RecordWrite } from "./record-save";

type Show = (
  screen:
    | { kind: "menu" }
    | { kind: "contest"; hill: HillChoice }
    | { kind: "contest-jump"; hill: HillChoice }
    | { kind: "cup-standings"; teams: boolean }
    | { kind: "cup-end"; teams: boolean },
) => void;

/** A computer jumper's competition jump, played in the picture from the pilot's inputs. */
function cpuSource(outcome: CpuJumpOutcome, hudName: string, pointsRule: PointsRule): ReplaySource {
  const recording = { seed: 0, inputs: outcome.inputs, newRecord: false, pointsRule };
  return {
    start: (hill) => startComputedJump(hill, outcome.start, pointsRule),
    input: (logic) => recordedInput(recording, logic),
    newRecord: false,
    origin: "own",
    jumperName: hudName,
  };
}

/** A computer jumper's competition jump, worked out ahead of being watched; null for a player's turn. */
const computedOutcome = ({ hill, rivalSeed, settings, pointsRule }: CompetitionRun, competitor: Competitor) =>
  competitor.kind === "cpu" && rivalSeed !== null
    ? cpuCompetitionJump(hill, competitor.record, rivalSeed, settings.rivalLanding, pointsRule)
    : null;

/** The run after a jump: the jumper's score is in, and the computer jumpers who follow have jumped unwatched. */
const afterScore = (current: CompetitionRun, score: JumpScore): CompetitionRun =>
  withUnwatchedJumps(withScore(current, score), newSeed);

/** The jump screen of the next jumper of `current`, or null when nobody is left to jump. */
function jumpScreenOf(
  current: CompetitionRun,
  ownOutfit: Outfit,
  afterNext: (outcome: CpuJumpOutcome | null) => boolean,
  leave: () => void,
): ShownJump | null {
  const state = competitionOf(current);
  const index = currentJumper(state);
  const competitor = state.competitors[index ?? -1];
  if (index === null || competitor === undefined) return null;
  const rivals = rivalsOf(state);
  const chosen = chosenOf(current.settings);
  const hudName = UI_TEXT.competition.hudName(competitorName(competitor, rivals, chosen), state.round);
  const outcome = computedOutcome(current, competitor);
  return {
    key: `${current.cup.index}-${state.round}-${state.position}`,
    hill: current.hill,
    contest: {
      hudName,
      outfit: competitorOutfit(state, index, ownOutfit, chosen),
      leader: cupLeaders(current.cup).includes(index),
      cpu: outcome ? cpuSource(outcome, hudName, current.pointsRule) : null,
      onNext: () => afterNext(outcome),
      onLeave: leave,
      hud: contestJumpHud(state, index, current.hill.kPointM),
      holder: competitorRecordHolder(competitor, rivals, chosen),
      disqualification: state.disqualification,
      pointsRule: current.pointsRule,
    },
  };
}

/** The screen of the standings of a cup, or of its end; the title of the page tells a team cup apart. */
const cupScreen = <Kind extends "cup-standings" | "cup-end">(kind: Kind, run: CompetitionRun) => ({
  kind,
  teams: competitionOf(run).team !== undefined,
});

/** The jump being shown: its key for the screen, and what the jump screen needs of it. */
interface ShownJump {
  key: string;
  hill: HillChoice;
  contest: ContestJump;
}

/**
 * The competition being run, and the way through it: the board, the jumps (a computer jumper's only when
 * watched), the results. Each board, the player's finished jump, the cup standings and the end are handed to
 * `keep` under the kind of the competition, so it goes on after the page is closed; `drop` removes it once it is over
 * or ended.
 */
export function useCompetition(
  show: Show,
  ownOutfit: Outfit,
  keep: (kind: CompetitionKind, contest: SavedContest, onStored: (write: RecordWrite) => void) => void,
  drop: (removal: ContestRemoval) => void,
) {
  const [run, setRun] = useState<CompetitionRun | null>(null);
  const [jump, setJump] = useState<ShownJump | null>(null);
  /** The run after the jump on the screen, once the player's jump counts. */
  const playerNext = useRef<CompetitionRun | null>(null);

  /** What this window has put in the save, which tells its own competition from another window's. */
  const [own] = useState(ownContests);

  const put = (contest: SavedContest) => {
    keep(contest.settings.kind, contest, own.put(contest));
  };
  const store = (current: CompetitionRun, place: ContestPlace) => put(keptOf(current, place));
  const board = (next: CompetitionRun) => {
    setRun(next);
    setJump(null);
    store(next, "board");
    show({ kind: "contest", hill: next.hill });
  };
  const leave = () => {
    setRun(null);
    setJump(null);
    show({ kind: "menu" });
  };

  /** The competition is kept no longer: ended by the player, or over and its result seen. */
  const discard = () => {
    if (run) drop(own.remove(run.settings.kind));
  };

  /** Shows the jump of the next jumper: the player's, or a watched computer jumper's. */
  const jumpOf = (before: CompetitionRun) => {
    const current = withRivalSeed(before, newSeed);
    playerNext.current = null;
    const shown = jumpScreenOf(
      current,
      ownOutfit,
      (outcome) => {
        const next = outcome ? afterScore(current, outcome.score) : playerNext.current;
        if (next === null) return false;
        board(next);
        return true;
      },
      leave,
    );
    if (shown === null) return;
    setRun(current);
    // The state before this jump, with the computer jumps since the last board: leaving during the jump comes back
    // to it, so those jumps are not drawn again, nor is a watched one, whose seed is kept with it.
    store(current, "board");
    setJump(shown);
    show({ kind: "contest-jump", hill: current.hill });
  };

  const begin = (hills: readonly HillChoice[], settings: CompetitionSettings, pointsRule: PointsRule) => {
    const started = startRun(hills, settings, newSeed(), newSeed, pointsRule);
    if (started) board(started);
  };

  return {
    run,
    jump,
    /** Starts a competition on each of the hills, in this order: one hill is a single competition. */
    start: begin,
    /** New competitions with the same hills and settings, counting points by the rule chosen now, and a new draw. */
    again: (pointsRule: PointsRule) => {
      if (run) begin(run.hills, run.settings, pointsRule);
    },
    discard,
    /** Whether the kept competition is still the one this window put there. */
    owns: own.owns,
    /** After a competition of a cup: its standings, or the end screen after the last. */
    standings: () => {
      if (!run) return;
      // The final standings are kept as the end of the cup; a reload returns to its podium.
      store(run, cupPhase(run.cup) === "over" ? "end" : "standings");
      show(cupScreen("cup-standings", run));
    },
    end: () => {
      if (!run) return;
      store(run, "end");
      show(cupScreen("cup-end", run));
    },
    /** Goes on with a kept competition where it was left, on these hills; false when one of them is missing. */
    resume: (contest: SavedContest, hills: readonly HillChoice[]): boolean => {
      const resumed = runOfKept(contest, hills);
      if (resumed === null) return false;
      setRun(resumed);
      setJump(null);
      put(contest);
      if (contest.place === "standings") show(cupScreen("cup-standings", resumed));
      else if (contest.place === "end") show(cupScreen("cup-end", resumed));
      else show({ kind: "contest", hill: resumed.hill });
      return true;
    },
    /** From the cup standings: the board of the next competition. */
    nextCompetition: () => {
      if (run) board(withNextCompetition(run, newSeed(), newSeed));
    },
    /** The way on from the board or a hand over screen: the next round, or the next jump. */
    next: () => {
      if (!run || competitionOf(run).finished) return;
      if (roundJustEnded(run)) {
        const started = withUnwatchedJumps(withNextRound(run), newSeed);
        // The board shows what was jumped unwatched; a hand over screen comes before a jump that is handed over.
        const waits = started.log.length > 0 || roundJustEnded(started) || contestStageOf(started) === "hand-over";
        if (waits) board(started);
        else jumpOf(started);
        return;
      }
      jumpOf(withoutLog(run));
    },
    /** The player's jump counts: its run is kept at once, so leaving before going on loses nothing. */
    onPlayerResult: (result: JumpScore) => {
      if (run === null) return;
      playerNext.current = afterScore(run, result);
      store(playerNext.current, "board");
    },
    leave,
    /** To the menu, with the competition kept no longer. */
    finish: () => {
      discard();
      leave();
    },
  };
}
