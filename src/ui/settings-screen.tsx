import { useRef, useState } from "react";
import { requestTiltPermission, tiltSupported } from "../game/tilt-input";
import { POINTS_RULES, type PointsRule } from "../sim/jump-logic";
import { SIGN_FONTS, type LanguageChoice, type Settings, type SignFont } from "../storage/save-data";
import { UI_LANGUAGE, UI_TEXT } from "../text/ui-text";
import { steeringOf } from "./how-to-jump-text";
import { LanguageFailedNote, languageOptions } from "./language-choice";
import { EXTRA_SIGNS } from "./language-signs";
import { PrivacySwitches } from "./privacy-switches";
import { RecordGhostToggle } from "./replay-settings";
import { ChoiceList, SettingsControls, SoundSetControls, type OriginalSoundFiles } from "./settings-controls";
import type { Privacy } from "./start-privacy";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";

/** The precision of the distances shown: to the centimetre, or to the half metre as DSJ2 writes them. */
type DistancePrecision = "cm" | "half";
const DISTANCE_PRECISIONS: readonly DistancePrecision[] = ["cm", "half"];

interface Props {
  privacy: Privacy;
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  onBack: () => void;
  /** Whether the heading takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
  originalSounds: OriginalSoundFiles;
  onTestSound: () => void;
  /** The chosen language could not be fetched, so the one shown stays. */
  languageFailed: boolean;
  /** Whether the browser keeps the save across visits; false when it only keeps it for this one. */
  saveKept?: boolean;
}

/** The settings of the game on a screen of their own, opened from the main menu. */
export function SettingsScreen(props: Props) {
  const { settings, onSettings, onBack, focusOnEntry, originalSounds, onTestSound, languageFailed } = props;
  const saveKept = props.saveKept ?? true;
  const { privacy } = props;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const touch = useMediaQuery(TOUCH_QUERY);
  // Tilting is the default, but a browser without the motion sensor leans with the finger.
  const tiltOn = settings.leanControl === "tilt" && tiltSupported();
  const controls = steeringOf(touch, tiltOn, settings.touchArea);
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
    <ScreenFrame
      title={UI_TEXT.settings.title}
      headingRef={headingRef}
      bottom={{
        name: UI_TEXT.screenBar.save,
        value: saveKept ? UI_TEXT.screenBar.onThisDevice : UI_TEXT.screenBar.notStored,
      }}
    >
      <div className="settings-list">
        {/* First, where someone who cannot read the language shown finds it. */}
        <ChoiceList<LanguageChoice>
          label={UI_TEXT.settings.language}
          {...languageOptions()}
          value={settings.language}
          onChange={(language) => onSettings({ language })}
        />
        {languageFailed && <LanguageFailedNote />}
        {EXTRA_SIGNS[UI_LANGUAGE] && (
          <ChoiceList<SignFont>
            label={UI_TEXT.settings.signFont}
            choices={SIGN_FONTS}
            names={UI_TEXT.settings.signFontName}
            value={settings.signFont}
            onChange={(signFont) => onSettings({ signFont })}
          />
        )}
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
        <ChoiceList<DistancePrecision>
          label={UI_TEXT.settings.distancePrecision}
          choices={DISTANCE_PRECISIONS}
          names={UI_TEXT.settings.distancePrecisionName}
          value={settings.halfMetreDistances ? "half" : "cm"}
          onChange={(precision) => onSettings({ halfMetreDistances: precision === "half" })}
          describedBy="half-metres-note"
        />
        <p className="note" id="half-metres-note">
          {UI_TEXT.settings.halfMetresNote}
        </p>
        <ChoiceList<PointsRule>
          label={UI_TEXT.settings.pointsRule}
          choices={POINTS_RULES}
          names={UI_TEXT.settings.pointsRuleName}
          value={settings.pointsRule}
          onChange={(pointsRule) => onSettings({ pointsRule })}
          describedBy="points-rule-note"
        />
        <p className="note" id="points-rule-note">
          {UI_TEXT.settings.pointsRuleNote}
        </p>
        <PrivacySwitches consent={privacy.consent} reports={privacy.reports} />
        {tiltRefused && (
          <p className="note error" role="status">
            {UI_TEXT.settings.tiltRefused}
          </p>
        )}
      </div>
      <div>
        <button type="button" className="row pixel-button main-action" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </ScreenFrame>
  );
}
