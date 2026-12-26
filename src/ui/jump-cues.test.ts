import { describe, expect, it } from "vitest";
import type { SoundEngine } from "../audio/sound-engine";
import { ownCues } from "../audio/sound-mix";
import { OWN_HILLS } from "../game/hill-choice";
import { isJumpOver, presentationFrame } from "../game/training-session";
import { startTestJump } from "../game/test-support/test-jump";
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

/**
 * The names of the sounds of a jump, without the contacts of a fall: the bot sees the jump as it was before the chunk,
 * so with larger chunks it falls a little differently, with other contacts.
 */
const names = (s: Scenario, chunk: number) =>
  heardIn(s, chunk)
    .heard.map((entry) => entry.split(":")[1] ?? "")
    .filter((name) => name !== "crashContact")
    .toSorted((a, b) => a.localeCompare(b));

const wave = (frame: number) => ((frame * 7) % 11) - 5;

/**
 * Every sound the own set plays and every vibration of a whole jump, with the presentation frame it came in,
 * the way the jump screen plays them: the cues of each chunk of steps, then the record jingle.
 */
function heardIn(s: Scenario, chunk: number) {
  const hill = OWN_HILLS[s.hill];
  if (!hill) throw new Error("no hill");
  let jump = startTestJump(hill, s.seed);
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
    setVolume: () => undefined,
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

/** What the own sounds play and the phone vibrates for these jumps. */
const EXPECTED: readonly (readonly [string, Scenario, readonly string[], readonly string[]])[] = [
  [
    "a clean landing that beats the record",
    CLEAN,
    [
      "35:greenLight",
      "70:start",
      "320:push",
      "330:takeoff",
      "587:landing",
      "587:record",
      "589:secondTouch",
      "684:noteDropped",
      "698:noteCounted",
      "738:noteCounted",
      "748:noteDropped",
      "765:noteCounted",
      "815:closing",
    ],
    ["70:start", "330:takeoff", "587:landing"],
  ],
  [
    "a fall",
    FALL,
    [
      "35:greenLight",
      "70:start",
      "319:push",
      "329:takeoff",
      "565:crash",
      "630:noteDropped",
      "638:crashContact",
      "668:noteDropped",
      "677:crashContact",
      "714:crashContact",
      "715:noteCounted",
      "738:noteCounted",
      "741:noteCounted",
      "750:crashContact",
      "791:closing",
      "805:crashContact",
      "864:crashContact",
      "934:crashContact",
    ],
    ["70:start", "329:takeoff", "565:crash"],
  ],
  [
    "a jump that times out at the gate",
    TIMED_OUT,
    [
      "35:greenLight",
      ...[420, 490, 560, 630, 700, 770, 840].map((frame) => `${frame}:greenFlash`),
      ...[910, 980, 1050].flatMap((frame) => [`${frame}:greenFlash`, `${frame + 8}:greenFlashAgain`]),
      "1085:disqualified",
    ],
    [],
  ],
  [
    "a touchdown before the takeoff edge",
    EARLY,
    [
      "35:greenLight",
      "70:start",
      "91:push",
      "100:takeoff",
      "152:crash",
      "172:disqualified",
      "210:crashContact",
      "298:crashContact",
      "403:crashContact",
      "472:crashContact",
    ],
    ["70:start", "100:takeoff", "152:crash"],
  ],
  [
    "a fall of a jumper who leans",
    LEANING,
    [
      "35:greenLight",
      "70:start",
      "266:push",
      "278:takeoff",
      "413:crash",
      "501:crashContact",
      "503:noteCounted",
      "516:noteCounted",
      "532:noteDropped",
      "542:noteDropped",
      "556:crashContact",
      "559:noteCounted",
      "609:closing",
      "609:crashContact",
      "650:crashContact",
      "693:crashContact",
      "745:crashContact",
      "777:crashContact",
      "794:crashContact",
      "801:crashContact",
    ],
    ["70:start", "278:takeoff", "413:crash"],
  ],
  [
    "a jump without a press at the takeoff",
    NO_PRESS,
    [
      "35:greenLight",
      "70:start",
      "329:takeoff",
      "396:crash",
      "474:noteCounted",
      "477:noteCounted",
      "530:crashContact",
      "535:noteCounted",
      "554:noteDropped",
      "558:noteDropped",
      "608:closing",
      "611:crashContact",
      "674:crashContact",
      "739:crashContact",
      "792:crashContact",
      "831:crashContact",
    ],
    ["70:start", "329:takeoff", "396:crash"],
  ],
];

describe("the sounds and vibrations of whole jumps", () => {
  for (const [name, scenario, heard, vibrations] of EXPECTED) {
    it(`are as listed for ${name}`, () => {
      expect(heardIn(scenario, 1)).toEqual({ heard, vibrations });
    });
  }

  it("tell the second touch of a telemark once, on every hill", () => {
    const touches = OWN_HILLS.flatMap((_, hill) =>
      [2, 3, 4].map((seed) => names({ ...CLEAN, hill, seed }, 1).filter((n) => n === "landing" || n === "secondTouch")),
    );
    expect(touches.filter((t) => t.includes("secondTouch")).length).toBeGreaterThan(0);
    for (const t of touches) expect([[], ["landing"], ["landing", "secondTouch"]]).toContainEqual(t);
  });

  it("come in the same number whatever the chunk of frames a picture frame takes", () => {
    for (const [, scenario] of EXPECTED) expect(names(scenario, 4)).toEqual(names(scenario, 1));
  });
});
