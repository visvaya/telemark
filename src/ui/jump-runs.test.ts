import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SoundEngine } from "../audio/sound-engine";
import { challengeHill, checkJump } from "../challenge/jump-check";
import { OWN_HILLS } from "../game/hill-choice";
import { createPlayerInput, type PlayerInput } from "../game/player-input";
import type { Scenery } from "../render/jump-view";
import { PHASE, type FrameInput } from "../sim/jump-logic";
import { makeBot } from "../sim/test-support/synthetic";
import { encodeInputs } from "../storage/input-codec";
import { DEFAULT_SETTINGS, type HillRecord } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import type { ChallengeHooks } from "./challenge-run";
import { recordingSource, type ReplaySource, type ReplayView } from "./jump-replay";
import type { JumpResult } from "./jump-round";
import { createRunSwitch, type RunContext } from "./jump-runs";
import { createJumpSounds } from "./jump-sounds";

const felt = vi.hoisted(() => [] as string[]);
vi.mock("../game/haptics", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, vibrate: (event: string) => felt.push(event) };
});

/**
 * The seeds of the jumps: `fixed` for every jump, or else the next of a sequence that starts again in each test.
 * Random seeds made the scripted hands fail about once in 130 jumps: an early fall ended the jump before the landing
 * press, which then started another jump.
 */
const FIRST_SEED = 1;
const seeds = vi.hoisted(() => ({ fixed: null as number | null, next: 0 }));
vi.mock("../game/training-session", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, newSeed: () => seeds.fixed ?? seeds.next++ };
});
beforeEach(() => {
  seeds.next = FIRST_SEED;
});

const hill = OWN_HILLS[0];
const MAX_FRAMES = 4000;

/** Hands on a script by simulation frame: the press from the gate, then both buttons for the landing. */
const handsAt = (frame: number): FrameInput => ({
  left: frame === 70 || (frame > 500 && frame < 520),
  right: frame > 500 && frame < 520,
  dy: 0,
});

const noop = () => undefined;

/** The player's input as the runs read it, following the script frame by frame. */
function scriptedInput(hands: (frame: number) => FrameInput = handsAt): PlayerInput {
  let frame = 0;
  return {
    get left() {
      return false;
    },
    get right() {
      return false;
    },
    setButton: noop,
    setButtons: noop,
    setLeftTouchLeansOnly: noop,
    letGo: noop,
    setRightTouchIsBothButtons: noop,
    setFinger: noop,
    countFinger: noop,
    leans: () => false,
    setInFlight: noop,
    release: noop,
    addMotion: noop,
    setLeanKeys: noop,
    takeFrame: () => hands(++frame),
    reset: () => {
      frame = 0;
    },
  };
}

interface SetUp {
  bot?: boolean;
  touch?: boolean;
  /** Hands of finger steering on the whole screen rather than on the zones. */
  wholeScreen?: boolean;
  /** Finger steering's fingers on a phone that is tilted to lean. */
  tilt?: boolean;
  /** Hands that take the place of the ones above. */
  player?: PlayerInput;
  /** A jump of the daily challenge. */
  challenge?: ChallengeHooks | null;
}

/** The bot of the pixel tests' telemark landing. */
const BOT = { startFrame: 70, takeoffLeadM: 3, landingHeightM: 2, leanPattern: () => 0 };

/**
 * The runs on the hill with their context. With `bot` the hands follow the jump as a player's do: they take off and
 * land (src/sim/test-support/synthetic.ts); with `touch` they are the touch zones of finger steering, pressed by the
 * test; otherwise they keep to `handsAt`.
 */
function setUp({
  bot = false,
  touch = false,
  wholeScreen = false,
  tilt = false,
  player,
  challenge = null,
}: SetUp = {}) {
  /** Set by `freeze`: the screen renders no more, so the live view stays as it was (React applies later). */
  let stale = false;
  if (!hill) throw new Error("no hill");
  const finished: JumpResult[] = [];
  const heard: string[] = [];
  const played: string[] = [];
  let replay: ReplayView | null = null;
  let available = false;
  let menuOpened = 0;
  let mouseReleased = 0;
  const engine: SoundEngine = {
    prepare: noop,
    unlock: noop,
    setVolume: noop,
    setHidden: noop,
    update: noop,
    play: (cue) => {
      played.push(cue);
    },
    dispose: noop,
    output: () => null,
  };
  const context: RunContext = {
    live: {
      onFinished: (result) => finished.push(result),
      record: undefined,
      recordSave: "saved",
      settings: { ...DEFAULT_SETTINGS, vibration: true },
      controls: touch ? (tilt ? "tilt" : wholeScreen ? "screen" : "touch") : "mouse",
      scenery: { lighting: "day", snowfall: false, fog: false },
      sceneryChosen: false,
      replay: null,
      ghost: null,
      contestNext: null,
      jumperName: null,
      contestCpu: false,
      contestHud: null,
      contestDisqualification: null,
      contestLeader: false,
      challenge,
    },
    inputRef: {
      current:
        player ??
        (touch
          ? createPlayerInput()
          : bot
            ? scriptedInput(makeBot(hill.profile, BOT, () => runs.current().now().jump.state))
            : scriptedInput()),
    },
    resetHands: () => context.inputRef.current.letGo(),
    announce: (text) => heard.push(text),
    onReplayAvailable: (value) => {
      available = value;
    },
    openMenu: () => {
      menuOpened++;
    },
    onReplayChange: (next) => {
      // As React applies a function: from the view as it is now.
      replay = typeof next === "function" ? next(replay) : next;
      if (!stale) context.live = { ...context.live, replay };
    },
  };
  const runs = createRunSwitch(
    hill,
    () => context,
    createJumpSounds(
      () => engine,
      () => null,
    ),
    () => {
      mouseReleased++;
    },
  );
  /** Plays the run to its end, `steps` frames at a time (one for the bot, which reads the state frame by frame). */
  const playOut = (steps = 2) => {
    for (let f = 0; f < (MAX_FRAMES * 2) / steps; f++) {
      const run = runs.current();
      run.step(steps);
      if (run.settle(false).over) return run.now().jump;
    }
    throw new Error("the jump never ended");
  };
  return {
    runs,
    input: () => context.inputRef.current,
    finished,
    heard,
    played,
    playOut,
    available: () => available,
    replay: () => replay,
    menuOpened: () => menuOpened,
    mouseReleased: () => mouseReleased,
    freeze: () => {
      stale = true;
    },
    /** The look of the visit, and whether the player chose it in this visit. */
    setScenery: (scenery: Scenery, sceneryChosen: boolean) => {
      context.live = { ...context.live, scenery, sceneryChosen };
    },
    /** The replay is a computer jumper's competition jump. */
    setContestCpu: () => {
      context.live = { ...context.live, contestCpu: true };
    },
    /** A competition jump: what moves on to the next jumper. */
    setContestNext: (contestNext: () => void) => {
      context.live = { ...context.live, contestNext };
    },
    /** The hill's record as the save holds it before the jump. */
    setRecord: (record: HillRecord) => {
      context.live = { ...context.live, record };
    },
    /** The ghost the screen hands the loop: the replay of the hill's record, or none. */
    setGhost: (ghost: ReplaySource | null) => {
      context.live = { ...context.live, ghost };
    },
  };
}

/** Steps the training to the frame after the touchdown, where the result is settled. */
const land = (t: ReturnType<typeof setUp>) => {
  for (let f = 0; f < MAX_FRAMES; f++) {
    t.runs.current().step(1);
    expect(t.runs.current().settle(false).over).toBe(false);
    const { logic } = t.runs.current().now().jump.state;
    if (logic.finished) return logic.distanceM;
  }
  throw new Error("the jump never landed");
};

describe("a jump left after the landing, while the jumper still slides out", () => {
  it("counts once the menu is open, and only once", () => {
    const t = setUp();
    const distanceM = land(t);
    expect(t.finished).toEqual([]);
    t.runs.current().settle(true);
    expect(t.finished).toMatchObject([{ distanceM }]);
    t.playOut();
    expect(t.finished).toHaveLength(1);
  });

  it("frees the mouse and tells the result once the jumper stops, though it counted before", () => {
    const t = setUp();
    land(t);
    t.runs.current().settle(true);
    const heard = t.heard.length;
    expect(t.mouseReleased()).toBe(0);
    t.playOut();
    t.runs.current().step(1);
    t.runs.current().settle(false);
    expect(t.mouseReleased()).toBe(1);
    expect(t.heard.slice(heard)).toHaveLength(1);
    // The next jump does the same.
    t.runs.controls.restart();
    t.playOut();
    expect(t.mouseReleased()).toBe(2);
  });

  it("is the jump to keep at once", () => {
    const t = setUp();
    t.runs.current().step(200);
    expect(t.runs.controls.lastJump()).toBeNull();
    const distanceM = land(t);
    expect(t.runs.controls.lastJump()).toMatchObject({ result: { distanceM } });
  });

  it("does not count before the landing", () => {
    const t = setUp();
    t.runs.current().step(200);
    t.runs.current().settle(true);
    expect(t.finished).toEqual([]);
  });

  it("counts when another jump is started over it, and can be watched at once", () => {
    const again = setUp();
    land(again);
    again.runs.controls.restart();
    expect(again.finished).toHaveLength(1);
    const watched = setUp();
    const distanceM = land(watched);
    watched.runs.controls.watchReplay();
    expect(watched.finished).toHaveLength(1);
    expect(watched.playOut().state.logic.distanceM).toBe(distanceM);
  });
});

describe("a competition jump", () => {
  it("is not jumped again, and its replay ends in the next jumper's turn", () => {
    const t = setUp();
    let next = 0;
    t.setContestNext(() => next++);
    const jumped = t.playOut();
    t.runs.controls.restart();
    expect(t.runs.current().now().jump).toBe(jumped);
    t.runs.controls.watchReplay();
    expect(t.replay()).not.toBeNull();
    expect(next).toBe(0);
    t.runs.controls.endReplay();
    expect(next).toBe(1);
    expect(t.finished).toHaveLength(1);
  });
});

describe("training and its replay", () => {
  beforeEach(() => {
    felt.length = 0;
  });

  it("keeps the record a jump beat, for the picture to write under the new one, and none in its replay", () => {
    // The pixel tests' telemark landing: this seed and bot stand the jump on this hill.
    seeds.fixed = 7;
    try {
      const t = setUp({ bot: true });
      t.setRecord({ distanceM: 0.5, points: 0, dateIso: "2026-10-24T00:00:00.000Z" });
      t.playOut(1);
      expect(t.finished.at(-1)).toMatchObject({ fell: false });
      expect(t.runs.current().now()).toMatchObject({ newRecord: true, previousRecordM: 0.5 });
      t.runs.controls.watchReplay();
      t.playOut(1);
      expect(t.runs.current().now()).toMatchObject({ newRecord: true, previousRecordM: null });
    } finally {
      seeds.fixed = null;
    }
  });

  it("keeps no beaten record without a record to beat", () => {
    seeds.fixed = 7;
    try {
      const t = setUp({ bot: true });
      t.playOut(1);
      expect(t.runs.current().now()).toMatchObject({ newRecord: true, previousRecordM: null });
    } finally {
      seeds.fixed = null;
    }
  });

  it("plays the last jump again to the same end, heard but not felt and not scored again", () => {
    const t = setUp();
    expect(t.available()).toBe(false);
    const live = t.playOut();
    expect(t.finished).toHaveLength(1);
    expect(t.available()).toBe(true);
    const feltLive = [...felt];
    expect(feltLive).toContain("start");
    const playedLive = [...t.played];

    felt.length = 0;
    t.played.length = 0;
    t.runs.controls.watchReplay();
    expect(t.replay()).toEqual({ speed: 1, paused: false, origin: "own" });
    expect(t.heard.at(-1)).toBe(UI_TEXT.announcement.replayStarted);
    const again = t.playOut();
    expect(again.state).toEqual(live.state);
    expect(felt).toEqual([]);
    expect(t.played).toEqual(playedLive);
    expect(t.finished).toHaveLength(1);
  });

  it("shows a replay with the look its jump had, until the player chooses another in the visit", () => {
    const t = setUp();
    const night: Scenery = { lighting: "night", snowfall: true, fog: false };
    t.setScenery(night, false);
    t.playOut();
    const recording = t.runs.controls.lastJump()?.recording;
    expect(recording?.scenery).toEqual(night);
    // Another visit with another look: the replay keeps the night of its jump.
    const day: Scenery = { lighting: "day", snowfall: false, fog: true };
    t.setScenery(day, false);
    if (recording) t.runs.play(recordingSource(recording));
    expect(t.runs.scenery()).toEqual(night);
    t.setScenery(day, true);
    expect(t.runs.scenery()).toEqual(day);
    t.runs.controls.endReplay();
    t.setScenery(day, false);
    expect(t.runs.scenery()).toEqual(day);
  });

  it("runs the record beside the next jump as a ghost, level with the player from the gate", () => {
    const t = setUp();
    const record = t.playOut();
    const recording = t.runs.controls.lastJump()?.recording;
    if (!recording) throw new Error("no recording");
    t.setGhost(recordingSource(recording));
    t.runs.controls.restart();
    const now = () => t.runs.current().now();
    // At the gate the ghost waits unseen; the player's press (frame 70 of the script) sets both off.
    t.runs.current().step(60);
    expect(now().ghost).toBeNull();
    t.runs.current().step(140);
    // The record left the gate in the same frame of its jump as the player, so they share the frame.
    expect(now().ghost?.logic.frame).toBe(now().jump.state.logic.frame);
    // It is the record's jump: the same hands from another seed land it where the record landed.
    for (let f = 0; f < MAX_FRAMES && now().ghost?.logic.finished !== true; f++) t.runs.current().step(2);
    expect(now().ghost?.logic.distanceM).toBe(record.state.logic.distanceM);
    // Switched off, or with the record gone, there is no ghost.
    t.setGhost(null);
    expect(now().ghost).toBeNull();
  });

  it("pauses on a press, and once over leaves for a new training jump", () => {
    const t = setUp();
    t.playOut();
    t.runs.controls.watchReplay();
    t.runs.press();
    expect(t.replay()).toEqual({ speed: 1, paused: true, origin: "own" });
    t.runs.press();
    expect(t.replay()).toEqual({ speed: 1, paused: false, origin: "own" });
    t.playOut();
    // Let the notes come up: the replay is over when a press may start a new jump.
    for (let f = 0; f < 1000 && t.replay() !== null; f++) {
      t.runs.current().step(1);
      t.runs.current().settle(false);
      t.runs.press();
      if (t.replay()?.paused === true) t.runs.press();
    }
    expect(t.replay()).toBeNull();
    expect(t.runs.replaying()).toBe(false);
    expect(t.runs.current().now().jump.state.logic.frame).toBe(1);
  });

  it("pauses and resumes from its control, and ignores the control once it is over", () => {
    const t = setUp();
    t.playOut();
    t.runs.controls.watchReplay();
    t.runs.controls.toggleReplay();
    expect(t.replay()).toEqual({ speed: 1, paused: true, origin: "own" });
    t.runs.controls.toggleReplay();
    expect(t.replay()).toEqual({ speed: 1, paused: false, origin: "own" });
    t.playOut();
    for (let f = 0; f < 1000; f++) {
      t.runs.current().step(1);
      t.runs.current().settle(false);
    }
    t.runs.controls.toggleReplay();
    expect(t.replay()).toEqual({ speed: 1, paused: false, origin: "own" });
  });

  it("does not stop a computer jumper's jump on a press", () => {
    const t = setUp();
    t.playOut();
    t.setContestCpu();
    t.runs.controls.watchReplay();
    expect(t.heard).not.toContain(UI_TEXT.announcement.replayStarted);
    t.runs.press();
    expect(t.replay()).toEqual({ speed: 1, paused: false, origin: "own" });
  });

  it("plays again from its start when asked while paused", () => {
    const t = setUp();
    t.playOut();
    t.runs.controls.watchReplay();
    t.runs.current().step(200);
    t.runs.press();
    expect(t.replay()).toEqual({ speed: 1, paused: true, origin: "own" });
    t.runs.controls.restart();
    expect(t.replay()).toEqual({ speed: 1, paused: false, origin: "own" });
    expect(t.runs.current().now().jump.state.logic.frame).toBe(1);
  });

  it("after a replay of the original, a press opens the menu instead of starting a jump", () => {
    const t = setUp();
    // No hands at all: the countdown runs out and the jump is disqualified, which ends it soon.
    const idle = recordingSource({ seed: 1, inputs: [], newRecord: false, pointsRule: "dsj2" });
    t.runs.play({ ...idle, origin: "original" });
    expect(t.replay()).toEqual({ speed: 1, paused: false, origin: "original" });
    t.playOut();
    for (let f = 0; f < 1000 && t.menuOpened() === 0; f++) {
      t.runs.current().step(1);
      t.runs.current().settle(false);
      t.runs.press();
      if (t.replay()?.paused === true) t.runs.press();
    }
    expect(t.menuOpened()).toBe(1);
    expect(t.runs.replaying()).toBe(true);
  });

  it("counts two presses within one frame, before the screen has shown the first", () => {
    const t = setUp();
    t.playOut();
    t.runs.controls.watchReplay();
    t.freeze();
    t.runs.press();
    t.runs.press();
    expect(t.replay()).toEqual({ speed: 1, paused: false, origin: "own" });
  });

  it("tells once that the replay is over, with the notes and what a press does now", () => {
    const t = setUp();
    t.playOut();
    t.runs.controls.watchReplay();
    t.playOut();
    for (let f = 0; f < 1000; f++) {
      t.runs.current().step(1);
      t.runs.current().settle(false);
    }
    const over = t.heard.filter((text) => text.includes(UI_TEXT.announcement.replayOver.own));
    expect(over).toHaveLength(1);
    expect(over[0]).toMatch(/^(Lądowanie|Upadek|Dyskwalifikacja)/);
  });

  it("goes to a moment of a replay and plays on from it to the same end", () => {
    const t = setUp();
    const live = t.playOut();
    expect(t.runs.controls.replayPosition()).toBeNull();
    t.runs.controls.watchReplay();
    const position = t.runs.controls.replayPosition();
    expect(position?.frame).toBe(1);
    expect(position?.length).toBe(live.state.logic.frame);
    const middle = Math.round((position?.length ?? 0) / 2);
    t.runs.controls.seekReplay(middle);
    expect(t.runs.controls.replayPosition()?.frame).toBe(middle);
    expect(t.runs.current().now().jump.state.logic.frame).toBe(middle);
    expect(t.runs.current().settle(false).over).toBe(false);
    expect(t.playOut().state).toEqual(live.state);
    // Beyond its end it stops at the end; what was passed in silence is not told at once.
    const heard = t.heard.length;
    t.runs.controls.seekReplay(1e6);
    expect(t.runs.controls.replayPosition()?.frame).toBe(live.state.logic.frame);
    t.runs.current().settle(false);
    expect(t.heard.slice(heard).filter((text) => text.includes(UI_TEXT.announcement.replayOver.own))).toHaveLength(0);
  });

  it("has nothing to play before the first jump has ended", () => {
    const t = setUp();
    t.runs.controls.watchReplay();
    expect(t.runs.replaying()).toBe(false);
    expect(t.replay()).toBeNull();
  });
});

/** Metres before the edge of the takeoff at which the touch takeoff is tapped. */
const TAKEOFF_LEAD_M = 4;

/** A training steered by finger, taken off and in flight, with what taps the zones and steps it on from there. */
function inFlight(wholeScreen = false, tilt = false) {
  if (!hill) throw new Error("no hill");
  const edgeXM = hill.profile.takeoffXM;
  const t = setUp({ touch: true, wholeScreen, tilt });
  const input = t.input();
  const run = t.runs.current();
  const logic = () => run.now().jump.state.logic;
  const stepUntil = (reached: () => boolean) => {
    for (let f = 0; f < MAX_FRAMES && !reached(); f++) run.step(1);
    if (!reached()) throw new Error(`the jump did not get there; phase ${logic().phase}`);
  };
  const tap = (side: "left" | "right") => {
    input.setButton("touch", side, true);
    input.setButton("touch", side, false);
  };
  input.setButton("touch", "left", true);
  stepUntil(() => logic().phase === PHASE.inrun);
  input.setButton("touch", "left", false);
  stepUntil(() => logic().phase === PHASE.crouch && run.now().jump.state.jumper.xM > edgeXM - TAKEOFF_LEAD_M);
  tap("left");
  tap("right");
  stepUntil(() => logic().phase >= PHASE.flightHold);
  return { t, input, run, logic, stepUntil, tap };
}

describe("the touch zones", () => {
  it("lean in flight on the left zone, and land with it once the right one has prepared the landing", () => {
    const { input, run, logic, stepUntil, tap } = inFlight();
    // The step that took the jumper into the air ended in flight: the left zone only leans from here on.
    expect(logic().phase).toBe(PHASE.flight);
    input.setButton("touch", "left", true);
    run.step(3);
    expect(logic().phase).toBe(PHASE.flight);
    input.setButton("touch", "left", false);
    // Long enough for the two zones not to count as a chord.
    run.step(20);
    // The right zone prepares the landing; from then on a new touch of the left one presses, and lands.
    tap("right");
    stepUntil(() => logic().phase === PHASE.landingPrep);
    run.step(5);
    expect(logic().phase).toBe(PHASE.landingPrep);
    tap("left");
    run.step(1);
    expect(logic().phase).toBe(PHASE.landing);
  });

  it("press with the left one at the gate of a jump started again in flight", () => {
    const { t, input, logic, stepUntil } = inFlight();
    t.runs.controls.restart();
    input.setButton("touch", "left", true);
    stepUntil(() => logic().phase !== PHASE.gate);
    expect(logic().phase).toBe(PHASE.inrun);
  });
});

/** Two fingers put down after the touchdown and held until the jumper stops, then one of them lifted. */
const liftOneOfTwoHeld = (tilt: boolean, contestNext?: () => void) => {
  const { t, input, run, logic } = inFlight(true, tilt);
  if (contestNext) t.setContestNext(contestNext);
  for (let f = 0; f < MAX_FRAMES && !logic().finished; f++) {
    run.step(1);
    run.settle(false);
  }
  input.setFinger(1, true);
  input.setFinger(2, true);
  t.playOut();
  input.setFinger(2, false);
  run.step(1);
  run.settle(false);
  return { input, run, logic };
};

describe("the whole screen", () => {
  it("leans in flight with one finger, lands with the next and ends the preparation with it again", () => {
    const { input, run, logic, stepUntil } = inFlight(true);
    input.setFinger(1, true);
    run.step(20);
    expect(logic().phase).toBe(PHASE.flight);
    input.setFinger(2, true);
    input.setFinger(2, false);
    stepUntil(() => logic().phase === PHASE.landingPrep);
    run.step(5);
    input.setFinger(2, true);
    run.step(1);
    expect(logic().phase).toBe(PHASE.landing);
  });

  it("lands on a telemark with the second finger when the first has stayed down through a wait", () => {
    const { input, run, logic, stepUntil } = inFlight(true);
    input.setFinger(1, true);
    run.step(3);
    // What a pause and a resume do to the hands.
    input.letGo();
    run.step(3);
    input.setFinger(2, true);
    input.setFinger(2, false);
    stepUntil(() => logic().phase === PHASE.landingPrep);
    run.step(5);
    expect(logic().phase).toBe(PHASE.landingPrep);
  });

  it("starts a jump begun again only by a new touch, while a finger rests on the screen", () => {
    const { t, input, run, logic, stepUntil } = inFlight(true);
    input.setFinger(1, true);
    t.runs.controls.restart();
    run.step(150);
    expect(logic().phase).toBe(PHASE.gate);
    input.setFinger(2, true);
    input.setFinger(2, false);
    stepUntil(() => logic().phase === PHASE.inrun);
  });

  it.each([false, true])("goes on to the next jump on a tap beside a finger never lifted (tilt: %s)", (tilt) => {
    const { t, input, run, logic } = inFlight(true, tilt);
    const tapOther = () => {
      input.setFinger(2, true);
      input.setFinger(2, false);
    };
    // With the tilted phone a finger put down in flight would land, so it comes to rest after the landing.
    if (!tilt) input.setFinger(1, true);
    run.step(10);
    tapOther();
    run.step(5);
    tapOther();
    for (let f = 0; f < MAX_FRAMES && !logic().finished; f++) {
      run.step(1);
      run.settle(false);
    }
    if (tilt) input.setFinger(1, true);
    t.playOut();
    tapOther();
    run.step(1);
    run.settle(false);
    expect(logic()).toMatchObject({ phase: PHASE.gate, finished: false });
  });

  it("lands with a telemark, not on two feet, when the tilted phone's first finger has stayed down through a wait", () => {
    const { input, run, logic, stepUntil } = inFlight(true, true);
    input.setFinger(1, true);
    input.letGo();
    run.step(3);
    input.setFinger(2, true);
    input.setFinger(2, false);
    stepUntil(() => logic().phase !== PHASE.flight);
    expect(logic().phase).toBe(PHASE.landingPrep);
  });

  it.each([false, true])(
    "stays on the finished jump when one of two fingers held to the notes lifts (tilt: %s)",
    (tilt) => {
      expect(liftOneOfTwoHeld(tilt).logic().finished).toBe(true);
    },
  );

  it.each([false, true])(
    "goes on to a competition's next jumper by a new touch, not by such a lift (tilt: %s)",
    (tilt) => {
      let wentOn = 0;
      const { input, run } = liftOneOfTwoHeld(tilt, () => wentOn++);
      expect(wentOn).toBe(0);
      input.setFinger(2, true);
      run.step(1);
      run.settle(false);
      expect(wentOn).toBe(1);
    },
  );
});

/** The challenge's jump of the day on the test hill, with what the run tells the screen. */
function challengeGame(player: PlayerInput) {
  const SEED = 77;
  const used: string[] = [];
  const scored: { result: JumpResult; inputs: readonly FrameInput[] }[] = [];
  const t = setUp({
    player,
    challenge: {
      seed: SEED,
      nowMs: () => 0,
      lastStartMs: 0,
      onLapsed: () => undefined,
      onUsed: () => used.push("used"),
      onScored: (result, inputs) => scored.push({ result, inputs }),
    },
  });
  const logic = () => t.runs.current().now().jump.state.logic;
  const step = (frames: number) => {
    for (let f = 0; f < frames; f++) t.runs.current().step(1);
  };
  /** What the server makes of the input the run has given. */
  const checked = () => {
    const [sent] = scored;
    const ofDay = hill && challengeHill(hill.id);
    if (!sent || !ofDay) throw new Error("no jump was scored");
    return { sent, check: checkJump(ofDay, SEED, encodeInputs(sent.inputs)) };
  };
  return { ...t, used, scored, logic, step, checked };
}

const press =
  (from: number, frames = 10) =>
  (frame: number): FrameInput => ({
    left: frame >= from && frame < from + frames,
    right: false,
    dy: 0,
  });

describe("a jump of the daily challenge", () => {
  it("waits on the gate without stepping, and records nothing of the wait", () => {
    const soon = challengeGame(scriptedInput(press(70)));
    const late = challengeGame(scriptedInput(press(1000)));
    late.step(500);
    expect(late.logic().frame).toBe(64);
    const drift = late.runs.current().now().jump.windDriftM;
    late.step(499);
    expect(late.runs.current().now().jump.windDriftM).not.toEqual(drift);
    // The jump begins in frame 1, so 63 frames lead to the gate's 64th.
    expect(late.runs.current().now().jump.heldFrames).toBe(999 - 63);
    soon.playOut();
    late.playOut();
    expect(late.scored[0]).toEqual(soon.scored[0]);
  });

  it("is what the server computes from the input it sends, mouse moved on the gate or not", () => {
    const moving = challengeGame(scriptedInput((frame) => ({ ...press(400)(frame), dy: frame < 400 ? 25 : 0 })));
    moving.playOut();
    const { sent, check } = moving.checked();
    expect(check).toMatchObject({ ok: true, jump: { distanceM: sent.result.distanceM, points: sent.result.points } });
    expect(moving.scored).toHaveLength(1);
  });

  it("takes a start press held from before the gate as soon as the gate opens", () => {
    const held = challengeGame(scriptedInput(press(1, 200)));
    held.step(65);
    expect(held.logic().phase).toBe(PHASE.inrun);
    held.playOut();
    expect(held.checked().check.ok).toBe(true);
  });

  it("sends the input up to the frame the jump is scored in, and none after it", () => {
    const t = challengeGame(scriptedInput(press(70)));
    // Many frames a picture, as on a slow device, so that the frames of one go on past the score.
    for (let f = 0; f < MAX_FRAMES / 50; f++) t.runs.current().step(50);
    const { sent, check } = t.checked();
    expect(check.ok).toBe(true);
    const ofDay = hill && challengeHill(hill.id);
    expect(ofDay && checkJump(ofDay, 77, encodeInputs(sent.inputs.slice(0, -1))).ok).toBe(false);
  });

  it("takes a press shorter than a step", () => {
    const input = createPlayerInput();
    const tapped = challengeGame(input);
    tapped.step(200);
    input.setButton("keys", "left", true);
    input.setButton("keys", "left", false);
    tapped.step(1);
    expect(tapped.logic()).toMatchObject({ frame: 65, phase: PHASE.inrun });
    tapped.playOut();
    expect(tapped.checked().check.ok).toBe(true);
  });

  it("tells that the attempt is used once, on the first frame past the edge", () => {
    const t = challengeGame(scriptedInput(press(70)));
    const pastEdge = () => t.runs.current().now().jump.state.jumper.xM > (hill?.profile.takeoffXM ?? 0);
    while (!pastEdge()) {
      expect(t.used).toEqual([]);
      t.step(1);
    }
    expect(t.used).toHaveLength(1);
    t.playOut();
    expect(t.used).toHaveLength(1);
  });

  it("is kept and counted like any jump, and its replay plays the same jump", () => {
    const t = challengeGame(scriptedInput(press(300)));
    const jumped = t.playOut();
    expect(t.finished).toHaveLength(1);
    t.runs.controls.watchReplay();
    expect(t.playOut().state.logic.distanceM).toBe(jumped.state.logic.distanceM);
  });
});
