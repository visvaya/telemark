import { useEffect, useRef, useState, type RefObject } from "react";
import type { OriginalSoundChoice } from "../audio/original-sound-player";
import type { SoundEngine } from "../audio/sound-engine";
import { planSteps } from "../game/fixed-step";
import type { HillChoice } from "../game/hill-choice";
import { MARK_FIRST_JUMP_FRAME, markOnce } from "../game/performance-marks";
import { mouseGain, sensitivityGain } from "../game/sensitivity";
import { tiltStep } from "../game/tilt-input";
import { nextJumpAllowed, type TrainingJump } from "../game/training-session";
import type { JumpSimState } from "../sim/jump-sim";
import { VIEW_HEIGHT_PX, drawJumpView, viewWidthFor, type Scenery } from "../render/jump-view";
import type { HintSpan } from "../render/jump-view-model";
import { UI_TEXT } from "../text/ui-text";
import { createJumpDiagnostics } from "./jump-diagnostics";
import { jumpProbePublisher } from "./jump-probe";
import { listenToPlayerInput, watchPointerLock, type PointerLockWatch } from "./jump-input-listeners";
import {
  afterJumpTopFor,
  hintSpanFor,
  makePicture,
  pictureSize,
  titlePlaceFor,
  type TitlePlace,
  type JumpPicture,
} from "./jump-picture";
import { REPLAY_SPEED_LABEL, type ReplaySource, type ReplayView } from "./jump-replay";
import {
  NO_CONTROLS,
  createRunSwitch,
  type JumpLoopControls,
  type LiveProps,
  type RunContext,
  type RunSwitch,
} from "./jump-runs";
import { createJumpSounds } from "./jump-sounds";
import type { TiltReading } from "./use-steering";

/** What the screen needs of the jump to show its result, record band and actions. */
export interface JumpStatus {
  /** The jump is over and the next one may start (the notes are up). */
  ready: boolean;
  /** The simulation has stopped. */
  finished: boolean;
  /** The phase of the jump (PHASE in the simulation), for what the touch areas show. */
  phase: number;
  newRecord: boolean;
  previousRecordM: number | null;
  previousRecordHolder: string | number | null;
}

interface JumpLoopOptions extends RunContext {
  hill: HillChoice;
  /** Told when what the screen shows of the jump or its record changes. */
  onJumpStatus: (status: JumpStatus) => void;
  tiltRef: RefObject<TiltReading>;
  pausedRef: RefObject<boolean>;
  /** Whether another screen stands over the jump: it then takes no key. */
  covered: boolean;
  /** Makes the jump wait for a click of the player's. */
  hold: () => void;
  pauseButtonRef: RefObject<HTMLElement | null>;
  soundRef: RefObject<SoundEngine | null>;
  /** The original's samples the jumps play with; null for the own set. */
  originalSounds: OriginalSoundChoice | null;
  /** What the Escape key does to the menu: opens it, closes it, or goes back a level in a panel. */
  escapeMenu: () => void;
  /** Keeps the last jump, as the menu's button does (the S key). */
  keepLast: () => void;
  /** A replay to play as the screen opens (one of the original's); training follows it. */
  initialReplay: ReplaySource | null;
}

interface FrameView {
  jump: TrainingJump;
  ghost: JumpSimState | null;
  over: boolean;
  clock: number;
  title: TitlePlace;
  hintSpanPx: HintSpan | undefined;
  afterJumpTopPx: number | undefined;
  replay: ReplayView | null;
  playerName: string;
  scenery: Scenery;
}

/** Who jumps in the picture and how the hill looks: a replay's own jumper and look, or the player's. */
const lookOf = (runs: Pick<RunSwitch, "jumperName" | "scenery">, live: LiveProps) => ({
  playerName: runs.jumperName() ?? live.jumperName ?? UI_TEXT.hud.playerName,
  scenery: runs.scenery(),
});

/** Draws a frame of the jump into the picture, as the player has the screen set up. */
function drawFrame(picture: JumpPicture, hill: HillChoice, live: LiveProps, v: FrameView): void {
  const best = live.record;
  drawJumpView(picture.fb, {
    profile: hill.profile,
    kPointM: hill.kPointM,
    look: hill.look,
    hillName: hill.name,
    playerName: v.playerName,
    state: v.jump.state,
    controls: live.controls,
    halfMetres: live.settings.halfMetreDistances,
    pointsRule: v.jump.setup.pointsRule,
    titleInsetPx: v.title.insetPx,
    ...(v.title.topPx === null ? {} : { titleTopPx: v.title.topPx }),
    hints: live.settings.hillHints,
    hintSpanPx: v.hintSpanPx,
    afterJumpTopPx: v.afterJumpTopPx,
    frame: v.clock,
    // On the gate of a challenge jump the clock stands, and the scenery goes on.
    sceneFrame: v.clock + v.jump.heldFrames,
    onwards: live.challenge !== null,
    over: v.over,
    scenery: v.scenery,
    outfit: live.settings.outfit,
    ...(live.contestLeader ? { leader: true } : {}),
    windDriftM: v.jump.windDriftM,
    ...(best === undefined ? {} : { recordM: best.distanceM }),
    ...(v.ghost === null ? {} : { ghost: v.ghost }),
    // The competition's values belong to the jump being made, not to a replay of it.
    ...(live.contestHud === null || (v.replay !== null && !live.contestCpu) ? {} : { contest: live.contestHud }),
    ...(live.contestDisqualification === null ? {} : { contestDisqualification: live.contestDisqualification }),
    // A computer jumper's competition jump plays as a replay, but the picture shows it as a jump.
    ...(v.replay === null || live.contestCpu
      ? {}
      : {
          replay: {
            speedLabel: REPLAY_SPEED_LABEL[v.replay.speed],
            paused: v.replay.paused,
            menuAtEnd: v.replay.origin === "original",
          },
          ...(live.settings.replays.slider ? { replayCaption: false } : {}),
        }),
  });
}

/**
 * The runs of jumps on the hill, the capture of the mouse, and what happens when something takes the player's
 * hands off the screen (another window, a notification, or the browser taking the mouse): a jump of the player's
 * that is not decided yet waits for a click, so the jumper does not fly on unsteered; a replay and a jump with its
 * result go on.
 */
function startRuns(
  hill: HillChoice,
  o: () => JumpLoopOptions,
  canvas: HTMLCanvasElement,
  sounds: ReturnType<typeof createJumpSounds>,
) {
  const lock: PointerLockWatch = watchPointerLock(canvas, o().inputRef.current, {
    interrupted: () => interrupt(),
    openMenu: () => o().openMenu(),
  });
  const runs = createRunSwitch(hill, o, sounds, lock.release);
  const interrupt = () => {
    const { pausedRef, hold, resetHands } = o();
    if (pausedRef.current || runs.replaying() || runs.current().now().jump.state.logic.finished) return;
    hold();
    resetHands();
    // A captured mouse would not reach the button that waits for it.
    lock.release();
  };
  return { lock, runs, interrupt };
}

/** What the mouse and the keys do on the jump screen, acting on the runs and the options of the time. */
function inputHandlers(o: () => JumpLoopOptions, loop: ReturnType<typeof startRuns>, canvas: HTMLCanvasElement) {
  const { lock, runs, interrupt } = loop;
  return {
    interrupted: interrupt,
    paused: () => o().pausedRef.current,
    covered: () => o().covered,
    mouseGain: () => mouseGain(o().live.settings.sensitivity.mouse),
    restart: runs.controls.restart,
    replaying: runs.replaying,
    replayPress: runs.press,
    escape: () => {
      // A key that frees a captured mouse takes it from the jump, as the browser's own Escape does.
      if (lock.release()) interrupt();
      o().escapeMenu();
    },
    hasLastJump: () => runs.controls.lastJump() !== null,
    watchLast: () => {
      // The replay hides the touch zones, and a focus one of them holds would be lost with them.
      if (document.activeElement?.closest(".touch-pad")) canvas.focus();
      runs.controls.watchReplay();
    },
    keepLast: () => o().keepLast(),
    letterShortcuts: () => o().live.settings.letterShortcuts,
  };
}

/** What the screen shows of the jump at a frame: whether the next jump may start and what its record is. */
function jumpStatusOf(
  replaying: boolean,
  jump: TrainingJump,
  clock: number,
  record: { newRecord: boolean; previousRecordM: number | null; previousRecordHolder?: string | number },
): JumpStatus {
  return {
    ready: !replaying && nextJumpAllowed(jump.state.logic, clock),
    finished: jump.state.logic.finished,
    phase: jump.state.logic.phase,
    newRecord: record.newRecord,
    previousRecordM: record.previousRecordM,
    previousRecordHolder: record.previousRecordHolder ?? null,
  };
}

/** Tells the screen of a change of the jump's status, once per change; gives the key of what was told. */
function tellStatus(shown: string, tell: (status: JumpStatus) => void, status: JumpStatus): string {
  const key = JSON.stringify(status);
  if (shown !== key) tell(status);
  return key;
}

/** The measurements of the loop, when asked for, over its place on the page. */
function meterFor(overlay: HTMLPreElement | null) {
  if (!overlay) return null;
  const shown = overlay;
  return createJumpDiagnostics((text, stats) => {
    shown.textContent = text;
    // The same numbers for whoever reads them from the page, under the names the statistics have.
    shown.dataset["stats"] = JSON.stringify(stats);
  });
}

/**
 * Runs the training jumps on the hill: steps the simulation at its fixed rate from the player's input, draws
 * each frame, plays the sounds and reports each finished jump. Returns the refs of the elements it draws into,
 * and what starts the jump again.
 */
export function useJumpLoop(options: JumpLoopOptions) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const diagnosticsRef = useRef<HTMLPreElement>(null);
  const controlsRef = useRef<JumpLoopControls>(NO_CONTROLS);
  /** For the screen: always the same object, acting on the loop that runs at the time. */
  const [controls] = useState<JumpLoopControls>(() => ({
    restart: () => controlsRef.current.restart(),
    toggleReplay: () => controlsRef.current.toggleReplay(),
    watchReplay: () => controlsRef.current.watchReplay(),
    endReplay: () => controlsRef.current.endReplay(),
    lastJump: () => controlsRef.current.lastJump(),
    replayPosition: () => controlsRef.current.replayPosition(),
    seekReplay: (frame) => controlsRef.current.seekReplay(frame),
  }));
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const shownStatus = useRef("");
  const { hill } = options;

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!stage || !canvas || !ctx) return undefined;
    const o = () => latest.current;
    const input = o().inputRef.current;
    input.reset();
    // The measurements exist only when asked for; without them the loop reads no clock of its own.
    const meter = meterFor(diagnosticsRef.current);
    const sounds = createJumpSounds(
      () => o().soundRef.current,
      () => o().originalSounds,
    );
    const loop = startRuns(hill, o, canvas, sounds);
    const { lock, runs, interrupt } = loop;
    const publishProbe = jumpProbePublisher(hill.profile.takeoffXM);
    controlsRef.current = runs.controls;
    // Another hill: nothing to watch again yet.
    o().onReplayAvailable(false);
    if (o().live.replay !== null) o().onReplayChange(null);
    const opening = o().initialReplay;
    if (opening) runs.play(opening);

    let picture = makePicture(viewWidthFor(stage.clientWidth, stage.clientHeight));
    /** Where the name of the hill starts, when the pause button lies over that corner. */
    let title: TitlePlace = { insetPx: 0, topPx: null };
    const fit = () => {
      const size = pictureSize(stage.clientWidth, stage.clientHeight, window.devicePixelRatio || 1);
      if (size.widthPx !== picture.fb.width) picture = makePicture(size.widthPx);
      canvas.width = size.widthPx;
      canvas.height = VIEW_HEIGHT_PX;
      canvas.style.width = `${size.cssWidthPx}px`;
      canvas.style.height = `${size.cssHeightPx}px`;
      title = titlePlaceFor(canvas, o().pauseButtonRef.current, size.widthPx);
    };
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(stage);

    // A hidden tab stops animation frames, so the continuous sounds are hushed right away.
    const onVisibility = () => {
      meter?.discardNext();
      if (!document.hidden) return;
      sounds.hush();
      interrupt();
    };
    document.addEventListener("visibilitychange", onVisibility);

    let acc = 0;
    let last = performance.now();
    let raf = 0;
    let firstFrameMarked = false;
    const frame = (now: number) => {
      const { live, pausedRef, tiltRef } = o();
      const view = runs.replaying() ? live.replay : null;
      const paused = pausedRef.current || view?.paused === true;
      const plan = planSteps(acc, paused ? 0 : ((now - last) / 1000) * (view?.speed ?? 1));
      last = now;
      acc = plan.accumulatorS;
      const tilt = tiltRef.current;
      if (tilt.on && tilt.pitch !== null) {
        // The phone is followed while the game is paused too, so what it did meanwhile does not arrive at once.
        const turned = tiltStep(tilt.follow, tilt.pitch, sensitivityGain(live.settings.sensitivity.tilt));
        tilt.follow = turned.state;
        // A replay takes no hands, so nothing piles up for the jump after it.
        if (plan.steps > 0 && !runs.replaying()) input.addMotion(turned.motion);
      }
      meter?.stepsBegin();
      const current = runs.current();
      current.step(plan.steps);
      meter?.stepsEnd();
      const { over, clock } = current.settle(paused);
      const record = current.now();
      shownStatus.current = tellStatus(
        shownStatus.current,
        o().onJumpStatus,
        jumpStatusOf(runs.replaying(), record.jump, clock, record),
      );
      publishProbe?.(record.jump.state);
      const pause = pausedRef.current || document.hidden ? "menu" : view?.paused === true ? "toolbar" : null;
      sounds.play(record.jump.state, record.newRecord, pause);
      meter?.drawBegin();
      // Read each frame: the areas and buttons come and go with a replay and the result, which resize nothing.
      const hintSpanPx = live.controls === "touch" ? hintSpanFor(canvas, picture.fb.width) : undefined;
      const afterJumpTopPx = live.controls !== "mouse" ? afterJumpTopFor(canvas, picture.fb.width) : undefined;
      const v = { ...record, over, clock, title, hintSpanPx, afterJumpTopPx, replay: view, ...lookOf(runs, live) };
      drawFrame(picture, hill, live, v);
      ctx.putImageData(picture.image, 0, 0);
      meter?.frameEnd(now, plan, paused);
      if (!firstFrameMarked) {
        firstFrameMarked = true;
        markOnce(MARK_FIRST_JUMP_FRAME);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const stopInput = listenToPlayerInput(canvas, input, inputHandlers(o, loop, canvas));
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      cancelAnimationFrame(raf);
      // The engine may outlive this screen: the wind, the skis and the original's samples end with it, and a short
      // sound of the own set already started rings out.
      sounds.hush();
      resize.disconnect();
      controlsRef.current = NO_CONTROLS;
      stopInput();
      lock.dispose();
    };
  }, [hill]);

  return { stageRef, canvasRef, diagnosticsRef, controls };
}
