import { useState, type ReactNode, type RefObject } from "react";
import type { Outfit, OutfitPart } from "../game/outfit";
import { cleanTeamName } from "../game/team-competition";
import { COUNTRY_CODES, type CountryCode } from "../render/flags";
import { UI_LANGUAGE, UI_TEXT } from "../text/ui-text";
import { NameEntry } from "./name-entry";
import { OutfitEditor } from "./outfit-editor";
import { ChoiceList } from "./settings-controls";
import { useFocusRescue } from "./use-focus-rescue";

/** The parts of the editor of a team and of a jumper: name, country and colours. */

const T = () => UI_TEXT.competition;

const partName = (part: OutfitPart): string => UI_TEXT.outfit.part[part];
const colourName = (i: number): string => UI_TEXT.outfit.swatch[i] ?? "";

/** A button that shows or hides the part of the setup under it. */
export function FoldButton({
  ref,
  open,
  onToggle,
  label,
  controls,
  children,
}: {
  ref?: RefObject<HTMLButtonElement | null>;
  open: boolean;
  onToggle: () => void;
  label: string;
  controls?: string;
  children: ReactNode;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className="row pixel-button"
      aria-expanded={open}
      aria-controls={controls}
      aria-label={label}
      onClick={onToggle}
    >
      <span className="fold-marker" aria-hidden="true" />
      {children}
    </button>
  );
}

/** A name of a team or a jumper, kept as it is typed; emptied, it is the default one again. */
export function NameField({
  label,
  fallback,
  value,
  onCommit,
}: {
  label: string;
  fallback: string;
  value: string | undefined;
  onCommit: (name: string | undefined) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <NameEntry
      aria-label={label}
      value={draft ?? value ?? fallback}
      onType={(typed) => {
        setDraft(typed);
        const clean = cleanTeamName(typed);
        onCommit(clean === undefined || clean === fallback ? undefined : clean);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

/** The countries to choose from, by their names in the language shown, and none. */
function CountryChoice({
  value,
  onChange,
}: {
  value: CountryCode | null;
  onChange: (country: CountryCode | null) => void;
}) {
  const names = UI_TEXT.flags.countryName;
  const sorted = COUNTRY_CODES.toSorted((a, b) => names[a].localeCompare(names[b], UI_LANGUAGE));
  return (
    <ChoiceList
      label={T().country}
      choices={["none", ...sorted] as const}
      names={{ ...names, none: T().noCountry }}
      value={value ?? "none"}
      onChange={(choice) => onChange(choice === "none" ? null : choice)}
    />
  );
}

/** The name and the country of a team or a jumper. A default chosen by hand is kept as no choice. */
export function NameAndCountry({
  nameLabel,
  defaultName,
  name,
  onName,
  country,
  defaultCountry,
  onCountry,
}: {
  nameLabel: string;
  defaultName: string;
  name: string | undefined;
  onName: (name: string | undefined) => void;
  country: CountryCode | null;
  defaultCountry: CountryCode | null;
  onCountry: (country: CountryCode | null | undefined) => void;
}) {
  return (
    <>
      <NameField label={nameLabel} fallback={defaultName} value={name} onCommit={onName} />
      <CountryChoice value={country} onChange={(chosen) => onCountry(chosen === defaultCountry ? undefined : chosen)} />
    </>
  );
}

/** The colours of a team or a jumper with the preview of the jumper, and the way back to the default colours. */
export function ColoursEditor({
  who,
  outfit,
  chosen,
  onOutfit,
  opener,
}: {
  /** Whom the colours' names tell. */
  who: string;
  outfit: Outfit;
  /** Whether the colours are the player's choice, so they can be taken back. */
  chosen: boolean;
  onOutfit: (outfit: Outfit | undefined) => void;
  /** The button that showed the editor: it takes the focus of the one that goes. */
  opener: RefObject<HTMLButtonElement | null>;
}) {
  const rescueFocus = useFocusRescue();
  return (
    <>
      <OutfitEditor
        outfit={outfit}
        onChange={onOutfit}
        swatchLabel={(part, i) => T().swatchOf(who, partName(part), colourName(i))}
        previewLabel={T().previewOf(who)}
      />
      {chosen && (
        <button
          type="button"
          className="row pixel-button"
          aria-label={T().defaultColoursOf(who)}
          onClick={() => {
            // The button goes with the colours it resets.
            rescueFocus(() => opener.current);
            onOutfit(undefined);
          }}
        >
          {T().defaultColours}
        </button>
      )}
    </>
  );
}
