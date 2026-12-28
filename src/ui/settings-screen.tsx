import { useId, useRef, useState, type ReactNode } from "react";
import { canVibrate } from "../game/haptics";
import {
  SENSITIVITY_MAX,
  SENSITIVITY_MIN,
  sensitivityFor,
  stepSensitivity,
  withSensitivity,
} from "../game/sensitivity";
import { requestTiltPermission, tiltSupported } from "../game/tilt-input";
import { POINTS_RULES, type PointsRule } from "../sim/jump-logic";
import {
  REPLAY_SETTING_RANGES,
  SCENERY_CHOICES,
  SIGN_FONTS,
  SOUND_SETS,
  VOLUME_MAX,
  WEATHER_CHOICES,
  type LanguageChoice,
  type ReplaySettings,
  type SceneryChoice,
  type Settings,
  type SignFont,
  type SoundSet,
  type TouchArea,
  type WeatherChoice,
} from "../storage/save-data";
import { UI_LANGUAGE, UI_TEXT } from "../text/ui-text";
import { FoldHeading } from "./fold-heading";
import { steeringOf, type Steering } from "./how-to-jump-text";
import { LETTER_KEYS } from "./jump-input-listeners";
import { LanguageFailedNote, languageOptions } from "./language-choice";
import { EXTRA_SIGNS } from "./language-signs";
import { PrivacySwitches } from "./privacy-switches";
import { rowLabel, rowValue, CleanupRow, SettingNote, StepperRow, ToggleRow } from "./settings-rows";
import type { SettingsSection } from "./settings-folds";
import { ChoiceList, type OriginalSoundFiles } from "./settings-controls";
import { ScreenFrame } from "./screen-frame";
import type { Privacy } from "./start-privacy";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";
import { useFullscreenSwitch } from "./use-fullscreen-switch";
import { useEntryFocus } from "./use-entry-focus";

const T = () => UI_TEXT.settings;
const R = () => UI_TEXT.settings.replays;
const KB_PER_MB = 1000;
const DEFAULT_MAX_AGE_DAYS = 30;
const DEFAULT_MAX_SIZE_KB = 2000;
const VOLUME_STEP = 10;

/** The precision of the distances shown: to the centimetre, or to the half metre as DSJ2 writes them. */
type DistancePrecision = "cm" | "half";
const DISTANCE_PRECISIONS: readonly DistancePrecision[] = ["cm", "half"];
type LeanChoice = "drag" | "tilt";
const LEAN_CHOICES: readonly LeanChoice[] = ["tilt", "drag"];
const TOUCH_CHOICES: readonly TouchArea[] = ["zones", "screen"];

/** The full-screen switch, and the note shown when the full screen is the browser's and only its key leaves it. */
function FullscreenRow({ touch }: { touch: boolean }) {
  const { shown, note, toggle } = useFullscreenSwitch(touch);
  if (shown === "hidden") return null;
  return (
    <>
      <ToggleRow
        label={rowLabel(T().fullscreenOn)}
        checked={shown === "on"}
        value={rowValue(shown === "on" ? T().fullscreenOn : T().fullscreenOff)}
        onChange={toggle}
      />
      {note && shown === "on" && (
        <p className="note" role="status">
          {T().browserFullscreen}
        </p>
      )}
    </>
  );
}

/** The volume of the sounds in use: the original's while they play, the game's own otherwise. */
function VolumeRow({
  settings,
  onSettings,
  original,
  onTestSound,
}: {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  original: boolean;
  onTestSound: () => void;
}) {
  const volume = original ? settings.originalVolume : settings.ownVolume;
  const step = (by: -1 | 1) => {
    const next = Math.min(VOLUME_MAX, Math.max(0, volume + by * VOLUME_STEP));
    if (next !== volume) onSettings(original ? { originalVolume: next } : { ownVolume: next });
  };
  return (
    <>
      <StepperRow
        group={original ? T().originalVolumeGroup : T().ownVolumeGroup}
        downLabel={T().volumeDown}
        upLabel={T().volumeUp}
        text={`${T().labels.volume} ${volume}%`}
        atMin={volume <= 0}
        atMax={volume >= VOLUME_MAX}
        onStep={step}
      />
      <button type="button" className="row pixel-button" aria-label={T().volumeTest} onClick={onTestSound}>
        {T().volumeTest}
      </button>
    </>
  );
}

/** A section of the settings that folds from its heading; its content is left out while folded. */
function SettingsPart({
  id,
  title,
  folded,
  onFold,
  children,
}: {
  id: SettingsSection;
  title: string;
  folded: ReadonlySet<SettingsSection>;
  onFold: (section: SettingsSection, fold: boolean) => void;
  children: ReactNode;
}) {
  const open = !folded.has(id);
  return (
    <div className={`settings-part settings-part-${id}`}>
      <FoldHeading open={open} onToggle={() => onFold(id, open)}>
        {title}
      </FoldHeading>
      {open && <div className="settings-section-body">{children}</div>}
    </div>
  );
}

/** Steering: the way the jumper leans, its sensitivity, the hints and the vibration of a touch screen. */
function SteeringPart({
  settings,
  onSettings,
  touch,
  controls,
  tiltOn,
  chooseTilt,
  tiltRefused,
  folded,
  onFold,
}: {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  touch: boolean;
  controls: Steering;
  tiltOn: boolean;
  /** Chooses the way the phone leans the jumper: by tilting it, or with the finger. */
  chooseTilt: (choice: LeanChoice) => void;
  tiltRefused: boolean;
  folded: ReadonlySet<SettingsSection>;
  onFold: (section: SettingsSection, fold: boolean) => void;
}) {
  const sensitivity = sensitivityFor(settings.sensitivity, controls);
  const changeSensitivity = (by: -1 | 1) => {
    const level = stepSensitivity(sensitivity, by);
    if (level !== sensitivity) onSettings({ sensitivity: withSensitivity(settings.sensitivity, controls, level) });
  };
  return (
    <SettingsPart id="steering" title={T().sections.steering} folded={folded} onFold={onFold}>
      {touch && (
        <ChoiceList<LeanChoice>
          rows
          label={rowLabel(T().leanTilt)}
          ariaLabel={tiltOn ? T().leanTilt : T().leanFinger}
          choices={LEAN_CHOICES}
          names={{ drag: rowValue(T().leanFinger), tilt: rowValue(T().leanTilt) }}
          value={tiltOn ? "tilt" : "drag"}
          onChange={chooseTilt}
        />
      )}
      {touch && !tiltOn && (
        <ChoiceList<TouchArea>
          rows
          label={rowLabel(T().touchAreaZones)}
          ariaLabel={settings.touchArea === "zones" ? T().touchAreaZones : T().touchAreaScreen}
          choices={TOUCH_CHOICES}
          names={{ screen: rowValue(T().touchAreaScreen), zones: rowValue(T().touchAreaZones) }}
          value={settings.touchArea}
          onChange={(touchArea) => onSettings({ touchArea })}
        />
      )}
      <StepperRow
        group={T().sensitivityGroup}
        downLabel={T().sensitivityDown}
        upLabel={T().sensitivityUp}
        text={`${T().labels.sensitivity} ${sensitivity}`}
        atMin={sensitivity <= SENSITIVITY_MIN}
        atMax={sensitivity >= SENSITIVITY_MAX}
        onStep={changeSensitivity}
      />
      <ToggleRow
        label={T().labels.hints}
        checked={settings.hillHints}
        value={rowValue(settings.hillHints ? T().hintsOn : T().hintsOff)}
        onChange={(hillHints) => onSettings({ hillHints })}
      />
      {touch && canVibrate() && (
        <ToggleRow
          label={rowLabel(T().vibrationOn)}
          checked={settings.vibration}
          value={rowValue(settings.vibration ? T().vibrationOn : T().vibrationOff)}
          onChange={(vibration) => onSettings({ vibration })}
        />
      )}
      {!touch && (
        <ToggleRow
          label={T().labels.shortcuts(LETTER_KEYS)}
          checked={settings.letterShortcuts}
          value={rowValue(T().shortcuts(LETTER_KEYS, settings.letterShortcuts))}
          onChange={(letterShortcuts) => onSettings({ letterShortcuts })}
        />
      )}
      {tiltRefused && (
        <p className="note error" role="status">
          {T().tiltRefused}
        </p>
      )}
    </SettingsPart>
  );
}

/** Picture: time of day, weather, full screen and the ghost of the record. */
function PicturePart({
  settings,
  onSettings,
  touch,
  folded,
  onFold,
}: {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  touch: boolean;
  folded: ReadonlySet<SettingsSection>;
  onFold: (section: SettingsSection, fold: boolean) => void;
}) {
  const ghostNoteId = useId();
  return (
    <SettingsPart id="picture" title={T().sections.picture} folded={folded} onFold={onFold}>
      <ChoiceList<SceneryChoice>
        rows
        label={T().scenery}
        choices={SCENERY_CHOICES}
        names={T().sceneryName}
        value={settings.scenery}
        onChange={(scenery) => onSettings({ scenery })}
      />
      <ChoiceList<WeatherChoice>
        rows
        label={T().weather}
        choices={WEATHER_CHOICES}
        names={T().weatherName}
        value={settings.weather}
        onChange={(weather) => onSettings({ weather })}
      />
      <FullscreenRow touch={touch} />
      <ToggleRow
        label={rowLabel(settings.recordGhost ? R().ghostOn : R().ghostOff)}
        checked={settings.recordGhost}
        value={rowValue(settings.recordGhost ? R().ghostOn : R().ghostOff)}
        describedBy={ghostNoteId}
        onChange={(recordGhost) => onSettings({ recordGhost })}
      />
      <SettingNote id={ghostNoteId}>{R().ghostNote}</SettingNote>
    </SettingsPart>
  );
}

/** The section Sound: the sounds of the jumps and their volume. */
function SoundPart({
  settings,
  onSettings,
  originalSounds,
  onTestSound,
  folded,
  onFold,
}: {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  originalSounds: OriginalSoundFiles;
  onTestSound: () => void;
  folded: ReadonlySet<SettingsSection>;
  onFold: (section: SettingsSection, fold: boolean) => void;
}) {
  const soundNoteId = useId();
  const improvedNoteId = useId();
  const samples = originalSounds.samples;
  const original = samples !== null && settings.soundSet === "original";
  return (
    <SettingsPart id="sound" title={T().sections.sound} folded={folded} onFold={onFold}>
      <ToggleRow
        label={rowLabel(T().soundOn)}
        checked={settings.sound}
        value={rowValue(settings.sound ? T().soundOn : T().soundOff)}
        onChange={(sound) => onSettings({ sound })}
      />
      <ChoiceList<SoundSet>
        rows
        label={T().labels.soundSet}
        choices={SOUND_SETS}
        names={T().soundSetName}
        value={settings.soundSet}
        onChange={(soundSet) => onSettings({ soundSet })}
        disabled={samples ? [] : ["original"]}
        describedBy={samples ? undefined : soundNoteId}
      />
      {samples === null && (
        <SettingNote id={soundNoteId}>
          {originalSounds.datChosen ? T().originalDatIncomplete : T().originalNeedsDat(UI_TEXT.menu.loadFiles)}
        </SettingNote>
      )}
      <VolumeRow settings={settings} onSettings={onSettings} original={original} onTestSound={onTestSound} />
      {original && (
        <>
          <ToggleRow
            label={rowLabel(T().originalImprovedOn)}
            checked={settings.originalImproved}
            value={rowValue(settings.originalImproved ? T().originalImprovedOn : T().originalImprovedOff)}
            describedBy={improvedNoteId}
            onChange={(originalImproved) => onSettings({ originalImproved })}
          />
          <SettingNote id={improvedNoteId}>{T().originalImprovedNote}</SettingNote>
        </>
      )}
    </SettingsPart>
  );
}

/** The section Results: how distances are written and how points are counted. */
function ResultsPart({
  settings,
  onSettings,
  folded,
  onFold,
}: {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  folded: ReadonlySet<SettingsSection>;
  onFold: (section: SettingsSection, fold: boolean) => void;
}) {
  const halfMetresNoteId = useId();
  const pointsRuleNoteId = useId();
  return (
    <SettingsPart id="results" title={T().sections.results} folded={folded} onFold={onFold}>
      <ChoiceList<DistancePrecision>
        rows
        label={T().labels.precision}
        choices={DISTANCE_PRECISIONS}
        names={T().distancePrecisionName}
        value={settings.halfMetreDistances ? "half" : "cm"}
        onChange={(precision) => onSettings({ halfMetreDistances: precision === "half" })}
        describedBy={halfMetresNoteId}
      />
      <SettingNote id={halfMetresNoteId}>{T().halfMetresNote}</SettingNote>
      <ChoiceList<PointsRule>
        rows
        label={T().labels.points}
        choices={POINTS_RULES}
        names={T().pointsRuleName}
        value={settings.pointsRule}
        onChange={(pointsRule) => onSettings({ pointsRule })}
        describedBy={pointsRuleNoteId}
      />
      <SettingNote id={pointsRuleNoteId}>{T().pointsRuleNote}</SettingNote>
    </SettingsPart>
  );
}

/** Replays: what is kept of them, the slider under a replay, and the clean-up rules. */
function ReplaysPart({
  settings,
  onSettings,
  folded,
  onFold,
}: {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  folded: ReadonlySet<SettingsSection>;
  onFold: (section: SettingsSection, fold: boolean) => void;
}) {
  const sliderNoteId = useId();
  const replays = settings.replays;
  const setReplays = (change: Partial<ReplaySettings>) => onSettings({ replays: { ...replays, ...change } });
  const recentChoices = REPLAY_SETTING_RANGES.RECENT_COUNTS.map(String);
  const recentNames = Object.fromEntries(
    REPLAY_SETTING_RANGES.RECENT_COUNTS.map((count) => [String(count), rowValue(R().recent(count))]),
  ) as Readonly<Record<string, string>>;
  return (
    <SettingsPart id="replays" title={T().sections.replays} folded={folded} onFold={onFold}>
      <ChoiceList<string>
        rows
        label={T().labels.recent}
        choices={recentChoices}
        names={recentNames}
        value={String(replays.recentCount)}
        onChange={(choice) => setReplays({ recentCount: Number(choice) })}
      />
      <ToggleRow
        label={rowLabel(replays.slider ? R().sliderOn : R().sliderOff)}
        checked={replays.slider}
        value={rowValue(replays.slider ? R().sliderOn : R().sliderOff)}
        describedBy={sliderNoteId}
        onChange={(slider) => setReplays({ slider })}
      />
      <SettingNote id={sliderNoteId}>{R().sliderNote}</SettingNote>
      <CleanupRow
        label={T().labels.maxAge}
        unit={T().labels.daysUnit}
        value={replays.maxAgeDays}
        shown={(days) => days}
        stored={(days) => Math.round(days)}
        fallback={DEFAULT_MAX_AGE_DAYS}
        min={REPLAY_SETTING_RANGES.MAX_AGE_DAYS_MIN}
        max={REPLAY_SETTING_RANGES.MAX_AGE_DAYS_MAX}
        step={1}
        onChange={(maxAgeDays) => setReplays({ maxAgeDays })}
      />
      <CleanupRow
        label={T().labels.maxSize}
        unit={UI_TEXT.size.mb("").trim()}
        value={replays.maxSizeKb}
        shown={(kb) => kb / KB_PER_MB}
        stored={(mb) => Math.round(mb * KB_PER_MB)}
        fallback={DEFAULT_MAX_SIZE_KB}
        min={REPLAY_SETTING_RANGES.MAX_SIZE_KB_MIN / KB_PER_MB}
        max={REPLAY_SETTING_RANGES.MAX_SIZE_KB_MAX / KB_PER_MB}
        step={0.1}
        onChange={(maxSizeKb) => setReplays({ maxSizeKb })}
      />
      <SettingNote id="replays-stay">{R().recordsStay}</SettingNote>
    </SettingsPart>
  );
}

/** Game: the language, the font of its signs and the answers about data. */
function GamePart({
  settings,
  onSettings,
  privacy,
  languageFailed,
  folded,
  onFold,
}: {
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  privacy: Privacy;
  languageFailed: boolean;
  folded: ReadonlySet<SettingsSection>;
  onFold: (section: SettingsSection, fold: boolean) => void;
}) {
  return (
    <SettingsPart id="game" title={T().sections.game} folded={folded} onFold={onFold}>
      <ChoiceList<LanguageChoice>
        rows
        label={T().language}
        {...languageOptions()}
        value={settings.language}
        onChange={(language) => onSettings({ language })}
      />
      {languageFailed && <LanguageFailedNote />}
      {EXTRA_SIGNS[UI_LANGUAGE] && (
        <ChoiceList<SignFont>
          rows
          label={T().signFont}
          choices={SIGN_FONTS}
          names={T().signFontName}
          value={settings.signFont}
          onChange={(signFont) => onSettings({ signFont })}
        />
      )}
      <PrivacySwitches consent={privacy.consent} reports={privacy.reports} />
    </SettingsPart>
  );
}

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
  /** The sections the player folded; kept while the game is open. */
  folded: ReadonlySet<SettingsSection>;
  onFold: (section: SettingsSection, fold: boolean) => void;
}

/** The settings of the game on a screen of their own, opened from the main menu. */
export function SettingsScreen(props: Props) {
  const { settings, onSettings, onBack, focusOnEntry, originalSounds, onTestSound, languageFailed, folded, onFold } =
    props;
  const saveKept = props.saveKept ?? true;
  const { privacy } = props;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const touch = useMediaQuery(TOUCH_QUERY);
  // Tilting is the default, but a browser without the motion sensor leans with the finger.
  const tiltOn = settings.leanControl === "tilt" && tiltSupported();
  const controls = steeringOf(touch, tiltOn, settings.touchArea);
  const [tiltRefused, setTiltRefused] = useState(false);
  const chooseTilt = (choice: LeanChoice) => {
    if (choice === "drag") {
      onSettings({ leanControl: "drag" });
      return;
    }
    if (tiltOn) return;
    // The browser has to hand out the motion sensor; on an iPhone it asks the player.
    void requestTiltPermission().then((granted) => {
      setTiltRefused(!granted);
      if (granted) onSettings({ leanControl: "tilt" });
    });
  };
  return (
    <ScreenFrame
      title={T().title}
      headingRef={headingRef}
      bottom={{
        name: UI_TEXT.screenBar.save,
        value: saveKept ? UI_TEXT.screenBar.onThisDevice : UI_TEXT.screenBar.notStored,
      }}
      className="settings-screen"
    >
      <div className="settings-columns">
        <SteeringPart
          settings={settings}
          onSettings={onSettings}
          touch={touch}
          controls={controls}
          tiltOn={tiltOn}
          chooseTilt={chooseTilt}
          tiltRefused={tiltRefused}
          folded={folded}
          onFold={onFold}
        />
        <PicturePart settings={settings} onSettings={onSettings} touch={touch} folded={folded} onFold={onFold} />
        <SoundPart
          settings={settings}
          onSettings={onSettings}
          originalSounds={originalSounds}
          onTestSound={onTestSound}
          folded={folded}
          onFold={onFold}
        />
        <ResultsPart settings={settings} onSettings={onSettings} folded={folded} onFold={onFold} />
        <ReplaysPart settings={settings} onSettings={onSettings} folded={folded} onFold={onFold} />
        <GamePart
          settings={settings}
          onSettings={onSettings}
          privacy={privacy}
          languageFailed={languageFailed}
          folded={folded}
          onFold={onFold}
        />
      </div>
      <div className="settings-back">
        <button type="button" className="row pixel-button main-action" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </ScreenFrame>
  );
}
