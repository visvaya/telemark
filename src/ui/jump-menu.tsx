import { Fragment, type ReactNode, type RefObject } from "react";
import type { HillChoice } from "../game/hill-choice";
import { versionLabel } from "../game/version";
import type { OfflineState } from "../pwa/offline-state";
import type { ControlScheme } from "../render/jump-view";
import type { HillRecord, Settings } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { HillLists } from "./hill-screen";
import { HowToJump } from "./how-to-jump";
import { UpdateNotice } from "./offline-notice";
import { REPLAY_SPEED_LABEL, type ReplayView } from "./jump-replay";
import { RecordGhostToggle, ReplaySliderToggle } from "./replay-settings";
import { ChosenSoundVolume, SettingsControls } from "./settings-controls";
import { splitRowText } from "./row-text";
import type { MenuPanel } from "./use-pause-menu";
import type { PageSounds } from "./use-sound-engine";

const JUMP_TEXT = () => UI_TEXT.jumpScreen;

interface Props {
  panel: MenuPanel;
  onPanel: (panel: MenuPanel) => void;
  /** Takes the focus when the instructions or the list of hills replace the buttons. */
  headingRef: RefObject<HTMLHeadingElement | null>;
  menuOpen: boolean;
  resumeRef: RefObject<HTMLButtonElement | null>;
  touch: boolean;
  controls: ControlScheme;
  hills: readonly HillChoice[];
  records: Readonly<Record<string, HillRecord>>;
  onPickHill: (hill: HillChoice) => void;
  onResume: () => void;
  onAgain: () => void;
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  /** The sounds in use, for their volume and the button that plays them. */
  sounds: Pick<PageSounds, "original" | "onTest">;
  tiltOn: boolean;
  onToggleTilt: () => void;
  /** A note about the motion sensor, or nothing. */
  tiltNote: string;
  /** Whether the menu asks first whether to lean by tilting the phone (the browser gives the sensor after a tap). */
  tiltQuestion: boolean;
  onTiltAnswer: (yes: boolean) => void;
  /** The question's yes, which takes the focus when the question opens the menu. */
  tiltYesRef: RefObject<HTMLButtonElement | null>;
  onExit: () => void;
  /** A competition jump: no new jump and no other hill from the menu. */
  contest: boolean;
  /** In a competition, the way out with its question before leaving, in place of the exit button. */
  abandon: ReactNode;
  /** How the replay is being watched; null while jumping. */
  replay: ReplayView | null;
  /** Whether what is watched is a computer jumper's jump, which is shown without the slider of a replay. */
  computerJump: boolean;
  /** Whether a finished jump can be watched again. */
  replayAvailable: boolean;
  onWatchReplay: () => void;
  /** Moves the replay to its next tempo. */
  onReplaySpeed: () => void;
  onReplayFromStart: () => void;
  onReplayEnd: () => void;
  /** Leaves a replay of the original for the replay screen, to choose another file. */
  onOtherReplay: () => void;
  /** What that button says where it leads elsewhere. */
  otherReplayLabel?: string | undefined;
  /** Keeps the last jump that ended on the shelf of replays; undefined where there is none to keep. */
  onKeepLast: (() => void) | undefined;
  /** What became of the last request to keep a jump, or nothing. */
  keepNote: string;
  /** Whether a newer release waits. */
  offline: OfflineState | null;
}

const REPLAY_TEXT = () => JUMP_TEXT().replay;

/** A button row of the pause menu, with a value at its right end where its text carries one. */
function MenuRow(p: {
  text: string;
  main?: boolean;
  disabled?: boolean;
  shortcut?: string | undefined;
  /** The key as the row shows it at its right end, on a computer only. */
  keyLabel?: string | undefined;
  onClick?: (() => void) | undefined;
  opensPanel?: MenuPanel | undefined;
  buttonRef?: RefObject<HTMLButtonElement | null> | undefined;
}) {
  const { label, value } = splitRowText(p.text);
  return (
    <button
      type="button"
      className={p.main === true ? "row pixel-button main-action" : "row pixel-button"}
      aria-label={value === null ? undefined : p.text}
      aria-disabled={p.disabled === true ? true : undefined}
      aria-keyshortcuts={p.shortcut}
      data-opens-panel={p.opensPanel}
      ref={p.buttonRef}
      onClick={p.disabled === true ? undefined : p.onClick}
    >
      <span className="row-main">
        <span className="row-text">{label}</span>
      </span>
      {value !== null && (
        <>
          {" "}
          <span className="row-value">{value}</span>
        </>
      )}
      {p.keyLabel !== undefined && <span className="row-value row-key">{p.keyLabel}</span>}
    </button>
  );
}

/**
 * In a replay the menu holds what the replay needs: its tempo, its start and whether its slider shows, then the
 * way on. After the player's own jump that is keeping the jump or back to jumping; a replay opened on the replay
 * screen (a file of the original or a kept jump) leads back there, or to training on its hill.
 */
function ReplayButtons(p: {
  replay: ReplayView;
  keys: boolean;
  onReplaySpeed: () => void;
  onReplayFromStart: () => void;
  onReplayEnd: () => void;
  onOtherReplay: () => void;
  onKeepLast: (() => void) | undefined;
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  computerJump: boolean;
  otherReplayLabel?: string | undefined;
}) {
  const { replay, keys, onReplaySpeed, onReplayFromStart, onReplayEnd, onOtherReplay } = p;
  return (
    <>
      <MenuRow text={REPLAY_TEXT().speed(REPLAY_SPEED_LABEL[replay.speed])} onClick={onReplaySpeed} />
      <MenuRow
        text={REPLAY_TEXT().fromStart}
        shortcut={keys ? "R" : undefined}
        keyLabel={keys ? JUMP_TEXT().againKey : undefined}
        onClick={onReplayFromStart}
      />
      {!p.computerJump && (
        <ReplaySliderToggle rows replays={p.settings.replays} onSettings={p.onSettings} note={false} />
      )}
      {replay.origin === "own" ? (
        <>
          {p.onKeepLast && (
            <MenuRow
              text={REPLAY_TEXT().keepLast}
              shortcut={keys ? "S" : undefined}
              keyLabel={keys ? JUMP_TEXT().keepKey : undefined}
              onClick={p.onKeepLast}
            />
          )}
          <MenuRow text={REPLAY_TEXT().end} onClick={onReplayEnd} />
        </>
      ) : (
        <>
          <MenuRow text={p.otherReplayLabel ?? REPLAY_TEXT().other} onClick={onOtherReplay} />
          <MenuRow text={REPLAY_TEXT().jumpHere} onClick={onReplayEnd} />
        </>
      )}
    </>
  );
}

/** While jumping: a new jump, the last one again, the instructions and another hill. */
function TrainingButtons(p: {
  onAgain: () => void;
  replayAvailable: boolean;
  onWatchReplay: () => void;
  onKeepLast: (() => void) | undefined;
  onPanel: (panel: MenuPanel) => void;
  contest: boolean;
  keys: boolean;
}) {
  return (
    <>
      {!p.contest && (
        <MenuRow
          text={JUMP_TEXT().again}
          main={false}
          shortcut={p.keys ? "R" : undefined}
          keyLabel={p.keys ? JUMP_TEXT().againKey : undefined}
          onClick={p.onAgain}
        />
      )}
      {/* Unavailable rather than disabled, so the keyboard and a screen reader still find it. */}
      <MenuRow
        text={REPLAY_TEXT().watch}
        disabled={!p.replayAvailable}
        shortcut={p.keys ? "P" : undefined}
        keyLabel={p.keys ? JUMP_TEXT().watchKey : undefined}
        onClick={p.onWatchReplay}
      />
      <MenuRow
        text={REPLAY_TEXT().keepLast}
        disabled={!p.replayAvailable || p.onKeepLast === undefined}
        shortcut={p.keys ? "S" : undefined}
        keyLabel={p.keys ? JUMP_TEXT().keepKey : undefined}
        onClick={p.onKeepLast}
      />
      {!p.replayAvailable && <p className="note">{REPLAY_TEXT().notYet}</p>}
      <MenuRow text={UI_TEXT.menu.howTo} opensPanel="help" onClick={() => p.onPanel("help")} />
      {!p.contest && <MenuRow text={JUMP_TEXT().changeHill} opensPanel="hills" onClick={() => p.onPanel("hills")} />}
    </>
  );
}

/**
 * Whether to lean by tilting the phone, asked above the menu's buttons where the browser gives the sensor only
 * after a tap. An answer closes the menu and the jump goes on; the focus starts on the yes, tilting being the
 * default.
 */
function TiltQuestion({
  onAnswer,
  onResume,
  focusRef,
}: {
  onAnswer: (yes: boolean) => void;
  onResume: () => void;
  focusRef: RefObject<HTMLButtonElement | null>;
}) {
  const answer = (yes: boolean) => {
    onAnswer(yes);
    onResume();
  };
  return (
    <div className="tilt-question" role="group" aria-labelledby="tilt-question-text">
      <p className="note" id="tilt-question-text">
        {JUMP_TEXT().tiltQuestion}
      </p>
      <MenuRow text={JUMP_TEXT().tiltYes} buttonRef={focusRef} onClick={() => answer(true)} />
      <MenuRow text={JUMP_TEXT().tiltNo} onClick={() => answer(false)} />
    </div>
  );
}

/** The buttons of the jump screen; in the open menu, the instructions or the list of hills can take their place. */
export function JumpMenu({ headingRef, resumeRef, ...p }: Props) {
  if (p.panel !== "menu") {
    return (
      <div className="pause-panel pause-panel-inner">
        <h2 className="how-to-title" tabIndex={-1} ref={headingRef}>
          {p.panel === "help" ? UI_TEXT.howTo.title : UI_TEXT.hills.title}
        </h2>
        {p.panel === "help" ? (
          <HowToJump steering={p.controls} letterShortcuts={p.settings.letterShortcuts} />
        ) : (
          <div className="menu-hills">
            <HillLists hills={p.hills} records={p.records} onPick={p.onPickHill} />
          </div>
        )}
        <MenuRow text={UI_TEXT.back} onClick={() => p.onPanel("menu")} />
      </div>
    );
  }
  const keys = !p.touch && p.settings.letterShortcuts;
  const asking = p.menuOpen && p.tiltQuestion && p.replay === null;
  return (
    <div className="pause-panel">
      <h1 className="pause-title">{JUMP_TEXT().pauseTitle}</h1>
      <div className="pause-rows">
        {asking && <TiltQuestion onAnswer={p.onTiltAnswer} onResume={p.onResume} focusRef={p.tiltYesRef} />}
        {p.menuOpen && (
          <button
            type="button"
            className="row pixel-button main-action resume-button"
            aria-keyshortcuts="Escape"
            ref={resumeRef}
            onClick={p.onResume}
          >
            <span className="row-main">
              <span className="row-text">
                {p.replay ? REPLAY_TEXT().resume : p.contest ? JUMP_TEXT().resumeJump : JUMP_TEXT().resume}
              </span>
            </span>
            {!p.touch && <span className="row-value row-key">{JUMP_TEXT().resumeKey}</span>}
          </button>
        )}
        {p.replay ? (
          <ReplayButtons
            replay={p.replay}
            keys={keys}
            onReplaySpeed={p.onReplaySpeed}
            onReplayFromStart={p.onReplayFromStart}
            onReplayEnd={p.onReplayEnd}
            onOtherReplay={p.onOtherReplay}
            onKeepLast={p.onKeepLast}
            settings={p.settings}
            onSettings={p.onSettings}
            computerJump={p.computerJump}
            otherReplayLabel={p.otherReplayLabel}
          />
        ) : (
          <TrainingButtons
            onAgain={p.onAgain}
            replayAvailable={p.replayAvailable}
            onWatchReplay={p.onWatchReplay}
            onKeepLast={p.onKeepLast}
            onPanel={p.onPanel}
            contest={p.contest}
            keys={keys}
          />
        )}
        {/* A replay takes no hands, so the settings of the steering are left out of its menu. */}
        <SettingsControls
          rows
          settings={p.settings}
          onSettings={p.onSettings}
          controls={p.controls}
          touch={p.touch}
          steering={p.replay === null}
          tiltOn={p.tiltOn}
          onToggleTilt={p.onToggleTilt}
          underSound={
            p.settings.sound && (
              <ChosenSoundVolume
                rows
                settings={p.settings}
                onSettings={p.onSettings}
                original={p.sounds.original !== null}
                onTestSound={p.sounds.onTest}
              />
            )
          }
        />
        {/* The ghost runs beside training jumps only, so a replay's menu leaves it out. */}
        {p.replay === null && !p.contest && (
          <RecordGhostToggle rows recordGhost={p.settings.recordGhost} onSettings={p.onSettings} note={false} />
        )}
        {/* Closing the menu takes the question about leaving back: the next opening starts without it. */}
        <Fragment key={String(p.menuOpen)}>
          {p.abandon ?? <MenuRow text={JUMP_TEXT().exit} onClick={p.onExit} />}
        </Fragment>
        {p.keepNote !== "" && (
          <p className="note" role="status">
            {p.keepNote}
          </p>
        )}
        {p.tiltNote !== "" && (
          <p className="note error" role="status">
            {p.tiltNote}
          </p>
        )}
        {/* One block in the column of buttons: the empty region of the note adds no gap. */}
        <div className="version-block">
          <UpdateNotice state={p.offline} />
          <p className="note version-note">{versionLabel()}</p>
        </div>
      </div>
    </div>
  );
}
