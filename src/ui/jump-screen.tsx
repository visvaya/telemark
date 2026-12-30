import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";
import type { ContestJumpHud } from "../game/competition-board";
import type { DisqualificationRule } from "../game/competition";
import { originalHillNumber, type HillChoice } from "../game/hill-choice";
import type { Outfit } from "../game/outfit";
import { pickScenery } from "../game/scenery";
import { newSeed } from "../game/training-session";
import type { OfflineState } from "../pwa/offline-state";
import { PHASE, type PointsRule } from "../sim/jump-logic";
import type { HillRecord, Settings } from "../storage/save-data";
import type { ControlScheme, RecordSave } from "../render/jump-view";
import { UI_TEXT } from "../text/ui-text";
import { coverConsentBar } from "./consent-bar";
import { typeset } from "./typeset";
import { useNowPlaying } from "./now-playing";
import { ChallengeExit, useChallengeStage, type ChallengeJumpView } from "./challenge-exit";
import { AfterJumpHints } from "./jump-overlays";
import { nextReplaySpeed, replayNote, type JumpRecording, type ReplaySource, type ReplayView } from "./jump-replay";
import { RecordBand } from "./record-band";
import { handOverRpl } from "./rpl-handover";
import { ownEntry } from "./shelf-replays";
import { RPL_EXPORT_OFFERED, rplExportable } from "./rpl-export";
import { HeldVeil, heldNote, useGoOn } from "./held-veil";
import type { FinishedJump, JumpLoopControls } from "./jump-runs";
import type { KeepOutcome } from "./use-replay-shelf";
import type { JumpResult } from "./jump-round";
import {
  KeepNote,
  PauseButton,
  ScreenMenu,
  ScreenPicture,
  ScreenTouchArea,
  SkipButton,
  type PadPhase,
} from "./jump-screen-view";
import { ReplayControls } from "./replay-controls";
import type { PadAction } from "./touch-pad";
import { useEntryFocus } from "./use-entry-focus";
import { useJumpLoop, type JumpStatus } from "./use-jump-loop";
import { useNote } from "./use-note";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";
import { usePauseMenu } from "./use-pause-menu";
import { ScreenNote, useScreenNote } from "./screen-note";
import type { PageSounds } from "./use-sound-engine";
import { useSteering } from "./use-steering";

interface Props {
  hill: HillChoice;
  record: HillRecord | undefined;
  /** How storing the latest new record went, said in the band above the result bar. */
  recordSave: RecordSave;
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  onFinished: (result: JumpResult, recording: JumpRecording) => void;
  /** The hills the menu offers, with their records, and what choosing one does. */
  hills: readonly HillChoice[];
  records: Readonly<Record<string, HillRecord>>;
  onPickHill: (hill: HillChoice) => void;
  /** Leaves the training for the main menu. */
  onExit: () => void;
  /** Leaves for the replay screen, to choose another replay of the original. */
  onOpenReplays: () => void;
  /** Whether the picture takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
  /** Whether the frames of the jump are measured and the measurements shown over the picture. */
  diagnostics: boolean;
  /** Whether a question stands over the screen and takes the focus and the pointer. */
  covered?: boolean;
  /** A replay of the original game to play as the screen opens; the training on the hill follows it. */
  openingReplay: ReplaySource | null;
  /** A note shown over the opening replay, such as why it was not added to the list. */
  openingNote: string;
  /** Keeps the last jump on the shelf of replays; says what became of it. */
  onKeepJump: (jump: FinishedJump) => KeepOutcome;
  /** The replay of the hill's record, run beside each training jump as a ghost; null for none. */
  recordGhost: ReplaySource | null;
  /** Whether a newer release waits, told in the menu next to the version. */
  offline: OfflineState | null;
  /** A jump of a competition, in place of the training; absent in training. */
  contest?: ContestJump;
  /** A jump of the daily challenge, in place of the training. */
  challenge?: ChallengeJumpView;
  /** What the menu of a replay calls its way to `onOpenReplays`, where that leads elsewhere than the replays. */
  otherReplayLabel?: string | undefined;
  sounds: PageSounds;
  /** Receives what the browser's back gesture does on this screen; null when the screen leaves. */
  setEscapeAction: (action: BackAction | null) => void;
}

/** What a back gesture does: what Escape does, or with `keepOpen` only makes sure the menu is open. */
export type BackAction = (keepOpen: boolean) => void;

/** A jump of a competition: who jumps, in which colours, and what happens after it. */
export interface ContestJump {
  /** The name for the bar of the picture, with the round. */
  hudName: string;
  outfit: Outfit;
  /** The jumper leads the World Cup: the original's yellow torso, from the second competition on. */
  leader: boolean;
  /** A computer jumper's jump, played from its inputs; null for a player's jump. */
  cpu: ReplaySource | null;
  /** Goes on to the next jumper, once; false while the jump has no result to go on with. */
  onNext: () => boolean;
  /** Leaves for the menu with the competition kept, after the player chose so. */
  onLeave: () => void;
  /** What the picture shows of the competition: the points needed to lead, the total and the place after it. */
  hud: ContestJumpHud;
  /** The jumper as a hill record keeps one. */
  holder: string | number;
  /** The competition's scoring rule. */
  disqualification: DisqualificationRule;
  /** How the competition counts its points, whatever the setting says since it started. */
  pointsRule: PointsRule;
}

interface ActionsSource {
  onward: boolean;
  replayAvailable: boolean;
  keys: boolean;
  onAgain: () => void;
  onWatchReplay: () => void;
  onChangeHill?: (() => void) | undefined;
}

const JUMP_TEXT = () => UI_TEXT.jumpScreen;
const LANDSCAPE_QUERY = "(orientation: landscape)";
const NOTHING_KEPT = { text: "", scene: -1 };
const NOTHING_SAID: JumpStatus = {
  ready: false,
  finished: false,
  phase: PHASE.gate,
  newRecord: false,
  previousRecordM: null,
  previousRecordHolder: null,
};

/** The way on after a jump, which acts once however many presses or keys ask for it; null where there is none. */
function useNextOnce(onNext: (() => boolean) | null): (() => void) | null {
  const done = useRef(false);
  const latest = useRef(onNext);
  useEffect(() => {
    latest.current = onNext;
  });
  const [next] = useState(() => () => {
    if (done.current) return;
    // Latched only once the jump was taken on; a press before its result is known does nothing.
    done.current = latest.current?.() ?? false;
  });
  return onNext ? next : null;
}

/** The way on of a competition jump, or back to the challenge after one of its jumps. */
function onNextOf({ contest, challenge }: Props): (() => boolean) | null {
  if (contest) return contest.onNext;
  if (!challenge) return null;
  return () => {
    challenge.onDone();
    return true;
  };
}

/** What the menu's leaving choice does and what it says in a competition or a challenge. */
function menuOfContest(props: Props, run: ReturnType<typeof useChallengeStage>) {
  const { contest, challenge } = props;
  return {
    onExit: props.onExit,
    contest: contest !== undefined || challenge !== undefined,
    abandon: contest ? (
      <button type="button" className="row pixel-button" onClick={contest.onLeave}>
        {UI_TEXT.competition.leaveJump}
      </button>
    ) : challenge ? (
      <ChallengeExit stage={run.stage} onDone={challenge.onDone} />
    ) : null,
  };
}

/**
 * What a competition or the daily challenge changes on the jump screen: the competitor's colours, the way on after
 * the jump, and the menu's way out. In training all of it stays as it was.
 */
function useContestJump(props: Props) {
  const { contest, challenge } = props;
  const run = useChallengeStage(challenge);
  // A competitor jumps in colours of their own and by the competition's counting of points; a computer jumper needs
  // no hints on what to press.
  const settings = contest
    ? {
        ...props.settings,
        outfit: contest.outfit,
        pointsRule: contest.pointsRule,
        hillHints: props.settings.hillHints && contest.cpu === null,
      }
    : props.settings;
  const contestNext = useNextOnce(onNextOf(props));
  const cpu = contest?.cpu ?? null;
  const live = {
    contestNext,
    jumperName: contest?.hudName ?? challenge?.name ?? null,
    contestCpu: cpu !== null,
    contestHud: contest?.hud ?? null,
    contestDisqualification: contest?.disqualification ?? null,
    contestLeader: contest?.leader ?? false,
    challenge: run.hooks,
  };
  return {
    settings,
    contestNext,
    cpu,
    menuProps: menuOfContest(props, run),
    live,
    competing: contest !== undefined || challenge !== undefined,
  };
}

/** Enter skips a watched computer jump or goes on after a competition jump, once per press, outside controls. */
function useSkipKey(skip: (() => void) | null): void {
  useEffect(() => {
    if (!skip) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if ((e.code !== "Enter" && e.code !== "NumpadEnter") || e.repeat) return;
      const target = e.target;
      if (target instanceof HTMLElement && target.closest("button, input, select, a")) return;
      e.preventDefault();
      skip();
    };
    globalThis.addEventListener("keydown", onKey);
    return () => globalThis.removeEventListener("keydown", onKey);
  }, [skip]);
}

/** Why the last jump was not kept, as the player is told. */
function keepRefusedText(refused: NonNullable<KeepOutcome["refused"]>): string {
  if (refused === "notReady") return UI_TEXT.replays.notReady;
  if (refused === "alreadyKept") return UI_TEXT.jumpScreen.replay.alreadyKept;
  return typeset(UI_TEXT.replays[refused]);
}

/** What the player is told after asking to keep the last jump. */
function keepNoteOf(outcome: KeepOutcome): string {
  if (outcome.refused !== null) return keepRefusedText(outcome.refused);
  const { keptLast } = UI_TEXT.jumpScreen.replay;
  return outcome.removed === 0
    ? keptLast
    : [keptLast, typeset(UI_TEXT.replays.olderRemoved(outcome.removed))].join(UI_TEXT.punctuation.sentenceGap);
}

/**
 * The look of the hill, drawn once per visit (not per jump) from its own seed, and whether the player chose another
 * kind of look during the visit; until then a replay shows the look its jump had.
 */
function useVisitScenery(choice: Settings["scenery"], weather: Settings["weather"]) {
  const [visitSeed] = useState(newSeed);
  const [entry] = useState({ choice, weather });
  const scenery = useMemo(() => pickScenery(choice, visitSeed, weather), [choice, visitSeed, weather]);
  return { scenery, sceneryChosen: choice !== entry.choice || weather !== entry.weather };
}

/**
 * Keeps the last jump that ended and leaves a note of what became of it. The note stays until the menu opens or
 * closes, or the jump says something new. An opening note stays for the whole opening replay.
 */
function useKeepLastJump(
  loop: JumpLoopControls,
  onKeepJump: Props["onKeepJump"],
  menuOpen: boolean,
  said: string,
  replay: ReplayView | null,
  openingNote: string,
) {
  const [kept, setKept] = useNote(NOTHING_KEPT);
  const [seen, setSeen] = useState({ menuOpen, said, scene: 0 });
  if (seen.menuOpen !== menuOpen || seen.said !== said) setSeen({ menuOpen, said, scene: seen.scene + 1 });
  const { scene } = seen;
  const onKeepLast = () => {
    const jump = loop.lastJump();
    if (jump) setKept({ text: keepNoteOf(onKeepJump(jump)), scene });
  };
  const keptNote = kept.scene === scene ? kept.text : "";
  return { keepNote: replayNote(replay, typeset(openingNote), keptNote), onKeepLast };
}

interface LoopSetup {
  props: Props;
  settings: Settings;
  controls: ControlScheme;
  look: ReturnType<typeof useVisitScenery>;
  steering: ReturnType<typeof useSteering>;
  pause: ReturnType<typeof usePauseMenu>;
  escapeMenu: () => void;
  contestLive: ReturnType<typeof useContestJump>["live"];
  replay: ReplayView | null;
  setReplay: Dispatch<SetStateAction<ReplayView | null>>;
  setAnnouncement: (text: string) => void;
  setReplayAvailable: (available: boolean) => void;
  setStatus: (status: JumpStatus) => void;
  keepLastRef: RefObject<() => void>;
}

/** The loop of jumps of the screen, its refs and what it is told of the screen. */
function useScreenLoop(o: LoopSetup) {
  const {
    stageRef,
    canvasRef,
    diagnosticsRef,
    controls: loop,
  } = useJumpLoop({
    hill: o.props.hill,
    live: {
      onFinished: o.props.onFinished,
      record: o.props.record,
      recordSave: o.props.recordSave,
      settings: o.settings,
      controls: o.controls,
      ...o.look,
      replay: o.replay,
      ghost: o.props.recordGhost,
      ...o.contestLive,
    },
    inputRef: o.steering.inputRef,
    tiltRef: o.steering.tiltRef,
    resetHands: o.steering.resetHands,
    soundRef: o.props.sounds.soundRef,
    originalSounds: o.props.sounds.original,
    pausedRef: o.pause.pausedRef,
    covered: o.props.covered === true,
    hold: o.pause.hold,
    pauseButtonRef: o.pause.pauseButtonRef,
    openMenu: o.pause.openMenu,
    escapeMenu: o.escapeMenu,
    keepLast: () => o.keepLastRef.current(),
    announce: o.setAnnouncement,
    onReplayAvailable: o.setReplayAvailable,
    onReplayChange: o.setReplay,
    onJumpStatus: o.setStatus,
    initialReplay: o.props.contest?.cpu ?? o.props.openingReplay,
  });
  return { stageRef, canvasRef, diagnosticsRef, loop };
}

/** The buttons of the picture's hints and of the touch areas after a jump. */
function jumpActions(p: {
  loop: JumpLoopControls;
  contestNext: (() => void) | null;
  replayAvailable: boolean;
  competing: boolean;
  keys: boolean;
  enabled: boolean;
  onChangeHill: () => void;
}): ActionsSource {
  const whenReady = (act: () => void) => () => {
    if (p.enabled) act();
  };
  return {
    onward: p.competing,
    replayAvailable: p.replayAvailable,
    keys: p.keys,
    onAgain: whenReady(() => {
      if (p.contestNext) p.contestNext();
      else p.loop.restart();
    }),
    onWatchReplay: whenReady(() => p.loop.watchReplay()),
    onChangeHill: p.competing ? undefined : whenReady(p.onChangeHill),
  };
}

/** The two actions of the touch areas after a jump, where the phone is upright. */
function zoneActions(actions: ActionsSource, afterJump: boolean): { left?: PadAction; right?: PadAction } {
  if (!afterJump) return {};
  return {
    left: {
      main: true,
      label: actions.onward ? JUMP_TEXT().continue : JUMP_TEXT().again,
      onActivate: actions.onAgain,
    },
    right: {
      label: UI_TEXT.hills.watchRecord,
      disabled: !actions.replayAvailable,
      onActivate: actions.onWatchReplay,
    },
  };
}

/** The export of the replay being watched, and the note of what became of it. */
function useReplayExport(
  p: Props,
  loop: JumpLoopControls,
  replay: ReplayView | null,
  touch: boolean,
  menuOpen: boolean,
): { note: ReactNode; canExport: boolean; onExport: () => void; clear: () => void } {
  const [shown, setShown] = useState({ note: "", replay, menuOpen });
  const generation = useRef(0);
  const stale = shown.replay !== replay || shown.menuOpen !== menuOpen;
  const clear = useCallback(() => {
    generation.current += 1;
    setShown({ note: "", replay, menuOpen });
  }, [replay, menuOpen]);
  // Another action takes the note away; an answer for a view since left is ignored.
  if (stale) setShown({ note: "", replay, menuOpen });
  const entryOf = () => {
    if (replay === null) return undefined;
    const source = replay.origin === "original" ? p.openingReplay?.entry : undefined;
    const last = replay.origin === "own" ? loop.lastJump() : null;
    return source ?? (last ? ownEntry("kept", p.hill, last, new Date()) : undefined);
  };
  const canExport =
    replay !== null &&
    RPL_EXPORT_OFFERED &&
    (replay.origin === "original"
      ? p.openingReplay?.entry !== undefined && rplExportable(p.openingReplay.entry)
      : originalHillNumber(p.hill.id) !== null);
  const onExport = () => {
    const entry = entryOf();
    if (!canExport || !entry) return;
    const at = ++generation.current;
    setShown({ note: "", replay, menuOpen });
    void handOverRpl(entry, p.hills, touch, (text) => {
      if (generation.current !== at) return;
      setShown({ note: typeset(text), replay, menuOpen });
    });
  };
  return {
    note: (
      <p className="note replay-note" role="status">
        {stale ? "" : shown.note}
      </p>
    ),
    canExport,
    onExport,
    clear,
  };
}

/** The question about tilting stops the jump at once, before the player starts; once per visit. */
function useAskAboutTilt(
  steering: { tiltQuestion: boolean; answerTiltQuestion: (yes: boolean) => void },
  jumping: boolean,
  menu: { menuOpen: boolean; openMenu: () => void },
) {
  const question = steering.tiltQuestion;
  const askedRef = useRef(false);
  const yesRef = useRef<HTMLButtonElement>(null);
  const { menuOpen, openMenu } = menu;
  useEffect(() => {
    if (!question || !jumping || askedRef.current) return;
    askedRef.current = true;
    openMenu();
  }, [question, jumping, openMenu]);
  useEffect(() => {
    if (menuOpen && question && jumping) yesRef.current?.focus();
  }, [menuOpen, question, jumping]);
  return { tiltQuestion: question, onTiltAnswer: steering.answerTiltQuestion, tiltYesRef: yesRef };
}

/** The picture takes the focus when the screen appears, and when the menu closes over a replay. */
function usePictureFocus(
  picture: RefObject<HTMLCanvasElement | null>,
  entry: boolean,
  menuOpen: boolean,
  afterMenu: boolean,
) {
  useEntryFocus(picture, entry);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !menuOpen && afterMenu) picture.current?.focus();
    wasOpen.current = menuOpen;
  }, [picture, menuOpen, afterMenu]);
}

/** The accessible name of the picture: the hill, and what the player has in hand. */
const pictureLabelOf = (hill: HillChoice, controls: ControlScheme, contest: boolean, letters: boolean): string =>
  UI_TEXT.jumpScreen.canvas(UI_TEXT.hillLabel(hill.name, hill.kPointM), controls, contest, letters);

/** The classes of the screen: how it is played, and what is over the picture or under it. */
function gameClass(c: { touch: boolean; controls: string; menuOpen: boolean; replaying: boolean; result: boolean }) {
  return [
    "game",
    c.touch && "touch",
    c.controls !== "touch" && "wide",
    c.menuOpen && "menu-open",
    c.replaying && "replaying",
    c.result && "result",
  ]
    .filter(Boolean)
    .join(" ");
}

/** Escape on the jump screen, handed to the back gesture too, drops what the hands did while the jump stood still. */
function useEscapeMenu(
  register: Props["setEscapeAction"],
  { openMenu, escapeMenu }: Pick<ReturnType<typeof usePauseMenu>, "openMenu" | "escapeMenu">,
  pausedRef: RefObject<boolean>,
  resetHands: () => void,
) {
  const escape = useCallback(() => {
    if (pausedRef.current) resetHands();
    escapeMenu();
  }, [pausedRef, resetHands, escapeMenu]);
  useEffect(() => {
    register((keepOpen) => (keepOpen ? openMenu() : escape()));
    return () => register(null);
  }, [register, openMenu, escape]);
  return escape;
}

/** The buttons of the pause menu, collected from the screen's state and actions. */
function menuSpec(p: {
  props: Props;
  menu: ReturnType<typeof usePauseMenu>;
  steering: ReturnType<typeof useSteering>;
  loop: JumpLoopControls;
  replay: ReplayView | null;
  cpu: boolean;
  contestNext: (() => void) | null;
  replayAvailable: boolean;
  keepLast: { keepNote: string; onKeepLast: () => void };
  setReplay: Dispatch<SetStateAction<ReplayView | null>>;
  menuProps: ReturnType<typeof useContestJump>["menuProps"];
  tiltAsk: ReturnType<typeof useAskAboutTilt>;
  onSettings: (change: Partial<Settings>) => void;
}) {
  const close = p.menu.closeMenu;
  return {
    panel: p.menu.panel,
    onPanel: p.menu.setPanel,
    headingRef: p.menu.panelHeadingRef,
    resumeRef: p.menu.resumeButtonRef,
    touch: false,
    controls: p.steering.controls,
    hills: p.props.hills,
    records: p.props.records,
    onPickHill: (picked: HillChoice) => {
      if (picked.id === p.props.hill.id) p.loop.restart();
      close();
      p.props.onPickHill(picked);
    },
    onResume: () => p.menu.closeMenu(),
    onAgain: () => {
      p.loop.restart();
      close();
    },
    settings: p.props.settings,
    onSettings: p.onSettings,
    sounds: p.props.sounds,
    tiltOn: p.steering.tiltOn,
    onToggleTilt: p.steering.toggleTilt,
    tiltNote: p.steering.tiltNote,
    replay: p.replay,
    computerJump: p.cpu,
    replayAvailable: p.replayAvailable,
    onWatchReplay: () => {
      p.loop.watchReplay();
      close();
    },
    onReplaySpeed: () => p.setReplay((view) => view && { ...view, speed: nextReplaySpeed(view.speed) }),
    onReplayFromStart: () => {
      p.loop.restart();
      close();
    },
    onReplayEnd: () => {
      p.loop.endReplay();
      close();
    },
    onKeepLast: p.cpu ? undefined : p.keepLast.onKeepLast,
    keepNote: p.keepLast.keepNote,
    offline: p.props.offline,
    onOtherReplay: p.props.onOpenReplays,
    otherReplayLabel: p.props.otherReplayLabel,
    ...p.tiltAsk,
    ...p.menuProps,
  };
}

/** The states, the steering, the menu and the loop of the jump screen. */
function useJumpSetup(props: Props) {
  const { settings, contestNext, cpu, menuProps, live: contestLive, competing } = useContestJump(props);
  const [announcement, setAnnouncement] = useNote("");
  const [replay, setReplay] = useState<ReplayView | null>(null);
  const [replayAvailable, setReplayAvailable] = useState(false);
  const [status, setStatus] = useState<JumpStatus>(NOTHING_SAID);
  const touch = useMediaQuery(TOUCH_QUERY);
  const landscape = useMediaQuery(LANDSCAPE_QUERY);
  const steering = useSteering(touch, settings, props.onSettings);
  const menu = usePauseMenu();
  const { pausedRef, pauseButtonRef, heldButtonRef } = menu;
  const escapeMenu = useEscapeMenu(props.setEscapeAction, menu, pausedRef, steering.resetHands);
  const look = useVisitScenery(settings.scenery, settings.weather);
  const keepLastRef = useRef<() => void>(() => undefined);
  const { stageRef, canvasRef, diagnosticsRef, loop } = useScreenLoop({
    props,
    settings,
    controls: steering.controls,
    look,
    steering,
    pause: menu,
    escapeMenu,
    contestLive,
    replay,
    setReplay,
    setAnnouncement,
    setReplayAvailable,
    setStatus,
    keepLastRef,
  });
  return {
    contestNext,
    cpu,
    menuProps,
    competing,
    settings,
    announcement,
    replay,
    setReplay,
    replayAvailable,
    status,
    touch,
    landscape,
    steering,
    menu,
    pausedRef,
    pauseButtonRef,
    heldButtonRef,
    look,
    keepLastRef,
    stageRef,
    canvasRef,
    diagnosticsRef,
    loop,
  };
}

/** What the screen derives from the setup: the actions after a jump, the replay, the keep note and the hints. */
function useJumpDerived(props: Props, s: ReturnType<typeof useJumpSetup>) {
  const { hill } = props;
  const { settings, replay, status, touch, landscape, steering, menu, loop, cpu, competing } = s;
  const watchingReplay = replay !== null && cpu === null;
  usePictureFocus(s.canvasRef, props.focusOnEntry, menu.menuOpen, replay !== null && !touch);
  const { training, challenge } = UI_TEXT.nowPlaying;
  useNowPlaying(
    (props.contest ? UI_TEXT.pageTitle.competition : props.challenge ? challenge : training)(
      UI_TEXT.hillLabel(hill.name, hill.kPointM),
    ),
  );
  // Once the jump is scored it is over: the touch zones show its actions while the jumper may still slide out,
  // but the actions themselves wait for the next jump to be allowed, as they did before.
  const afterJump = replay === null && (status.finished || status.phase >= PHASE.outrun);
  useSkipKey(
    s.contestNext && !menu.menuOpen && props.covered !== true && (cpu !== null || status.ready) ? s.contestNext : null,
  );
  const keepLast = useKeepLastJump(loop, props.onKeepJump, menu.menuOpen, s.announcement, replay, props.openingNote);
  const keepLastRef = s.keepLastRef;
  useEffect(() => {
    keepLastRef.current = keepLast.onKeepLast;
  });
  const openHills = () => menu.openPanel("hills");
  const actions = jumpActions({
    loop,
    contestNext: s.contestNext,
    replayAvailable: s.replayAvailable && !cpu,
    competing,
    keys: !touch && props.settings.letterShortcuts,
    enabled: status.ready,
    onChangeHill: openHills,
  });
  const zones = steering.controls === "touch" ? zoneActions(actions, afterJump) : {};
  const exporter = useReplayExport(props, loop, replay, touch, menu.menuOpen);
  const tiltAsk = useAskAboutTilt(steering, replay === null, menu);
  const { waiting, goOn, resume } = useGoOn(menu, steering, s.canvasRef);
  const screenNote = useScreenNote(touch, replay === null, steering.tiltNote);
  const padPhase: PadPhase = afterJump
    ? "after"
    : status.phase === PHASE.gate
      ? "gate"
      : status.phase === PHASE.inrun || status.phase === PHASE.crouch
        ? "takeoff"
        : "flight";
  return {
    watchingReplay,
    afterJump,
    keepLast,
    openHills,
    actions,
    zones,
    exporter,
    tiltAsk,
    waiting,
    goOn,
    resume,
    padPhase,
    screenNote,
    showHints: afterJump && (!touch || landscape || steering.controls !== "touch"),
    pictureLabel: pictureLabelOf(hill, steering.controls, competing, settings.letterShortcuts),
  };
}

/** The props of the controls shown while a replay plays. */
function replayPanel(p: {
  props: Props;
  replay: ReplayView;
  loop: JumpLoopControls;
  s: ReturnType<typeof useJumpSetup>;
  d: ReturnType<typeof useJumpDerived>;
}) {
  const { props, replay, loop, s, d } = p;
  const clear = d.exporter.clear;
  return {
    replay,
    position: loop.replayPosition,
    onSeek: (frame: number) => {
      clear();
      loop.seekReplay(frame);
    },
    slider: s.settings.replays.slider,
    onTogglePause: () => {
      clear();
      loop.toggleReplay();
    },
    onSpeed: () => {
      clear();
      s.setReplay((view) => view && { ...view, speed: nextReplaySpeed(view.speed) });
    },
    onFromStart: () => {
      clear();
      loop.restart();
    },
    onKeep:
      replay.origin === "own"
        ? () => {
            clear();
            d.keepLast.onKeepLast();
          }
        : undefined,
    onExport: d.exporter.canExport ? d.exporter.onExport : undefined,
    onBack:
      replay.origin === "own"
        ? () => {
            clear();
            loop.endReplay();
          }
        : () => {
            clear();
            props.onOpenReplays();
          },
    backLabel: replay.origin === "own" ? JUMP_TEXT().replay.end : (props.otherReplayLabel ?? JUMP_TEXT().replay.other),
    onJumpHere:
      replay.origin === "original"
        ? () => {
            clear();
            loop.endReplay();
          }
        : undefined,
    note: d.exporter.note,
  };
}

/** The training on one hill: the picture of the jump, the touch zones on a phone, and the menu. */
export function JumpScreen(props: Props) {
  const s = useJumpSetup(props);
  const d = useJumpDerived(props, s);
  const { steering, menu, loop, replay, status, touch, landscape, cpu } = s;
  // A question drawn over the paused menu leaves it open, with the focus back on its main action.
  const wasCovered = useRef(false);
  useEffect(() => {
    if (wasCovered.current && props.covered !== true && menu.menuOpen) menu.resumeButtonRef.current?.focus();
    wasCovered.current = props.covered === true;
  }, [props.covered, menu.menuOpen, menu.resumeButtonRef]);
  const notesInTouch = touch && replay === null;
  const heldInTouch = d.waiting && notesInTouch && !landscape;
  const screenNoteText = menu.menuOpen ? "" : d.screenNote;
  const keepNoteText = menu.menuOpen ? "" : d.keepLast.keepNote;
  const notes = (
    <>
      <ScreenNote text={screenNoteText} />
      <KeepNote text={keepNoteText} />
      {heldInTouch && <p className="held-note">{heldNote(touch)}</p>}
    </>
  );
  const overlays = (
    <>
      {status.finished && status.newRecord && (
        <RecordBand
          recordSave={replay === null && !cpu ? props.recordSave : null}
          previousRecordM={status.previousRecordM}
          previousRecordHolder={status.previousRecordHolder}
        />
      )}
      {d.showHints && (
        <AfterJumpHints
          touch={touch}
          {...d.actions}
          onPause={steering.controls === "touch" && landscape ? menu.openMenu : undefined}
        />
      )}
    </>
  );
  return (
    <div
      className={gameClass({
        touch,
        controls: steering.controls,
        menuOpen: menu.menuOpen,
        replaying: replay !== null,
        result: d.afterJump,
      })}
      ref={coverConsentBar}
    >
      <PauseButton
        touch={touch}
        menuOpen={menu.menuOpen}
        replayMenu={touch && d.watchingReplay}
        buttonRef={s.pauseButtonRef}
        onPause={menu.openMenu}
      />
      <ScreenPicture
        stageRef={s.stageRef}
        canvasRef={s.canvasRef}
        diagnosticsRef={s.diagnosticsRef}
        label={d.pictureLabel}
        inert={menu.menuOpen}
        overlays={overlays}
        keepNote={notesInTouch ? null : <KeepNote text={keepNoteText} />}
        skip={cpu && s.contestNext && !menu.menuOpen ? <SkipButton onSkip={s.contestNext} touch={touch} /> : null}
        diagnostics={props.diagnostics}
      />
      {d.watchingReplay && replay !== null ? (
        <ReplayControls inert={menu.menuOpen} {...replayPanel({ props, replay, loop, s, d })} />
      ) : (
        touch &&
        replay === null && (
          <ScreenTouchArea
            steering={steering}
            inert={menu.menuOpen || d.waiting}
            leftAction={d.zones.left}
            rightAction={d.zones.right}
            afterJump={d.afterJump}
            phase={d.padPhase}
            zones={steering.controls === "touch"}
            landscape={landscape}
            competing={s.competing}
            onChangeHill={d.openHills}
            notes={notes}
          />
        )
      )}
      <ScreenMenu
        {...menuSpec({
          props,
          menu,
          steering,
          loop,
          replay,
          cpu: cpu !== null,
          contestNext: s.contestNext,
          replayAvailable: s.replayAvailable,
          keepLast: d.keepLast,
          setReplay: s.setReplay,
          menuProps: s.menuProps,
          tiltAsk: d.tiltAsk,
          onSettings: props.onSettings,
        })}
        menuOpen={menu.menuOpen}
        touch={touch}
        controls={steering.controls}
        onResume={d.resume}
      />
      {!notesInTouch && <ScreenNote text={screenNoteText} />}
      {d.waiting && <HeldVeil touch={touch} buttonRef={s.heldButtonRef} onGoOn={d.goOn} labelOnly={heldInTouch} />}
      <p className="sr-only" aria-live="polite">
        {s.announcement}
      </p>
    </div>
  );
}
