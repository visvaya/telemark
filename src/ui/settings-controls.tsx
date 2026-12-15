import { useEffect, useId, useState } from "react";
import { canVibrate } from "../game/haptics";
import {
  SENSITIVITY_MAX,
  SENSITIVITY_MIN,
  sensitivityFor,
  stepSensitivity,
  withSensitivity,
} from "../game/sensitivity";
import {
  SCENERY_CHOICES,
  WEATHER_CHOICES,
  type SceneryChoice,
  type Settings,
  type WeatherChoice,
} from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { fullscreenSwitch } from "./fullscreen-switch";
import type { Steering } from "./how-to-jump-text";
import { useMediaQuery } from "./use-media-query";

const T = UI_TEXT.settings;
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
function FullscreenControl({ touch }: { touch: boolean }) {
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
      <button type="button" className="pixel-button" onClick={toggle}>
        {shown === "on" ? T.fullscreenOn : T.fullscreenOff}
      </button>
      {note && shown === "on" && (
        <p className="note" role="status">
          {T.browserFullscreen}
        </p>
      )}
    </>
  );
}

/** A list to choose from under its label, in the style of the other settings. */
function ChoiceList<Choice extends string>(p: {
  label: string;
  choices: readonly Choice[];
  names: Readonly<Record<Choice, string>>;
  value: Choice;
  onChange: (choice: Choice) => void;
}) {
  const id = useId();
  // The label is not around the list: the focus ring a test or a player looks for is the list's own.
  return (
    <div className="settings-select">
      <label htmlFor={id}>{p.label}</label>
      <select
        id={id}
        className="pixel-select"
        value={p.value}
        onChange={(e) => {
          const choice = p.choices.find((c) => c === e.currentTarget.value);
          if (choice !== undefined) p.onChange(choice);
        }}
      >
        {p.choices.map((choice) => (
          <option key={choice} value={choice}>
            {p.names[choice]}
          </option>
        ))}
      </select>
    </div>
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
}: Props) {
  const sensitivity = sensitivityFor(settings.sensitivity, controls);
  const changeSensitivity = (by: -1 | 1) => {
    const level = stepSensitivity(sensitivity, by);
    if (level !== sensitivity) onSettings({ sensitivity: withSensitivity(settings.sensitivity, controls, level) });
  };
  return (
    <>
      {steering && touch && (
        <button type="button" className="pixel-button" onClick={onToggleTilt}>
          {tiltOn ? T.leanTilt : T.leanFinger}
        </button>
      )}
      {steering && (
        <div className="stepper" role="group" aria-label={T.sensitivityGroup}>
          <button
            type="button"
            className="pixel-button"
            aria-label={T.sensitivityDown}
            aria-disabled={sensitivity <= SENSITIVITY_MIN}
            onClick={() => changeSensitivity(-1)}
          >
            -
          </button>
          <span className="stepper-value" role="status">
            {T.sensitivity}
            {sensitivity}
          </span>
          <button
            type="button"
            className="pixel-button"
            aria-label={T.sensitivityUp}
            aria-disabled={sensitivity >= SENSITIVITY_MAX}
            onClick={() => changeSensitivity(1)}
          >
            +
          </button>
        </div>
      )}
      <ChoiceList<SceneryChoice>
        label={T.scenery}
        choices={SCENERY_CHOICES}
        names={T.sceneryName}
        value={settings.scenery}
        onChange={(scenery) => onSettings({ scenery })}
      />
      <ChoiceList<WeatherChoice>
        label={T.weather}
        choices={WEATHER_CHOICES}
        names={T.weatherName}
        value={settings.weather}
        onChange={(weather) => onSettings({ weather })}
      />
      <button type="button" className="pixel-button" onClick={() => onSettings({ sound: !settings.sound })}>
        {settings.sound ? T.soundOn : T.soundOff}
      </button>
      <button type="button" className="pixel-button" onClick={() => onSettings({ hillHints: !settings.hillHints })}>
        {settings.hillHints ? T.hintsOn : T.hintsOff}
      </button>
      <button
        type="button"
        className="pixel-button"
        onClick={() => onSettings({ letterShortcuts: !settings.letterShortcuts })}
      >
        {settings.letterShortcuts ? T.shortcutsOn : T.shortcutsOff}
      </button>
      <FullscreenControl touch={touch} />
      {steering && touch && canVibrate() && (
        <button type="button" className="pixel-button" onClick={() => onSettings({ vibration: !settings.vibration })}>
          {settings.vibration ? T.vibrationOn : T.vibrationOff}
        </button>
      )}
    </>
  );
}
