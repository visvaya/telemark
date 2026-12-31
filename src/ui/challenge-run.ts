import { challengeInput, stepChallengeJump } from "../challenge/challenge-jump";
import { CHALLENGE } from "../challenge/challenge-rules";
import { startChallengeJump } from "../challenge/jump-check";
import type { HillChoice } from "../game/hill-choice";
import {
  holdTrainingJump,
  newSeed,
  startTrainingJump,
  stepTrainingJump,
  type TrainingJump,
} from "../game/training-session";
import { START_MIN_FRAME, type FrameInput, type JumpLogicState, type PointsRule } from "../sim/jump-logic";
import { jumpResult, type JumpResult } from "./jump-round";

/** What a jump with hooks of its own tells the screen: the daily challenge, a room. */
export interface JumpHooks {
  /** The seed the server gave for the attempt. */
  seed: number;
  nowMs: () => number;
  /** Past this time the jumper stays on the gate, as the server would refuse the jump. */
  lastStartMs: number;
  /** Told once that the time is over for a jumper still on the gate: nothing of the attempt is used. */
  onLapsed: () => void;
  /** The jump costs its attempt from now on; told once. */
  onUsed: () => void;
  /** The jump is scored: with the seed, the input of its frames makes it again. */
  onScored: (result: JumpResult, inputs: readonly FrameInput[]) => void;
  /** Told once in the step that leaves the gate. */
  onLeftGate?: () => void;
}

/** How the run of the player's jumps makes and steps them. */
export interface JumpKind {
  start: (pointsRule: PointsRule) => TrainingJump;
  /** What the jump takes of the hands in its next frame. */
  input: (logic: JumpLogicState, input: FrameInput) => FrameInput;
  step: (jump: TrainingJump, input: FrameInput) => TrainingJump;
  /** Told of the touchdown, with the input of the jump up to it. */
  scored: (jump: TrainingJump, inputs: readonly FrameInput[]) => void;
}

const TRAINING = (hill: HillChoice): JumpKind => ({
  start: (pointsRule) => startTrainingJump(hill, newSeed(), pointsRule),
  input: (_logic, input) => input,
  step: stepTrainingJump,
  scored: () => undefined,
});

/** A jump of the challenge: from the server's seed, waiting on the gate, watched for when its attempt is used. */
function challengeKind(hill: HillChoice, hooks: () => JumpHooks): JumpKind {
  let framesPastEdge = 0;
  let used = false;
  let lapsed = false;
  let leftGate = false;
  /** The frames simulated, and how many of them there were when the jump was scored. */
  let framesSimulated = 0;
  let framesToScore = 0;
  return {
    start: () => startChallengeJump(hill, hooks().seed),
    input: challengeInput,
    step(jump, input) {
      if (jump.state.logic.frame + 1 === START_MIN_FRAME && hooks().nowMs() > hooks().lastStartMs) {
        if (!lapsed) hooks().onLapsed();
        lapsed = true;
        return holdTrainingJump(jump);
      }
      const next = stepChallengeJump(jump, input);
      if (!leftGate && jump.state.logic.frame < START_MIN_FRAME && next.state.logic.frame >= START_MIN_FRAME) {
        leftGate = true;
        hooks().onLeftGate?.();
      }
      if (next.state !== jump.state) {
        framesSimulated++;
        if (next.state.jumper.xM > hill.profile.takeoffXM) framesPastEdge++;
        if (next.state.logic.finished && !jump.state.logic.finished) framesToScore = framesSimulated;
      }
      // A jump that ends before the edge costs its attempt too.
      if (!used && (framesPastEdge >= CHALLENGE.COUNTS_FROM_FRAME_PAST_EDGE || next.state.logic.finished)) {
        used = true;
        hooks().onUsed();
      }
      return next;
    },
    // The server takes no input past the frame of the score.
    scored: (jump, inputs) => hooks().onScored(jumpResult(jump), inputs.slice(0, framesToScore)),
  };
}

/** The kind of jump the screen asks for: a challenge jump while it gives the hooks of one, training otherwise. */
export function jumpKind(hill: HillChoice, challenge: () => JumpHooks | null): JumpKind {
  const given = challenge();
  return given === null ? TRAINING(hill) : challengeKind(hill, () => challenge() ?? given);
}
