import { describe, expect, it } from "vitest";
import { CHALLENGE_REVISION } from "../challenge/challenge-rules";
import { startChallengeJump } from "../challenge/jump-check";
import { OWN_HILLS } from "../game/hill-choice";
import { stepTrainingJump } from "../game/training-session";
import { encodeInputs } from "../storage/input-codec";
import { challengeReplay } from "./challenge-replay";

const IDLE = { left: false, right: false, dy: 0 };
const PRESS = { left: true, right: false, dy: 0 };
const INPUTS = [...Array.from({ length: 64 }, () => IDLE), PRESS, ...Array.from({ length: 40 }, () => IDLE)];

function stored() {
  const [hill] = OWN_HILLS;
  if (!hill) throw new Error("no hill");
  return {
    hill,
    replay: { hillId: hill.id, seed: 991, inputs: encodeInputs(INPUTS), revision: CHALLENGE_REVISION, name: " Ola " },
  };
}

describe("the replay of a jump of the challenge", () => {
  it("plays the jump from its seed and inputs, on its hill and under its name", () => {
    const { hill, replay } = stored();
    const watched = challengeReplay(replay, OWN_HILLS);
    expect(watched?.hill).toBe(hill);
    expect(watched?.replay.origin).toBe("original");
    expect(watched?.replay.jumperName).toBe("Ola");
    let played = watched?.replay.start(hill);
    let made = startChallengeJump(hill, replay.seed);
    for (const input of INPUTS) {
      if (played) played = stepTrainingJump(played, watched?.replay.input(played.state.logic) ?? IDLE);
      made = stepTrainingJump(made, input);
    }
    expect(played?.state).toEqual(made.state);
  });

  it.each([
    ["of another revision of the game", { revision: CHALLENGE_REVISION + 1 }],
    ["on a hill this game does not have", { hillId: "own-none" }],
    ["whose input cannot be read", { inputs: "!" }],
  ])("is none for a jump %s, which would not play true", (_case, change) => {
    expect(challengeReplay({ ...stored().replay, ...change }, OWN_HILLS)).toBeNull();
  });
});
