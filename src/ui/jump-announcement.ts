import { countedPoints, type DisqualificationRule } from "../game/competition";
import { disqualificationCause } from "../game/training-session";
import type { JumpLogicState, PointsRule } from "../sim/jump-logic";
import type { ControlScheme } from "../render/jump-view";
import { UI_TEXT } from "../text/ui-text";
import type { ReplayOrigin } from "./jump-replay";
import { formatDecimal, formatDistance, formatPoints } from "./number-text";

const T = () => UI_TEXT.announcement;

type Touchdown = Pick<JumpLogicState, "distanceM" | "fallType" | "phase">;
type ScoredJump = Pick<JumpLogicState, "distanceM" | "fallType" | "phase" | "points" | "judges">;

interface ResultContext {
  /** How the jump counted its points. */
  pointsRule: PointsRule;
  newRecord: boolean;
  /** How the game is played: it decides what starts the next jump. */
  controls: ControlScheme;
  /** A competition jump: a press goes on to the next jumper rather than jumping again. */
  contest?: boolean;
  /** Whether the single-letter keys act; with the mouse steering they are named only if they do (default: they do). */
  letterShortcuts?: boolean;
  /** The competition's scoring rule, when this is a competition jump. */
  disqualification?: DisqualificationRule;
}

/** A jump without a distance is a disqualification: the start time ran out, or the jumper never left the inrun. */
function outcome(jump: Touchdown): string {
  if (jump.distanceM === 0) return T().disqualified(UI_TEXT.disqualificationReasons[disqualificationCause(jump)]);
  const distance = T().distance(formatDistance(jump.distanceM, false));
  return jump.fallType === 0 ? T().landing(distance) : T().fall(distance);
}

/** The outcome as a sentence of its own. */
const outcomeSaid = (jump: Touchdown): string => `${outcome(jump)}${UI_TEXT.punctuation.sentenceEnd}`;

/** Said in the frame the jump is scored, while the jumper is still moving; a new record is known by then. */
export function touchdownAnnouncement(jump: Touchdown, newRecord = false): string {
  return newRecord ? [outcomeSaid(jump), T().record].join(UI_TEXT.punctuation.sentenceGap) : outcomeSaid(jump);
}

/** The outcome again, the five notes, the points and a new record. */
function resultParts(
  jump: ScoredJump,
  newRecord: boolean,
  pointsRule: PointsRule,
  disqualification?: DisqualificationRule,
): string[] {
  const notes = jump.judges.map((judge) => formatDecimal(judge.note, 1)).join(UI_TEXT.punctuation.notes);
  const points = disqualification === undefined ? jump.points : countedPoints(jump, disqualification);
  return [
    outcomeSaid(jump),
    ...(jump.distanceM === 0 ? [] : [T().notes(notes)]),
    T().points(formatPoints(points, pointsRule)),
    ...(newRecord ? [T().record] : []),
  ];
}

/** Said once the jumper has stopped: the result, and how to jump again. */
export function resultAnnouncement(jump: ScoredJump, context: ResultContext): string {
  const { controls } = context;
  const lettersNamed = controls !== "mouse" || context.letterShortcuts !== false;
  // The whole screen is tapped as with a tilted phone.
  const spoken = controls === "screen" ? "tilt" : controls;
  // Without the letter keys the mouse is told what a touch screen is: the menu watches and keeps the jump.
  const ready = T().replayReady[lettersNamed ? spoken : "touch"];
  const next =
    context.contest === true ? T().contestNext[spoken] : T().nextJump[lettersNamed ? spoken : "mouseWithoutLetters"];
  const result = resultParts(jump, context.newRecord, context.pointsRule, context.disqualification);
  const parts = [...result, ready, next];
  return parts.join(UI_TEXT.punctuation.sentenceGap);
}

/** Said once a replay is over: the result as the jump had it, and what a press of the picture does now. */
export function replayOverAnnouncement(
  jump: ScoredJump,
  newRecord: boolean,
  origin: ReplayOrigin | "contest",
  pointsRule: PointsRule,
  disqualification?: DisqualificationRule,
): string {
  return [
    ...resultParts(jump, newRecord, pointsRule, disqualification),
    origin === "contest" ? T().contestOver : T().replayOver[origin],
  ].join(UI_TEXT.punctuation.sentenceGap);
}
