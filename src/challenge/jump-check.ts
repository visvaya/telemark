import { hillChoiceOf, type HillChoice } from "../game/hill-choice";
import { startTrainingJump, stepTrainingJump, type TrainingJump } from "../game/training-session";
import { OWN_HILL_SPECS } from "../hills/own-hills";
import { START_MIN_FRAME, type FrameInput } from "../sim/jump-logic";
import { decodeInputs } from "../storage/input-codec";

/** More frames than a jump needs from the start to its score. */
const MAX_JUMP_FRAMES = 6000;
/** The longest text of a jump's input that is read; a jump leaned with the mouse all the way takes a few thousand. */
export const MAX_INPUTS_CHARS = 16_000;

interface CheckedJump {
  distanceM: number;
  points: number;
  fell: boolean;
  /** Simulation frames up to the score, at 1/70 s each. */
  frames: number;
}

export type JumpCheck = { ok: true; jump: CheckedJump } | { ok: false; error: "badInputs" };

const BAD: JumpCheck = { ok: false, error: "badInputs" };

export function challengeHill(hillId: string): HillChoice | null {
  const spec = OWN_HILL_SPECS.find((hill) => hill.id === hillId);
  return spec === undefined ? null : hillChoiceOf(spec);
}

/** @internal Exported for tests and tools; the game does not import it. */
export const startChallengeJump = (hill: HillChoice, seed: number): TrainingJump =>
  startTrainingJump(hill, seed, "centimetre");

const isIdle = (input: FrameInput): boolean => !input.left && !input.right && input.dy === 0;

/** The frame that the next step of a jump makes. */
const nextFrame = (jump: TrainingJump): number => jump.state.logic.frame + 1;

/**
 * Whether the jumper waits on the gate for the start press. The simulation stands still meanwhile, so the wind a
 * player meets does not depend on how long they wait.
 * @internal Exported for tests and tools; the game does not import it.
 */
export const waitsOnGate = (jump: TrainingJump, input: FrameInput): boolean =>
  nextFrame(jump) === START_MIN_FRAME && !input.left;

/** Whether the next step may have this input: none before the gate opens, and then the start press at once. */
const isAllowed = (jump: TrainingJump, input: FrameInput): boolean =>
  nextFrame(jump) < START_MIN_FRAME ? isIdle(input) : !waitsOnGate(jump, input);

/** The jump that the input makes, computed from the start; an error for input no jump of the challenge can have. */
export function checkJump(hill: HillChoice, seed: number, inputsText: string): JumpCheck {
  const inputs = inputsText.length > MAX_INPUTS_CHARS ? null : decodeInputs(inputsText);
  if (inputs === null || inputs.length > MAX_JUMP_FRAMES) return BAD;
  let jump = startChallengeJump(hill, seed);
  for (const [i, input] of inputs.entries()) {
    if (!isAllowed(jump, input)) return BAD;
    jump = stepTrainingJump(jump, input);
    const { finished, distanceM, points, fallType, frame } = jump.state.logic;
    if (!finished) continue;
    // Input after the score would only take room in the database.
    if (i !== inputs.length - 1) return BAD;
    return { ok: true, jump: { distanceM, points, fell: fallType !== 0, frames: frame } };
  }
  return BAD;
}
