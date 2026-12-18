import { describe, expect, it } from "vitest";
import type { SoundEngine } from "../audio/sound-engine";
import { ownCues } from "../audio/sound-mix";
import { OWN_HILLS } from "../game/hill-choice";
import { isJumpOver, presentationFrame, startTrainingJump } from "../game/training-session";
import { makeBot } from "../sim/test-support/synthetic";
import { stepJump } from "./jump-round";
import { createJumpSounds } from "./jump-sounds";

interface Scenario {
  hill: number;
  seed: number;
  startFrame: number;
  takeoffLeadM: number;
  landingHeightM: number | null;
  wave: boolean;
}

const names = (s: Scenario, chunk: number) =>
  heardIn(s, chunk)
    .heard.map((entry) => entry.split(":")[1] ?? "")
    .toSorted((a, b) => a.localeCompare(b));

const wave = (frame: number) => ((frame * 7) % 11) - 5;

/**
 * Every sound the own set plays and every vibration of a whole jump, with the presentation frame it came in,
 * the way the jump screen plays them: the cues of each chunk of steps, then the record jingle.
 */
function heardIn(s: Scenario, chunk: number) {
  const hill = OWN_HILLS[s.hill];
  if (!hill) throw new Error("no hill");
  let jump = startTrainingJump(hill, s.seed);
  const bot = makeBot(
    hill.profile,
    {
      startFrame: s.startFrame,
      takeoffLeadM: s.takeoffLeadM,
      landingHeightM: s.landingHeightM,
      leanPattern: s.wave ? wave : () => 0,
    },
    () => jump.state,
  );
  const heard: string[] = [];
  const vibrations: string[] = [];
  let clock = 0;
  const engine: SoundEngine = {
    prepare: () => undefined,
    unlock: () => undefined,
    setEnabled: () => undefined,
    setHidden: () => undefined,
    update: () => undefined,
    play: (cue) => void heard.push(`${clock}:${cue}`),
    dispose: () => undefined,
    output: () => null,
  };
  const sounds = createJumpSounds(
    () => engine,
    () => null,
  );
  let newRecord = false;
  // The notes are up within 180 frames of the end of the jump and the closing sound 50 later.
  while (!(isJumpOver(jump) && jump.framesAfterEnd >= 300)) {
    const stepped = stepJump(jump, { steps: chunk, leftHeld: false, record: undefined }, (logic) =>
      bot(logic.frame + 1),
    );
    jump = stepped.jump;
    clock = presentationFrame(jump);
    sounds.step(stepped.frames);
    for (const { buzz } of ownCues(stepped.frames.flatMap((f) => f.events))) {
      if (buzz !== null) vibrations.push(`${clock}:${buzz}`);
    }
    newRecord ||= stepped.touchdown?.newRecord === true;
    sounds.play(jump.state, newRecord, null);
  }
  return { heard, vibrations };
}

const CLEAN: Scenario = { hill: 0, seed: 3, startFrame: 70, takeoffLeadM: 3, landingHeightM: 2, wave: false };
const FALL: Scenario = { ...CLEAN, seed: 1, landingHeightM: null };
const TIMED_OUT: Scenario = { ...CLEAN, hill: 2, seed: 2, startFrame: -1 };
// Both buttons far before the edge: the touchdown comes before the takeoff edge and the jump has no distance.
const EARLY: Scenario = { ...CLEAN, hill: 4, seed: 1, takeoffLeadM: 200 };
// No press at the takeoff: the jump goes off the edge in the crouch and lands in a step that moves phase 3 to 11.
const NO_PRESS: Scenario = { ...CLEAN, seed: 1, takeoffLeadM: -1e9 };
const LEANING: Scenario = { ...CLEAN, hill: 1, seed: 2, landingHeightM: 2.5, wave: true };

/** What the own sounds played and the phone vibrated for these jumps before the moments came from one module. */
const BEFORE: readonly (readonly [string, Scenario, readonly string[], readonly string[]])[] = [
  [
    "a clean landing that beats the record",
    CLEAN,
    [
      "70:start",
      "320:push",
      "330:takeoff",
      "587:landing",
      "587:record",
      "684:noteDropped",
      "698:noteCounted",
      "738:noteCounted",
      "748:noteDropped",
      "765:noteCounted",
    ],
    ["70:start", "330:takeoff", "587:landing"],
  ],
  [
    "a fall",
    FALL,
    [
      "70:start",
      "319:push",
      "329:takeoff",
      "565:crash",
      "630:noteDropped",
      "668:noteDropped",
      "715:noteCounted",
      "738:noteCounted",
      "741:noteCounted",
    ],
    ["70:start", "329:takeoff", "565:crash"],
  ],
  [
    "a jump that times out at the gate",
    TIMED_OUT,
    [
      ...[420, 490, 560, 630, 700, 770, 840].map((frame) => `${frame}:greenFlash`),
      ...[910, 980, 1050].flatMap((frame) => [`${frame}:greenFlash`, `${frame + 8}:greenFlashAgain`]),
      "1085:disqualified",
    ],
    [],
  ],
  [
    "a touchdown before the takeoff edge",
    EARLY,
    ["70:start", "91:push", "100:takeoff", "152:crash"],
    ["70:start", "100:takeoff", "152:crash"],
  ],
  [
    "a fall of a jumper who leans",
    LEANING,
    [
      "70:start",
      "266:push",
      "278:takeoff",
      "413:crash",
      "503:noteCounted",
      "516:noteCounted",
      "532:noteDropped",
      "542:noteDropped",
      "559:noteCounted",
    ],
    ["70:start", "278:takeoff", "413:crash"],
  ],
  [
    "a jump without a press at the takeoff",
    NO_PRESS,
    [
      "70:start",
      "329:takeoff",
      "396:crash",
      "474:noteCounted",
      "477:noteCounted",
      "535:noteCounted",
      "554:noteDropped",
      "558:noteDropped",
    ],
    ["70:start", "329:takeoff", "396:crash"],
  ],
];

describe("the sounds and vibrations of whole jumps", () => {
  for (const [name, scenario, heard, vibrations] of BEFORE) {
    it(`are the same as before for ${name}`, () => {
      expect(heardIn(scenario, 1)).toEqual({ heard, vibrations });
    });
  }

  it("come in the same number whatever the chunk of frames a picture frame takes", () => {
    for (const [, scenario] of BEFORE) expect(names(scenario, 4)).toEqual(names(scenario, 1));
  });
});
