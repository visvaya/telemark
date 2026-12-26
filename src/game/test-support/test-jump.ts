import type { HillChoice } from "../hill-choice";
import { startTrainingJump, type TrainingJump } from "../training-session";

/** A jump for tests that only need one: what else a jump starts with is set here, not in every test. */
export function startTestJump(hill: HillChoice, seed: number): TrainingJump {
  return startTrainingJump(hill, seed, "dsj2");
}
