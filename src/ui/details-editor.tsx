import { useState } from "react";
import type { OutfitPart } from "../game/outfit";
import { cleanTeamName } from "../game/team-competition";
import { COUNTRY_CODES, type CountryCode } from "../render/flags";
import { UI_LANGUAGE, UI_TEXT } from "../text/ui-text";
import { NameEntry } from "./name-entry";
import { ChoiceList } from "./settings-controls";

/** The parts of the editor of a team and of a jumper: name, country and colours. */

const T = () => UI_TEXT.competition;

export const partName = (part: OutfitPart): string => UI_TEXT.outfit.part[part];
export const colourName = (i: number): string => UI_TEXT.outfit.swatch[i] ?? "";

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
      label={label}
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
export function CountryChoice({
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
