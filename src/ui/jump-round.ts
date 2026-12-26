import { jumpSoundEvents, jumpSoundLoop, type JumpSoundFrame } from "../audio/jump-sound-events";
import { isJumpOver, presentationFrame, stepTrainingJump, type TrainingJump } from "../game/training-session";
import type { FrameInput, JumpLogicState } from "../sim/jump-logic";
import { beatsRecord, type HillRecord } from "../storage/save-data";

export interface JumpResult {
  distanceM: number;
  points: number;
  fell: boolean;
}

export interface JumpSteps {
  jump: TrainingJump;
  /** Whether the left button was down before the frames or in any of them: a click shorter than a frame counts. */
  leftDown: boolean;
  /** What each of the frames gives to be felt and heard, in order. */
  frames: readonly JumpSoundFrame[];
  /** The inputs of the frames the simulation ran, in order: with the seed they make the jump again. */
  taken: readonly FrameInput[];
  /**
   * Set when one of the frames was the touchdown, where the jump is scored. Whether it fell is settled in the
   * same frame and never changes after, so the verdict on the record holds from here on.
   */
  touchdown: { newRecord: boolean } | null;
}

interface StepRequest {
  steps: number;
  /** Whether the left button is held as the frames begin. */
  leftHeld: boolean;
  /** The hill record from before this jump. */
  record: HillRecord | undefined;
  /** How a frame of this jump is made: as a training jump's unless it says otherwise. */
  step?: (jump: TrainingJump, input: FrameInput) => TrainingJump;
}

/**
 * The jump `steps` simulation frames later, with what happened on the way. `takeFrame` gives the input of each
 * frame, from the state the jump's logic is in before it: the player's hands, or a recording of them.
 */
export function stepJump(
  start: TrainingJump,
  { steps, leftHeld, record, step = stepTrainingJump }: StepRequest,
  takeFrame: (logic: JumpLogicState) => FrameInput,
): JumpSteps {
  let jump = start;
  let leftDown = leftHeld;
  let touchdown: JumpSteps["touchdown"] = null;
  const frames: JumpSoundFrame[] = [];
  const taken: FrameInput[] = [];
  for (let i = 0; i < steps; i++) {
    const prev = jump.state;
    const input = takeFrame(prev.logic);
    leftDown ||= input.left;
    const over = isJumpOver(jump);
    jump = step(jump, input);
    // A held simulation makes no frame: nothing to record, hear or feel.
    if (!over && jump.state === prev) continue;
    // Once the jumper stands still the simulation takes no more input.
    if (!over) taken.push(input);
    if (!prev.logic.finished && jump.state.logic.finished) {
      const L = jump.state.logic;
      touchdown = { newRecord: beatsRecord({ distanceM: L.distanceM, fell: L.fallType !== 0 }, record) };
    }
    const frame = presentationFrame(jump);
    frames.push({ frame, events: jumpSoundEvents(prev, jump.state, frame), loop: jumpSoundLoop(prev, jump.state) });
  }
  return { jump, leftDown, frames, taken, touchdown };
}

/** The result of a jump that is over, as the hill records keep it. */
export function jumpResult(jump: TrainingJump): JumpResult {
  const L = jump.state.logic;
  return { distanceM: L.distanceM, points: L.points, fell: L.fallType !== 0 };
}
