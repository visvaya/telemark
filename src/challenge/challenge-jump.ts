import { holdTrainingJump, stepTrainingJump, type TrainingJump } from "../game/training-session";
import { START_MIN_FRAME, type FrameInput, type JumpLogicState } from "../sim/jump-logic";
import { waitsOnGate } from "./jump-check";

const IDLE: FrameInput = { left: false, right: false, dy: 0 };

/** What a challenge jump makes of the hands: nothing before the gate opens. */
export const challengeInput = (logic: Pick<JumpLogicState, "frame">, input: FrameInput): FrameInput =>
  logic.frame + 1 < START_MIN_FRAME ? IDLE : input;

/** The challenge jump one frame later: on the gate the simulation stands still until the start press. */
export const stepChallengeJump = (jump: TrainingJump, input: FrameInput): TrainingJump =>
  waitsOnGate(jump, input) ? holdTrainingJump(jump) : stepTrainingJump(jump, input);
