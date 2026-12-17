import { useRef, useState } from "react";
import { requestTiltPermission, tiltSupported } from "../game/tilt-input";
import type { Settings } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import type { Steering } from "./how-to-jump-text";
import { RecordGhostToggle } from "./replay-settings";
import { SettingsControls, SoundSetControls, type OriginalSoundFiles } from "./settings-controls";
import { useEntryFocus } from "./use-entry-focus";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";

interface Props {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  onBack: () => void;
  /** Whether the heading takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
  originalSounds: OriginalSoundFiles;
  onTestSound: () => void;
}

/** The settings of the game on a screen of their own, opened from the main menu. */
export function SettingsScreen({ settings, onSettings, onBack, focusOnEntry, originalSounds, onTestSound }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const touch = useMediaQuery(TOUCH_QUERY);
  // Tilting is the default, but a browser without the motion sensor leans with the finger.
  const tiltOn = settings.leanControl === "tilt" && tiltSupported();
  const controls: Steering = touch ? (tiltOn ? "tilt" : "touch") : "mouse";
  const [tiltRefused, setTiltRefused] = useState(false);
  const toggleTilt = () => {
    if (tiltOn) {
      onSettings({ leanControl: "drag" });
      return;
    }
    // The browser has to hand out the motion sensor; on an iPhone it asks the player.
    void requestTiltPermission().then((granted) => {
      setTiltRefused(!granted);
      if (granted) onSettings({ leanControl: "tilt" });
    });
  };
  return (
    <main className="screen">
      <h1 className="screen-title" tabIndex={-1} ref={headingRef}>
        {UI_TEXT.settings.title}
      </h1>
      <hr className="rule" />
      <div className="settings-list">
        <SettingsControls
          settings={settings}
          onSettings={onSettings}
          controls={controls}
          touch={touch}
          tiltOn={tiltOn}
          onToggleTilt={toggleTilt}
        />
        <SoundSetControls
          settings={settings}
          onSettings={onSettings}
          originalSounds={originalSounds}
          onTestSound={onTestSound}
        />
        <RecordGhostToggle recordGhost={settings.recordGhost} onSettings={onSettings} />
        <button
          type="button"
          className="pixel-button"
          aria-describedby="half-metres-note"
          onClick={() => onSettings({ halfMetreDistances: !settings.halfMetreDistances })}
        >
          {settings.halfMetreDistances ? UI_TEXT.settings.halfMetresOn : UI_TEXT.settings.halfMetresOff}
        </button>
        <p className="note" id="half-metres-note">
          {UI_TEXT.settings.halfMetresNote}
        </p>
        <button
          type="button"
          className="pixel-button"
          aria-describedby="count-visits-note"
          onClick={() => onSettings({ countVisits: !settings.countVisits })}
        >
          {settings.countVisits ? UI_TEXT.settings.countVisitsOn : UI_TEXT.settings.countVisitsOff}
        </button>
        <p className="note" id="count-visits-note">
          {UI_TEXT.settings.countVisitsNote}
        </p>
        {tiltRefused && (
          <p className="note error" role="status">
            {UI_TEXT.settings.tiltRefused}
          </p>
        )}
      </div>
      <div>
        <button type="button" className="pixel-button" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </main>
  );
}
