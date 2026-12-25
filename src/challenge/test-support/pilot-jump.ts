import { BorlandRandom } from "../../sim/borland-random";
import { pilotView } from "../../sim/cpu-jump";
import { cpuPilotInput, drawCpuForm, drawCpuTalents, setupCpuPilot } from "../../sim/cpu-pilot";
import { START_MIN_FRAME, type FrameInput } from "../../sim/jump-logic";
import { stepFrame } from "../../sim/jump-sim";
import { FRAME_DT_S } from "../../sim/physics-constants";
import { challengeHill, startChallengeJump } from "../jump-check";

const IDLE: FrameInput = { left: false, right: false, dy: 0 };
const MAX_FRAMES = 6000;

/**
 * The input of a whole jump in the challenge's conditions, up to its score: the start press in the first frame that
 * takes one, then the computer pilot of `level` (4 is the best), so different pilot seeds give different jumps.
 */
export function pilotJump(hillId: string, seed: number, pilotSeed: number, level = 4) {
  const hill = challengeHill(hillId);
  if (hill === null) throw new Error(`no hill ${hillId}`);
  const { setup, state: start } = startChallengeJump(hill, seed);
  const rng = new BorlandRandom(pilotSeed);
  let pilot = setupCpuPilot({ ...drawCpuTalents(level, rng), ...drawCpuForm(rng) }, hill.kPointM, hill.profile, rng);
  let state = start;
  const inputs: FrameInput[] = [];
  while (!state.logic.finished && inputs.length < MAX_FRAMES) {
    state = stepFrame(state, setup, (frame, at) => {
      const out = cpuPilotInput(
        pilot,
        pilotView(frame, at),
        hill.profile,
        FRAME_DT_S,
        new BorlandRandom(at.randomSeed),
      );
      pilot = out.pilot;
      const input = frame < START_MIN_FRAME ? IDLE : frame === START_MIN_FRAME ? { ...IDLE, left: true } : out.input;
      inputs.push(input);
      return input;
    });
  }
  return { inputs, logic: state.logic };
}
