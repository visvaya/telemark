import { useEffect, useId, useState, type ReactNode } from "react";
import type { OriginalSamples } from "../audio/original-sound";
import { canVibrate } from "../game/haptics";
import {
  SENSITIVITY_MAX,
  SENSITIVITY_MIN,
  sensitivityFor,
  stepSensitivity,
  withSensitivity,
} from "../game/sensitivity";
import {
  VOLUME_MAX,
  SCENERY_CHOICES,
  SOUND_SETS,
  WEATHER_CHOICES,
  type SceneryChoice,
  type Settings,
  type SoundSet,
  type WeatherChoice,
} from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { ChoiceSelect } from "./choice-select";
import { fullscreenSwitch } from "./fullscreen-switch";
import { LETTER_KEYS } from "./jump-input-listeners";
import type { Steering } from "./how-to-jump-text";
import { useMediaQuery } from "./use-media-query";
import { RowLabel } from "./row-label";

const T = () => UI_TEXT.settings;

/** The text of a button of the pause menu, with its value at the right end of the row. */
/** The display mode a browser reports for its own full screen (F11) as well as for the page's. */
const FULLSCREEN_QUERY = "(display-mode: fullscreen)";

/** Whether the page has its own full screen, which it can leave, and whether a full screen of any kind is reported. */
function useFullscreen(): { own: boolean; reported: boolean } {
  const [own, setOwn] = useState(() => document.fullscreenElement !== null);
  useEffect(() => {
    const onChange = () => setOwn(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const reported = useMediaQuery(FULLSCREEN_QUERY);
  return { own, reported };
}

/** The full-screen switch, and the note shown when the full screen is the browser's and only its key leaves it. */
function FullscreenControl({ touch, rows }: { touch: boolean; rows: boolean }) {
  const { own, reported } = useFullscreen();
  const [note, setNote] = useState(false);
  const shown = fullscreenSwitch({ enabled: document.fullscreenEnabled, touch, own, reported });
  if (shown === "hidden") return null;
  const toggle = () => {
    // A page can leave only the full screen it asked for itself.
    if (reported && !own) {
      setNote(true);
      return;
    }
    setNote(false);
    const request = own ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    request.catch(() => undefined);
  };
  return (
    <>
      <button type="button" className="row pixel-button" onClick={toggle}>
        <RowLabel text={shown === "on" ? T().fullscreenOn : T().fullscreenOff} rows={rows} />
      </button>
      {note && shown === "on" && (
        <p className="note" role="status">
          {T().browserFullscreen}
        </p>
      )}
    </>
  );
}

/** A list to choose from under its label, in the style of the other settings. */
export function ChoiceList<Choice extends string>(p: {
  label: string;
  choices: readonly Choice[];
  names: Readonly<Record<Choice, string>>;
  langOf?: ((choice: Choice) => string | undefined) | undefined;
  value: Choice;
  onChange: (choice: Choice) => void;
  describedBy?: string | undefined;
  disabled?: readonly Choice[];
  /** A row of the pause menu: its label and value on one line, with the list unseen over it. */
  rows?: boolean;
  /** The name of the unseen list, where it also tells the row's other label. */
  ariaLabel?: string | undefined;
}) {
  const id = useId();
  if (p.rows === true) {
    return (
      <label className="row row-select">
        <span className="row-select-label">{p.label}</span>
        <span className="row-value">{p.names[p.value]}</span>
        <ChoiceSelect
          className="pixel-select row-select-native"
          label={p.ariaLabel ?? p.label}
          choices={p.choices}
          names={p.names}
          langOf={p.langOf}
          value={p.value}
          onChange={p.onChange}
          describedBy={p.describedBy}
          disabled={p.disabled ?? []}
        />
      </label>
    );
  }
  // The label is not around the list: the focus ring a test or a player looks for is the list's own.
  return (
    <div className="settings-select">
      <label htmlFor={id}>{p.label}</label>
      <ChoiceSelect
        id={id}
        choices={p.choices}
        names={p.names}
        langOf={p.langOf}
        value={p.value}
        onChange={p.onChange}
        describedBy={p.describedBy}
        disabled={p.disabled ?? []}
      />
    </div>
  );
}

/** A value with a button on each side that lowers or raises it by a step, in the style of the other settings. */
function Stepper(p: {
  group: string;
  downLabel: string;
  upLabel: string;
  text: string;
  atMin: boolean;
  atMax: boolean;
  onStep: (by: -1 | 1) => void;
}) {
  return (
    <div className="stepper" role="group" aria-label={p.group}>
      <button type="button" className="row pixel-button" aria-disabled={p.atMin} onClick={() => p.onStep(-1)}>
        -
      </button>
      <span className="stepper-value" role="status">
        {p.text}
      </span>
      <button type="button" className="row pixel-button" aria-disabled={p.atMax} onClick={() => p.onStep(1)}>
        +
      </button>
    </div>
  );
}

/** One step of the volume of the sounds; the original takes any whole number. */
const VOLUME_STEP = 10;

/** The volume of one sound set and the button that lets the player hear it. */
function SoundVolume(p: {
  group: string;
  volume: number;
  onVolume: (volume: number) => void;
  onTest: () => void;
  rows: boolean;
}) {
  const step = (by: -1 | 1) => {
    const volume = Math.min(VOLUME_MAX, Math.max(0, p.volume + by * VOLUME_STEP));
    if (volume !== p.volume) p.onVolume(volume);
  };
  return (
    <>
      <Stepper
        group={p.group}
        downLabel={T().volumeDown}
        upLabel={T().volumeUp}
        text={T().volume(p.volume)}
        atMin={p.volume <= 0}
        atMax={p.volume >= VOLUME_MAX}
        onStep={step}
      />
      <button type="button" className="row pixel-button" aria-label={T().volumeTest} onClick={p.onTest}>
        <RowLabel text={T().volumeTest} rows={p.rows} />
      </button>
    </>
  );
}

/** The volume of the sounds in use: the original's while they play, the game's own otherwise. */
export function ChosenSoundVolume(p: {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  /** Whether the original's sounds play: chosen, with their samples there. */
  original: boolean;
  onTestSound: () => void;
  rows?: boolean;
}) {
  const rows = p.rows === true;
  return p.original ? (
    <SoundVolume
      group={T().originalVolumeGroup}
      volume={p.settings.originalVolume}
      onVolume={(originalVolume) => p.onSettings({ originalVolume })}
      onTest={p.onTestSound}
      rows={rows}
    />
  ) : (
    <SoundVolume
      group={T().ownVolumeGroup}
      volume={p.settings.ownVolume}
      onVolume={(ownVolume) => p.onSettings({ ownVolume })}
      onTest={p.onTestSound}
      rows={rows}
    />
  );
}

/** The original's samples from the player's Dsj.dat, and whether a Dsj.dat was chosen at all. */
export interface OriginalSoundFiles {
  /** Null without a Dsj.dat, or with one that lacks some of the sounds. */
  readonly samples: OriginalSamples | null;
  readonly datChosen: boolean;
}

/**
 * The choice of the sounds of the jumps. The original's are offered only with their samples; without them the own
 * ones play, the stored choice stays, and a note says why.
 */
export function SoundSetControls(p: {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  originalSounds: OriginalSoundFiles;
  /** Plays the chosen set's sound of the gate at the volume chosen. */
  onTestSound: () => void;
}) {
  const noteId = useId();
  const improvedNoteId = useId();
  const samples = p.originalSounds.samples;
  const original = samples !== null && p.settings.soundSet === "original";
  return (
    <>
      <ChoiceList<SoundSet>
        label={T().soundSet}
        choices={SOUND_SETS}
        names={T().soundSetName}
        value={p.settings.soundSet}
        onChange={(soundSet) => p.onSettings({ soundSet })}
        disabled={samples ? [] : ["original"]}
        describedBy={samples ? undefined : noteId}
      />
      {samples === null && (
        <p className="note" id={noteId}>
          {p.originalSounds.datChosen ? T().originalDatIncomplete : T().originalNeedsDat(UI_TEXT.menu.loadFiles)}
        </p>
      )}
      <ChosenSoundVolume
        settings={p.settings}
        onSettings={p.onSettings}
        original={original}
        onTestSound={p.onTestSound}
      />
      {original && (
        <>
          <button
            type="button"
            className="row pixel-button"
            aria-describedby={improvedNoteId}
            onClick={() => p.onSettings({ originalImproved: !p.settings.originalImproved })}
          >
            {p.settings.originalImproved ? T().originalImprovedOn : T().originalImprovedOff}
          </button>
          <p className="note" id={improvedNoteId}>
            {T().originalImprovedNote}
          </p>
        </>
      )}
    </>
  );
}

interface Props {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  /** The way of steering in use; its sensitivity is the one shown. */
  controls: Steering;
  /** A screen played with fingers: it has the choice between a finger and the tilt, and may vibrate. */
  touch: boolean;
  /** Whether the settings of the steering (finger or tilt, sensitivity, vibration) are shown; not in a replay. */
  steering?: boolean;
  tiltOn: boolean;
  onToggleTilt: () => void;
  /** Shown right under the switch of the sound, where the screen has no choice of sounds of its own. */
  underSound?: ReactNode;
  /** The rows of the pause menu, with a label on the left and its value at the right end. */
  rows?: boolean;
}

/** The settings of the game as a run of buttons: in the menu of the jump screen and on a screen of their own. */
export function SettingsControls({
  settings,
  onSettings,
  controls,
  touch,
  steering = true,
  tiltOn,
  onToggleTilt,
  underSound,
  rows = false,
}: Props) {
  const sensitivity = sensitivityFor(settings.sensitivity, controls);
  const changeSensitivity = (by: -1 | 1) => {
    const level = stepSensitivity(sensitivity, by);
    if (level !== sensitivity) onSettings({ sensitivity: withSensitivity(settings.sensitivity, controls, level) });
  };
  return (
    <>
      {steering && touch && (
        <button type="button" className="row pixel-button" onClick={onToggleTilt}>
          <RowLabel text={tiltOn ? T().leanTilt : T().leanFinger} rows={rows} />
        </button>
      )}
      {/* The tilted phone takes the whole screen as it is, so the choice belongs to the leaning finger. */}
      {steering && touch && !tiltOn && (
        <button
          type="button"
          className="row pixel-button"
          onClick={() => onSettings({ touchArea: settings.touchArea === "zones" ? "screen" : "zones" })}
        >
          <RowLabel text={settings.touchArea === "zones" ? T().touchAreaZones : T().touchAreaScreen} rows={rows} />
        </button>
      )}
      {steering && (
        <Stepper
          group={T().sensitivityGroup}
          downLabel={T().sensitivityDown}
          upLabel={T().sensitivityUp}
          text={`${T().sensitivity}${sensitivity}`}
          atMin={sensitivity <= SENSITIVITY_MIN}
          atMax={sensitivity >= SENSITIVITY_MAX}
          onStep={changeSensitivity}
        />
      )}
      <ChoiceList<SceneryChoice>
        label={rows ? UI_TEXT.jumpScreen.scenery : T().scenery}
        ariaLabel={rows ? `${UI_TEXT.jumpScreen.scenery} (${T().scenery})` : undefined}
        choices={SCENERY_CHOICES}
        names={T().sceneryName}
        value={settings.scenery}
        onChange={(scenery) => onSettings({ scenery })}
        rows={rows}
      />
      <ChoiceList<WeatherChoice>
        label={T().weather}
        choices={WEATHER_CHOICES}
        names={T().weatherName}
        value={settings.weather}
        onChange={(weather) => onSettings({ weather })}
        rows={rows}
      />
      <button type="button" className="row pixel-button" onClick={() => onSettings({ sound: !settings.sound })}>
        <RowLabel text={settings.sound ? T().soundOn : T().soundOff} rows={rows} />
      </button>
      {underSound}
      <button type="button" className="row pixel-button" onClick={() => onSettings({ hillHints: !settings.hillHints })}>
        <RowLabel text={settings.hillHints ? T().hintsOn : T().hintsOff} rows={rows} />
      </button>
      {/* The letter keys belong to a keyboard: a screen played with fingers has no use for their switch. */}
      {!touch && (
        <button
          type="button"
          className="row pixel-button"
          onClick={() => onSettings({ letterShortcuts: !settings.letterShortcuts })}
        >
          <RowLabel text={T().shortcuts(LETTER_KEYS, settings.letterShortcuts)} rows={rows} />
        </button>
      )}
      <FullscreenControl touch={touch} rows={rows} />
      {steering && touch && canVibrate() && (
        <button
          type="button"
          className="row pixel-button"
          onClick={() => onSettings({ vibration: !settings.vibration })}
        >
          <RowLabel text={settings.vibration ? T().vibrationOn : T().vibrationOff} rows={rows} />
        </button>
      )}
    </>
  );
}
