import type { RefObject } from "react";
import type { JumpSoundFrame } from "../audio/jump-sound-events";
import { ownCues } from "../audio/sound-mix";
import type { DisqualificationRule } from "../game/competition";
import type { ContestJumpHud } from "../game/competition-board";
import { vibrate } from "../game/haptics";
import type { HillChoice } from "../game/hill-choice";
import { leftTouchLeansOnly, rightTouchEndsPreparation, type PlayerInput } from "../game/player-input";
import { isJumpOver, nextJumpAllowed, presentationFrame, type TrainingJump } from "../game/training-session";
import type { ControlScheme, RecordSave, Scenery } from "../render/jump-view";
import { PHASE, type FrameInput, type JumpLogicState } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import { beatsRecord, type HillRecord, type Settings } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { jumpKind, type JumpHooks } from "./challenge-run";
import { replayOverAnnouncement, resultAnnouncement, touchdownAnnouncement } from "./jump-announcement";
import { recordingSource, replayStart, type JumpRecording, type ReplaySource, type ReplayView } from "./jump-replay";
import { jumpResult, stepJump, type JumpResult } from "./jump-round";
import type { JumpSounds } from "./jump-sounds";
import { ghostAlong, ghostAtGate, type RecordGhost } from "./record-ghost";

/** What the loop reads anew in every frame: it outlives a render. */
export interface LiveProps {
  /** A jump counts, landed or over: its result, and the recording that plays it again. */
  onFinished: (result: JumpResult, recording: JumpRecording) => void;
  record: HillRecord | undefined;
  /** How storing the latest record went: what the picture says under a new one. */
  recordSave: RecordSave;
  settings: Settings;
  controls: ControlScheme;
  scenery: Scenery;
  /** Whether the player chose another look in this visit: a replay then shows that one, not the jump's own. */
  sceneryChosen: boolean;
  /** How the replay is being watched, while one plays. */
  replay: ReplayView | null;
  /** The replay of the hill's record, played as a ghost beside each training jump; null for none. */
  ghost: ReplaySource | null;
  /**
   * In a competition: what moves on to the next jumper once this jump is over, in place of a new training jump;
   * null in training.
   */
  contestNext: (() => void) | null;
  /** The name the picture gives the jumper, when it is not the player's own (a competitor's). */
  jumperName: string | null;
  /** Whether the replay played is a computer jumper's competition jump, shown as a jump rather than a replay. */
  contestCpu: boolean;
  /** What the picture shows of the competition in a competition jump; null in training. */
  contestHud: ContestJumpHud | null;
  /** The competition's scoring rule; null in training. */
  contestDisqualification: DisqualificationRule | null;
  /** The jumper leads the World Cup (the original's yellow torso); false in training. */
  contestLeader: boolean;
  /** The hooks of a jump that brings its own, such as the daily challenge or a room; null in training. */
  challenge: JumpHooks | null;
}

/** What the runs need from the screen. */
export interface RunContext {
  live: LiveProps;
  inputRef: RefObject<PlayerInput>;
  /** Lets go of everything held, for a jump that starts again. */
  resetHands: () => void;
  announce: (text: string) => void;
  /** Tells whether a finished jump can be watched again. */
  onReplayAvailable: (available: boolean) => void;
  /**
   * Tells how the replay is to be watched now, or that none plays; given a function, from how it is watched as
   * the screen has it then, so two presses within one frame both count.
   */
  onReplayChange: (next: ReplayView | null | ((view: ReplayView | null) => ReplayView | null)) => void;
  /** Opens the menu of the jump screen, where a replay of the original goes on once it is over. */
  openMenu: () => void;
}

/** A run of jumps on the hill: what a picture frame does to it, and what starts its jump again. */
interface JumpRun {
  /** Steps the jump by `steps` simulation frames, with the moments that come of it. */
  step: (steps: number) => void;
  /**
   * Handles a jump that is over, or landed and `paused`: the menu leads out of the jump, and what was landed counts.
   * Returns whether the jump was over, and its presentation frame, as they were before a new jump started.
   */
  settle: (paused: boolean) => { over: boolean; clock: number };
  restart: () => void;
  /**
   * The jump, whether it beats the record (known from the touchdown on) and the record it beat (null when the hill
   * had none, or in a replay, which does not keep it), and the record's jump at the same moment while it is shown
   * as a ghost.
   */
  now: () => {
    jump: TrainingJump;
    newRecord: boolean;
    previousRecordM: number | null;
    previousRecordHolder?: string | number;
    ghost: JumpSimState | null;
  };
}

/** Feels and plays the moments of the jump, and tells a screen reader when the jumper leaves the gate. */
function playCues(frames: readonly JumpSoundFrame[], c: RunContext, sounds: JumpSounds, feel: boolean): void {
  const events = frames.flatMap((f) => f.events);
  // The phone buzzes for the moments of the own set whichever set is heard.
  for (const { buzz } of ownCues(events)) {
    if (feel && buzz !== null && c.live.settings.vibration) vibrate(buzz);
  }
  sounds.step(frames);
  if (events.some((event) => event.kind === "start")) c.announce(UI_TEXT.announcement.jumpStarted);
}

/**
 * The ghost of the hill's record beside the training jumps: it leaves the gate with the player and keeps level
 * from there. It shows while the player's jumper moves, and goes as soon as the setting or the record does.
 */
function createGhostTrack(hill: HillChoice, source: () => ReplaySource | null) {
  // The ghost at the gate is the same for every jump with one record, so it is played there once.
  let atGate: { source: ReplaySource; ghost: RecordGhost | null } | null = null;
  const fromGate = (): RecordGhost | null => {
    const now = source();
    if (now === null) return null;
    if (atGate?.source !== now) atGate = { source: now, ghost: ghostAtGate(hill, now) };
    return atGate.ghost;
  };
  let ghost = fromGate();
  /** The frame of the player's jump in which the player left the gate; null before. */
  let playerStart: number | null = null;
  /** Sees the player's jump in a frame of its own, so the start is known to the frame within a step. */
  const see = (logic: JumpLogicState) => {
    if (playerStart === null && logic.phase >= PHASE.inrun) playerStart = logic.frame;
  };
  return {
    restart() {
      ghost = fromGate();
      playerStart = null;
    },
    see,
    follow(jump: TrainingJump) {
      const logic = jump.state.logic;
      // A record that arrives, or a ghost switched on, while the player waits at the gate joins this jump.
      if (playerStart === null && ghost?.source !== (source() ?? undefined)) ghost = fromGate();
      see(logic);
      if (ghost !== null && playerStart !== null) ghost = ghostAlong(ghost, logic.frame - playerStart);
    },
    shown(jump: TrainingJump): JumpSimState | null {
      const on = ghost !== null && playerStart !== null && source() === ghost.source && !isJumpOver(jump);
      return on && ghost ? ghost.jump.state : null;
    },
  };
}

/** What the touches do as the jump goes on: the rules of its phase, and the fingers left resting after it. */
function createTouchRules(input: PlayerInput, c: () => RunContext) {
  /** Whether a press could go on to the next jump when last looked. */
  let goOnAllowed = false;
  return {
    /** The rules of the touches belong to finger steering, on the zones or the whole screen, and follow the phase. */
    followPhase(logic: JumpLogicState) {
      const { controls } = c().live;
      const finger = controls === "touch" || controls === "screen";
      input.setLeftTouchLeansOnly(finger && leftTouchLeansOnly(logic.phase));
      input.setRightTouchIsBothButtons(finger && rightTouchEndsPreparation(logic.phase));
      input.setInFlight(leftTouchLeansOnly(logic.phase));
    },
    /**
     * Where the whole screen steers, the fingers resting on it let go once a press may go on to the next jump, so
     * that only a new touch is one.
     */
    letRestingFingersGo(allowed: boolean) {
      const { controls } = c().live;
      if (allowed && !goOnAllowed && (controls === "screen" || controls === "tilt")) input.release("touch");
      goOnAllowed = allowed;
    },
  };
}

interface TrainingRun extends JumpRun {
  /** The last jump with its result, to be watched again or kept, a landed one counted first; null before the first. */
  lastJump: () => FinishedJump | null;
}

/**
 * The training jumps on a hill, from the player's input: a finished jump is reported once, kept for a replay,
 * and a fresh press of the left button after it starts the next.
 */
function createTrainingRun(
  hill: HillChoice,
  c: () => RunContext,
  sounds: JumpSounds,
  releaseMouse: () => void,
): TrainingRun {
  const input = c().inputRef.current;
  const kind = jumpKind(hill, () => c().live.challenge);
  let jump: TrainingJump = kind.start(c().live.settings.pointsRule);
  let inputs: FrameInput[] = [];
  let last: FinishedJump | null = null;
  /** Whether the jump is counted, and whether the player was told that it is over. */
  let finished = false;
  let toldOver = false;
  let newRecord = false;
  let previousRecordM: number | null = null;
  let previousRecordHolder: string | number | undefined;
  let leftDown = false;
  let leftWasDown = false;
  const ghosts = createGhostTrack(hill, () => c().live.ghost);
  const touches = createTouchRules(input, c);

  const restart = () => {
    settleLanded();
    jump = kind.start(c().live.settings.pointsRule);
    ghosts.restart();
    inputs = [];
    // A new jump takes none of the zone rules of the one before.
    input.reset();
    c().resetHands();
    finished = false;
    toldOver = false;
    newRecord = false;
    previousRecordM = null;
    previousRecordHolder = undefined;
    sounds.reset();
    c().announce("");
  };
  const finish = () => {
    finished = true;
    const result = jumpResult(jump);
    // The record is the one from before this jump until onFinished stores the jump, so this repeats the verdict
    // given at touchdown.
    newRecord = beatsRecord(result, c().live.record);
    previousRecordM = newRecord ? (c().live.record?.distanceM ?? null) : null;
    previousRecordHolder = newRecord ? c().live.record?.holder : undefined;
    // A jump left while the jumper still slides out is kept as far as it went; the replay plays the rest with
    // no hands, after the result was settled.
    const { pointsRule } = jump.setup;
    const recording = { seed: jump.seed, inputs, newRecord, pointsRule, scenery: c().live.scenery };
    last = { recording, result };
    c().live.onFinished(result, recording);
    c().onReplayAvailable(true);
  };
  /** The jumper stopped: the mouse is free for the buttons, and a screen reader hears the result and what is next. */
  const tellOver = () => {
    toldOver = true;
    releaseMouse();
    const contest = c().live.contestNext !== null;
    const disqualification = c().live.contestDisqualification;
    c().announce(
      resultAnnouncement(jump.state.logic, {
        pointsRule: jump.setup.pointsRule,
        newRecord,
        controls: c().live.controls,
        contest,
        letterShortcuts: c().live.settings.letterShortcuts,
        ...(disqualification === null ? {} : { disqualification }),
      }),
    );
  };
  /** Counts a landed jump before something else takes its place: its result is final from the touchdown on. */
  const settleLanded = () => {
    if (!finished && jump.state.logic.finished) finish();
  };
  /** The input of the next simulation frame. */
  const takeFrame = (logic: JumpLogicState) => {
    ghosts.see(logic);
    touches.followPhase(logic);
    return kind.input(logic, input.takeFrame());
  };

  return {
    step(steps) {
      const request = { steps, leftHeld: input.left, record: c().live.record, step: kind.step };
      const stepped = stepJump(jump, request, takeFrame);
      jump = stepped.jump;
      // A touch that comes before the next frame counts by the phase the jump is in now: by the one before the
      // step, a finger put on the left zone in the frame the flight began pressed a button and started the landing.
      touches.followPhase(jump.state.logic);
      ghosts.follow(jump);
      leftDown = stepped.leftDown;
      // The recording is owned here and handed out only once the jump is finished.
      if (!finished) inputs.push(...stepped.taken);
      playCues(stepped.frames, c(), sounds, true);
      if (stepped.touchdown) {
        newRecord = stepped.touchdown.newRecord;
        previousRecordM = newRecord ? (c().live.record?.distanceM ?? null) : null;
        previousRecordHolder = newRecord ? c().live.record?.holder : undefined;
        c().announce(touchdownAnnouncement(jump.state.logic, newRecord));
        kind.scored(jump, inputs);
      }
    },
    settle(paused) {
      const over = isJumpOver(jump);
      if (over || paused) settleLanded();
      if (over && !toldOver) tellOver();
      // Once the notes are up (or a moment after a disqualification), a fresh press of the left button starts
      // the next jump; the jumper may still be sliding out, and the result is final by then, so it is recorded first.
      const clock = presentationFrame(jump);
      const allowed = nextJumpAllowed(jump.state.logic, clock);
      touches.letRestingFingersGo(allowed);
      if (leftDown && !leftWasDown && allowed) {
        settleLanded();
        // Once the jumper has stopped, this press has just captured the mouse for the next jump.
        if (!toldOver) releaseMouse();
        const contestNext = c().live.contestNext;
        if (contestNext) contestNext();
        else restart();
      }
      leftWasDown = leftDown;
      return { over, clock };
    },
    restart,
    now: () => ({
      jump,
      newRecord,
      previousRecordM,
      ...(previousRecordHolder === undefined ? {} : { previousRecordHolder }),
      ghost: ghosts.shown(jump),
    }),
    lastJump() {
      settleLanded();
      return last;
    },
  };
}

interface ReplayRun extends JumpRun {
  /** Whether the replay has played to where a press starts a new jump. */
  ended: () => boolean;
  /** Where the replay is, in simulation frames, and how long it is until the jumper stops. */
  position: () => ReplayPosition;
  /** Goes to a moment of the replay: the jump is computed there in silence, and plays on from it. */
  seek: (frame: number) => void;
}

/** A moment of a replay, in simulation frames from its start, and the length of the replay. */
export interface ReplayPosition {
  frame: number;
  length: number;
}

/** Frames computed at a time when a replay goes to another moment. */
const SEEK_CHUNK_FRAMES = 200;
/** A replay that does not stop within this is cut here (a jump is 900 to 1600 frames). */
const MAX_REPLAY_FRAMES = 6000;

/**
 * A recorded jump played again: the same simulation from the same seed and inputs, heard but not felt, and
 * not scored again.
 */
function createReplayRun(hill: HillChoice, source: ReplaySource, c: () => RunContext, sounds: JumpSounds): ReplayRun {
  const start = () => source.start(hill);
  let jump = start();
  let newRecord = false;
  /** Whether the end of the replay has been told, with the notes and what a press does now. */
  let toldOver = false;
  const takeFrame = (logic: JumpLogicState) => source.input(logic);
  const ended = () => nextJumpAllowed(jump.state.logic, presentationFrame(jump));
  /** The frame the jumper stops in, found once by playing the replay through. */
  let length: number | null = null;
  const lengthOf = (): number => {
    if (length === null) {
      let probe = start();
      while (!isJumpOver(probe) && probe.state.logic.frame < MAX_REPLAY_FRAMES) {
        probe = stepJump(probe, { steps: SEEK_CHUNK_FRAMES, leftHeld: false, record: undefined }, takeFrame).jump;
      }
      length = probe.state.logic.frame;
    }
    return length;
  };
  const restart = () => {
    jump = start();
    newRecord = false;
    toldOver = false;
    sounds.reset();
    // Shown as a jump, and no press pauses it.
    if (!c().live.contestCpu) c().announce(UI_TEXT.announcement.replayStarted);
  };
  return {
    step(steps) {
      const stepped = stepJump(jump, { steps, leftHeld: false, record: undefined }, takeFrame);
      jump = stepped.jump;
      playCues(stepped.frames, c(), sounds, false);
      if (stepped.touchdown) {
        newRecord = source.newRecord;
        c().announce(touchdownAnnouncement(jump.state.logic, newRecord));
      }
    },
    settle() {
      // Told once the press that ends the replay works: the notes are up then, as in the jump.
      if (!toldOver && ended()) {
        toldOver = true;
        const origin = c().live.contestNext === null ? source.origin : "contest";
        const rule = c().live.contestDisqualification ?? undefined;
        c().announce(replayOverAnnouncement(jump.state.logic, newRecord, origin, jump.setup.pointsRule, rule));
      }
      return { over: isJumpOver(jump), clock: presentationFrame(jump) };
    },
    restart,
    now: () => ({ jump, newRecord, previousRecordM: null, ghost: null }),
    ended,
    position: () => ({ frame: Math.min(presentationFrame(jump), lengthOf()), length: lengthOf() }),
    seek(frame) {
      const target = Math.min(Math.max(1, Math.round(frame)), lengthOf());
      const from = presentationFrame(jump);
      jump = start();
      newRecord = false;
      const passed: JumpSoundFrame[] = [];
      while (jump.state.logic.frame < target && !isJumpOver(jump)) {
        const steps = Math.min(SEEK_CHUNK_FRAMES, target - jump.state.logic.frame);
        const stepped = stepJump(jump, { steps, leftHeld: false, record: undefined }, takeFrame);
        jump = stepped.jump;
        passed.push(...stepped.frames);
        if (stepped.touchdown) newRecord = source.newRecord;
      }
      // What was passed in silence is not told or played again; the end is told when it comes.
      toldOver = ended();
      const at = presentationFrame(jump);
      sounds.skipTo(newRecord, { frame: at, rewound: at < from, passed });
    },
  };
}

/** A jump that counts, with what it scored and what plays it again. */
export interface FinishedJump {
  recording: JumpRecording;
  result: JumpResult;
}

/** What the screen can ask of the loop. */
export interface JumpLoopControls {
  /** Starts the jump again: a new training jump, or the replay from its start. */
  restart: () => void;
  /** Pauses or resumes the replay being watched; nothing in training. */
  toggleReplay: () => void;
  /** Plays the last finished jump again. */
  watchReplay: () => void;
  /** Leaves the replay for a new training jump. */
  endReplay: () => void;
  /** The last training jump, landed or over, to be kept; null before the first. */
  lastJump: () => FinishedJump | null;
  /** Where the replay being watched is; null while jumping. */
  replayPosition: () => ReplayPosition | null;
  /** Goes to a moment of the replay being watched. */
  seekReplay: (frame: number) => void;
}

export const NO_CONTROLS: JumpLoopControls = {
  restart: () => undefined,
  toggleReplay: () => undefined,
  watchReplay: () => undefined,
  endReplay: () => undefined,
  lastJump: () => null,
  replayPosition: () => null,
  seekReplay: () => undefined,
};

export interface RunSwitch {
  /** The run the frames go to: the replay while one plays, the training otherwise. */
  current: () => JumpRun;
  replaying: () => boolean;
  /** Plays a replay over the training, from its start. */
  play: (source: ReplaySource) => void;
  /** The name of the jumper of the replay being played, when it is not the player. */
  jumperName: () => string | null;
  /** The look of the hill to draw: a replay's own, unless the player chose another in this visit. */
  scenery: () => Scenery;
  controls: JumpLoopControls;
  /** A click or a touch of the picture in a replay: pause or go on, and once it is over, a new jump. */
  press: () => void;
}

/** The training on the hill, and a replay of its last finished jump laid over it while one is watched. */
export function createRunSwitch(
  hill: HillChoice,
  c: () => RunContext,
  sounds: JumpSounds,
  releaseMouse: () => void,
): RunSwitch {
  const training = createTrainingRun(hill, c, sounds, releaseMouse);
  let replay: ReplayRun | null = null;
  const current = (): JumpRun => replay ?? training;
  const endReplay = () => {
    if (!replay) return;
    // In a competition the jump after the replay is the next jumper's.
    const contestNext = c().live.contestNext;
    if (contestNext) {
      contestNext();
      return;
    }
    replay = null;
    jumperName = null;
    replayScenery = null;
    training.restart();
    c().onReplayChange(null);
  };
  let jumperName: string | null = null;
  let replayScenery: Scenery | null = null;
  let replayOrigin: ReplaySource["origin"] = "own";
  const play = (source: ReplaySource) => {
    releaseMouse();
    replay = createReplayRun(hill, source, c, sounds);
    jumperName = source.jumperName ?? null;
    replayScenery = source.scenery ?? null;
    replayOrigin = source.origin;
    replay.restart();
    c().onReplayChange(replayStart(source.origin));
  };
  const watchReplay = () => {
    const last = training.lastJump();
    if (last) play(recordingSource(last.recording));
  };
  return {
    current,
    replaying: () => replay !== null,
    play,
    jumperName: () => jumperName,
    scenery: () => (replayScenery !== null && !c().live.sceneryChosen ? replayScenery : c().live.scenery),
    controls: {
      restart() {
        // A competition jump is not jumped again; its replay may start again.
        if (!replay && c().live.contestNext) return;
        current().restart();
        // A replay started again plays, even if it was paused.
        if (replay) c().onReplayChange((view) => view && { ...view, paused: false });
      },
      toggleReplay() {
        if (!replay || replay.ended()) return;
        c().onReplayChange((view) => view && { ...view, paused: !view.paused });
      },
      watchReplay,
      endReplay,
      lastJump: training.lastJump,
      replayPosition: () => replay?.position() ?? null,
      seekReplay: (frame) => replay?.seek(frame),
    },
    press() {
      if (!replay) return;
      if (replay.ended()) {
        // After the player's own jump the next one follows; after a file of the original, the choices of the menu.
        if (replayOrigin === "original") c().openMenu();
        else endReplay();
      } else if (!c().live.contestCpu) {
        // A computer jumper's jump is shown as a jump, without the title that would name the pause.
        c().onReplayChange((view) => view && { ...view, paused: !view.paused });
      }
    },
  };
}
