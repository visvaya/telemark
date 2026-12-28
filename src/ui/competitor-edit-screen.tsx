import { useEffect, useId, useRef } from "react";
import { CPU_LEVEL_SETTINGS, type CompetitionSettings, type CpuLevelSetting } from "../game/competition";
import { RIVALS } from "../game/competition-rivals";
import type { Outfit } from "../game/outfit";
import { UI_TEXT } from "../text/ui-text";
import { competitorCountry, competitorName, jumperOutfit } from "./competition-names";
import { detailsOf, withCompetitorDetail, withCpuLevel, type Place } from "./competitor-edit-model";
import { CountryChoice, NameField, colourName, partName } from "./details-editor";
import { OutfitEditor } from "./outfit-editor";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";
import { useFocusRescue } from "./use-focus-rescue";

const T = () => UI_TEXT.competition;

interface Props {
  place: Place;
  settings: CompetitionSettings;
  playerOutfit: Outfit;
  onChange: (settings: CompetitionSettings) => void;
  onEditOutfit: () => void;
  onBack: () => void;
  focusOnEntry: boolean;
  focusId?: string | null;
  onFocusReturned?: () => void;
}

/** The list of levels of a rival, one choice of a few named values, with the chosen one framed. */
function LevelChoice({ value, onChange }: { value: CpuLevelSetting; onChange: (level: CpuLevelSetting) => void }) {
  const group = useId();
  const titleId = `${group}-title`;
  return (
    <div className="contest-levels">
      <h2 id={titleId}>{T().levelTitle}</h2>
      <div role="radiogroup" aria-labelledby={titleId}>
        {CPU_LEVEL_SETTINGS.map((level) => (
          <label key={level} className={level === value ? "row choice-row choice-row-chosen" : "row choice-row"}>
            <input
              type="radio"
              className="choice-box"
              name={`${group}-level`}
              checked={level === value}
              onChange={() => onChange(level)}
            />
            <span>{T().levels[level]}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** The editor of a rival or a player: name, country, outfit, and the level of a rival. */
export function CompetitorEditScreen({
  place,
  settings,
  onChange,
  onEditOutfit,
  onBack,
  focusOnEntry,
  focusId = null,
  onFocusReturned,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry && focusId === null);
  useEffect(() => {
    if (focusId === null) return;
    const target = document.querySelector<HTMLElement>(`[id="${focusId}"]`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center" });
    onFocusReturned?.();
  }, [focusId, onFocusReturned]);
  const cpu = place.kind === "cpu" ? settings.cpus[place.slot] : undefined;
  const details = detailsOf(place, settings);
  const defaultName = competitorName(place, RIVALS);
  const shownName = competitorName(place, RIVALS, settings);
  const defaultCountry = competitorCountry(place, RIVALS);
  const country = competitorCountry(place, RIVALS, settings);
  const title = place.kind === "cpu" ? T().rivalTitle : shownName;
  const total = place.kind === "cpu" ? RIVALS.length : settings.players.length;
  return (
    <ScreenFrame
      title={title}
      headingRef={headingRef}
      bottom={{
        name: place.kind === "cpu" ? T().rivalTitle : UI_TEXT.screenBar.jumper,
        value: UI_TEXT.screenBar.usedOf(String(place.slot + 1), String(total)),
      }}
    >
      <div className="contest-edit">
        <NameField
          label={T().personName}
          fallback={defaultName}
          value={details.name}
          onCommit={(name) => onChange(withCompetitorDetail(place, settings, "name", name))}
        />
        <CountryChoice
          value={country}
          onChange={(choice) =>
            onChange(withCompetitorDetail(place, settings, "country", choice === defaultCountry ? undefined : choice))
          }
        />
        {cpu !== undefined && (
          <LevelChoice value={cpu.level} onChange={(level) => onChange(withCpuLevel(place, settings, level))} />
        )}
        <section className="settings-group" aria-labelledby="rival-outfit-title">
          <h2 id="rival-outfit-title">{UI_TEXT.outfit.title}</h2>
          <button type="button" id="rival-outfit-open" className="row pixel-button" onClick={onEditOutfit}>
            {T().changeOutfit}
          </button>
        </section>
        <div className="contest-edit-done">
          <button type="button" className="row pixel-button main-action" onClick={onBack}>
            {T().done}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}

interface OutfitProps {
  place: Place;
  settings: CompetitionSettings;
  playerOutfit: Outfit;
  onChange: (settings: CompetitionSettings) => void;
  onBack: () => void;
  focusOnEntry: boolean;
}

/** The outfit editor of a rival or a player, with the way back to default colours. */
function OutfitPanel({
  place,
  settings,
  outfit,
  chosen,
  who,
  onChange,
  onBack,
}: {
  place: Place;
  settings: CompetitionSettings;
  outfit: Outfit;
  chosen: boolean;
  who: string;
  onChange: (settings: CompetitionSettings) => void;
  onBack: () => void;
}) {
  const backRef = useRef<HTMLButtonElement>(null);
  const rescueFocus = useFocusRescue();
  return (
    <>
      <OutfitEditor
        outfit={outfit}
        onChange={(next) => onChange(withCompetitorDetail(place, settings, "outfit", next))}
        swatchLabel={(part, i) => T().swatchOf(who, partName(part), colourName(i))}
        previewLabel={T().previewOf(who)}
        mainAction
      />
      {chosen && (
        <button
          type="button"
          className="row pixel-button"
          aria-label={T().defaultColoursOf(who)}
          onClick={() => {
            rescueFocus(() => backRef.current);
            onChange(withCompetitorDetail(place, settings, "outfit", undefined));
          }}
        >
          {T().defaultColours}
        </button>
      )}
      <div className="screen-actions">
        <button type="button" className="row pixel-button" onClick={onBack} ref={backRef}>
          {UI_TEXT.back}
        </button>
      </div>
    </>
  );
}

/** The colours of a rival or a player on a screen of their own. */
export function CompetitorOutfitScreen({ place, settings, playerOutfit, onChange, onBack, focusOnEntry }: OutfitProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const details = detailsOf(place, settings);
  const shownName = competitorName(place, RIVALS, settings);
  const total = place.kind === "cpu" ? RIVALS.length : settings.players.length;
  return (
    <ScreenFrame
      title={UI_TEXT.outfit.title}
      headingRef={headingRef}
      bottom={{
        name: place.kind === "cpu" ? T().rivalTitle : UI_TEXT.screenBar.jumper,
        value: UI_TEXT.screenBar.usedOf(String(place.slot + 1), String(total)),
      }}
    >
      <OutfitPanel
        place={place}
        settings={settings}
        outfit={jumperOutfit(place, playerOutfit, settings)}
        chosen={details.outfit !== undefined}
        who={shownName}
        onChange={onChange}
        onBack={onBack}
      />
    </ScreenFrame>
  );
}
