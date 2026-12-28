import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import type { DisqualificationRule } from "../game/competition";
import type { ContestJumpHud } from "../game/competition-board";
import type { HillChoice } from "../game/hill-choice";
import { pickScenery } from "../game/scenery";
import { newSeed } from "../game/training-session";
import type { OfflineState } from "../pwa/offline-state";
import type { Outfit } from "../game/outfit";
import type { PointsRule } from "../sim/jump-logic";
import type { HillRecord, Settings } from "../storage/save-data";
import type { ControlScheme, RecordSave } from "../render/jump-view";
import { UI_TEXT } from "../text/ui-text";
import { coverConsentBar } from "./consent-bar";
import { typeset } from "./typeset";
import { AbandonChoice } from "./abandon-question";
import { ChallengeExit, useChallengeStage, type ChallengeJumpView } from "./challenge-exit";
import { JumpMenu } from "./jump-menu";
import { ReplayBar } from "./replay-bar";
import { nextReplaySpeed, replayNote, type JumpRecording, type ReplaySource, type ReplayView } from "./jump-replay";
import { HeldVeil, useGoOn } from "./held-veil";
import type { FinishedJump, JumpLoopControls } from "./jump-runs";
import type { KeepOutcome } from "./use-replay-shelf";
import type { JumpResult } from "./jump-round";
import { useNowPlaying } from "./now-playing";
import { TouchPad } from "./touch-pad";
import { useEntryFocus } from "./use-entry-focus";
import { useJumpLoop } from "./use-jump-loop";
import { useNote } from "./use-note";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";
import { usePauseMenu } from "./use-pause-menu";
import { ScreenNote } from "./screen-note";
import type { PageSounds } from "./use-sound-engine";
import { useSteering } from "./use-steering";

interface Props {
  hill: HillChoice;
  record: HillRecord | undefined;
  /** How storing the latest new record went, said under it in the picture. */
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
  /** Ends the competition, after the player chose so. */
  onEnd: () => void;
  /** What the picture shows of the competition: the points needed to lead, the total and the place after it. */
  hud: ContestJumpHud;
  /** The jumper as a hill record keeps one. */
  holder: string | number;
  /** The competition's scoring rule. */
  disqualification: DisqualificationRule;
  /** How the competition counts its points, whatever the setting says since it started. */
  pointsRule: PointsRule;
}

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

/** One touch zone of the screen, a half of it for each hand; unseen where the whole screen steers. */
function Zone(p: {
  side: "left" | "right";
  steering: ReturnType<typeof useSteering>;
  inert: boolean;
  replaying: boolean;
}) {
  const { side, steering } = p;
  const zones = steering.controls === "touch";
  return (
    <TouchPad
      side={side}
      inert={p.inert || p.replaying}
      // A replay takes no hands: the zones keep their place, so the picture does not move, and a touch goes
      // through to the picture, which pauses the replay.
      idle={p.replaying}
      hints={zones ? JUMP_TEXT()[side === "left" ? "leftPadHints" : "rightPadHints"] : []}
      label={zones ? JUMP_TEXT()[`${side}Pad`] : JUMP_TEXT()[`${side}PadTilt`]}
      onPress={(finger, down, held, alone) => steering.pressZone(side, finger, down, held, alone)}
      onDrag={(finger, dy) => steering.dragZone(side, finger, dy)}
    />
  );
}

/** The button that skips a watched computer jump: the jump is computed already, so it only moves on. */
function SkipButton({ onSkip, touch }: { onSkip: () => void; touch: boolean }) {
  return (
    <button type="button" className="row pixel-button skip-button" onClick={onSkip}>
      {UI_TEXT.competition.skip}
      {touch ? "" : UI_TEXT.competition.skipKey}
    </button>
  );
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

/**
 * What a competition or the daily challenge changes on the jump screen: the competitor's colours, the way on after
 * the jump, Enter to skip a computer jumper's jump, and the way out with what it costs. In training all of it
 * stays as it was.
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
  const competing = contest !== undefined || challenge !== undefined;
  const menuProps = {
    onExit: props.onExit,
    contest: competing,
    abandon: contest ? (
      <AbandonChoice label={JUMP_TEXT().exit} onLeave={contest.onLeave} onEnd={contest.onEnd} />
    ) : challenge ? (
      <ChallengeExit stage={run.stage} onDone={challenge.onDone} />
    ) : null,
  };
  const live = {
    contestNext,
    jumperName: contest?.hudName ?? challenge?.name ?? null,
    contestCpu: cpu !== null,
    contestHud: contest?.hud ?? null,
    contestDisqualification: contest?.disqualification ?? null,
    contestLeader: contest?.leader ?? false,
    challenge: run.hooks,
  };
  return { settings, contestNext, cpu, menuProps, live, competing };
}

/** Enter skips a watched computer jump, once per press, unless it is meant for a button or a field that has the focus. */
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
  // Shared with the framed notes of the replays screen, so they carry the marks of those notes.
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

const NOTHING_KEPT = { text: "", scene: -1 };

/**
 * Keeps the last jump that ended and leaves a note of what became of it. The note stays, for as long as the player
 * needs to read it, until the next thing happens: the menu opens or closes, or the jump says something new. An
 * opening note stays for the whole opening replay, and is not shown over the player's own replay after it.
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
  // Each opening and closing of the menu and each new announcement is a new scene, so neither a menu opened again
  // nor a later jump that says the same words brings the note back.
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

const JUMP_TEXT = () => UI_TEXT.jumpScreen;

/** What the replay buttons of the menu do; each closes the menu, apart from the tempo. */
function replayHandlers(
  loop: JumpLoopControls,
  closeMenu: () => void,
  setReplay: Dispatch<SetStateAction<ReplayView | null>>,
) {
  const thenClose = (act: (c: JumpLoopControls) => void) => () => {
    act(loop);
    closeMenu();
  };
  return {
    onWatchReplay: thenClose((c) => c.watchReplay()),
    onReplaySpeed: () => setReplay((view) => view && { ...view, speed: nextReplaySpeed(view.speed) }),
    onReplayFromStart: thenClose((c) => c.restart()),
    onReplayEnd: thenClose((c) => c.endReplay()),
  };
}

/**
 * What became of a jump kept with the S key, over the picture; with the menu open the menu says it. It stays
 * mounted while empty, so the live region exists before its text (screen readers miss a region added with it).
 */
function KeepNote({ text }: { text: string }) {
  return (
    <p className="keep-note" role="status">
      {text}
    </p>
  );
}

/** The button that opens the menu: a pause sign, or with a mouse the key that does the same. */
function PauseButton(props: {
  touch: boolean;
  menuOpen: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onPause: () => void;
}) {
  const { touch, menuOpen } = props;
  return (
    <button
      type="button"
      className="pause-button"
      aria-label={touch ? JUMP_TEXT().pause : JUMP_TEXT().pauseKeyName}
      aria-expanded={menuOpen}
      inert={menuOpen}
      ref={props.buttonRef}
      onClick={props.onPause}
    >
      {touch ? (
        <svg viewBox="0 0 6 6" width="18" height="18" shapeRendering="crispEdges" aria-hidden="true">
          <rect x="0" y="0" width="2" height="6" fill="currentColor" />
          <rect x="4" y="0" width="2" height="6" fill="currentColor" />
        </svg>
      ) : (
        // With the mouse captured, or in full screen, the key is the way out: it is what the button says.
        <span aria-hidden="true">{JUMP_TEXT().pauseKey}</span>
      )}
    </button>
  );
}

/**
 * The question about tilting stops the jump at once, before the player starts; once per visit, so after a "back"
 * it waits in the menu, above the buttons, until it is answered.
 */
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
  // After the menu's own focus on its first button (an effect of the pause menu, which runs first).
  useEffect(() => {
    if (menuOpen && question && jumping) yesRef.current?.focus();
  }, [menuOpen, question, jumping]);
  return { tiltQuestion: question, onTiltAnswer: steering.answerTiltQuestion, tiltYesRef: yesRef };
}

/** The open menu covers the screen: it is a dialog with a name, and what is behind it is inert. */
const dialogProps = (menuOpen: boolean) =>
  menuOpen ? { role: "dialog", "aria-modal": true, "aria-label": JUMP_TEXT().menuName } : {};

/**
 * The picture takes the focus when the screen appears (`entry`), and when the menu closes over a replay where there
 * is a keyboard (`afterMenu`): Space there pauses the replay, while on the pause button it would open the menu again.
 */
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
function gameClass(c: { touch: boolean; controls: string; menuOpen: boolean; replaying: boolean; bar: boolean }) {
  const classes = [
    "game",
    c.touch && "touch",
    c.controls !== "touch" && "wide",
    c.menuOpen && "menu-open",
    c.replaying && "replaying",
    c.bar && "with-bar",
  ];
  return classes.filter(Boolean).join(" ");
}

/**
 * Escape on the jump screen, handed to the app's back gesture too while the screen is shown. Like the menu's own
 * button, it drops what the hands did while the jump stood still.
 */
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

/** The training on one hill: the picture of the jump, the touch zones on a phone, and the menu. */
export function JumpScreen(props: Props) {
  const { hill, onSettings } = props;
  const { settings, contestNext, cpu, menuProps, live: contestLive, competing } = useContestJump(props);
  const [announcement, setAnnouncement] = useNote("");
  /** How the replay is being watched; null while jumping. */
  const [replay, setReplay] = useState<ReplayView | null>(null);
  const [replayAvailable, setReplayAvailable] = useState(false);
  const touch = useMediaQuery(TOUCH_QUERY);
  const steering = useSteering(touch, settings, onSettings);
  const { controls, tiltOn } = steering;
  const { pausedRef, panelHeadingRef, pauseButtonRef, resumeButtonRef, heldButtonRef, ...menu } = usePauseMenu();
  const escapeMenu = useEscapeMenu(props.setEscapeAction, menu, pausedRef, steering.resetHands);
  const look = useVisitScenery(settings.scenery, settings.weather);
  const ghost = props.recordGhost;
  const {
    stageRef,
    canvasRef,
    diagnosticsRef,
    controls: loop,
  } = useJumpLoop({
    hill,
    live: {
      onFinished: props.onFinished,
      record: props.record,
      recordSave: props.recordSave,
      settings,
      controls,
      ...look,
      replay,
      ghost,
      ...contestLive,
    },
    inputRef: steering.inputRef,
    tiltRef: steering.tiltRef,
    resetHands: steering.resetHands,
    soundRef: props.sounds.soundRef,
    originalSounds: props.sounds.original,
    pausedRef,
    hold: menu.hold,
    pauseButtonRef,
    openMenu: menu.openMenu,
    escapeMenu,
    // The S key; called only after this render, once the handler below exists.
    keepLast: () => keepLast.onKeepLast(),
    announce: setAnnouncement,
    onReplayAvailable: setReplayAvailable,
    onReplayChange: setReplay,
    initialReplay: cpu ?? props.openingReplay,
  });
  usePictureFocus(canvasRef, props.focusOnEntry, menu.menuOpen, replay !== null && !touch);
  const { training, challenge } = UI_TEXT.nowPlaying;
  const nowPlaying = props.contest ? UI_TEXT.pageTitle.competition : props.challenge ? challenge : training;
  useNowPlaying(nowPlaying(UI_TEXT.hillLabel(hill.name, hill.kPointM)));
  // Not behind the open menu, where Enter is meant for its buttons.
  useSkipKey(cpu && !menu.menuOpen ? contestNext : null);
  const keepLast = useKeepLastJump(loop, props.onKeepJump, menu.menuOpen, announcement, replay, props.openingNote);
  // A computer jumper's competition jump is shown as a jump, without the slider of a replay.
  const bar = replay !== null && settings.replays.slider && cpu === null;
  const tiltAsk = useAskAboutTilt(steering, replay === null, menu);
  const pictureLabel = pictureLabelOf(hill, controls, competing, settings.letterShortcuts);
  const { waiting, goOn, resume } = useGoOn(menu, steering, canvasRef);
  return (
    <div
      className={gameClass({ touch, controls, menuOpen: menu.menuOpen, replaying: replay !== null, bar })}
      ref={coverConsentBar}
    >
      <PauseButton touch={touch} menuOpen={menu.menuOpen} buttonRef={pauseButtonRef} onPause={menu.openMenu} />
      <div className="game-stage" ref={stageRef} inert={menu.menuOpen}>
        <canvas ref={canvasRef} tabIndex={-1} role="img" aria-label={pictureLabel} />
        <KeepNote text={menu.menuOpen ? "" : keepLast.keepNote} />
        {cpu && contestNext && !menu.menuOpen && <SkipButton onSkip={contestNext} touch={touch} />}
        {props.diagnostics && <pre className="jump-diagnostics" aria-hidden="true" ref={diagnosticsRef} />}
      </div>
      {bar && <ReplayBar position={loop.replayPosition} onSeek={loop.seekReplay} inert={menu.menuOpen} />}
      <div className="game-toolbar" {...dialogProps(menu.menuOpen)}>
        <JumpMenu
          panel={menu.panel}
          onPanel={menu.setPanel}
          headingRef={panelHeadingRef}
          menuOpen={menu.menuOpen}
          resumeRef={resumeButtonRef}
          touch={touch}
          controls={controls}
          hills={props.hills}
          records={props.records}
          onPickHill={(picked) => {
            // The hill being jumped starts again; another one replaces this screen.
            if (picked.id === hill.id) loop.restart();
            menu.closeMenu();
            props.onPickHill(picked);
          }}
          onResume={resume}
          onAgain={() => {
            loop.restart();
            menu.closeMenu();
          }}
          replay={replay}
          computerJump={cpu !== null}
          replayAvailable={replayAvailable}
          {...replayHandlers(loop, menu.closeMenu, setReplay)}
          {...keepLast}
          // A watched computer jump is no jump of the player's: there is nothing to keep.
          onKeepLast={cpu ? undefined : keepLast.onKeepLast}
          settings={props.settings}
          onSettings={onSettings}
          sounds={props.sounds}
          tiltOn={tiltOn}
          onToggleTilt={steering.toggleTilt}
          tiltNote={steering.tiltNote}
          {...tiltAsk}
          {...menuProps}
          offline={props.offline}
          onOtherReplay={props.onOpenReplays}
          otherReplayLabel={props.otherReplayLabel}
        />
      </div>
      {touch && <Zone side="left" steering={steering} inert={menu.menuOpen || waiting} replaying={replay !== null} />}
      {touch && <Zone side="right" steering={steering} inert={menu.menuOpen || waiting} replaying={replay !== null} />}
      <ScreenNote touch={touch} jumping={replay === null} tiltNote={steering.tiltNote} hidden={menu.menuOpen} />
      {waiting && <HeldVeil touch={touch} buttonRef={heldButtonRef} onGoOn={goOn} />}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}
