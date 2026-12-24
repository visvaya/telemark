import type { CountryCode } from "../render/flags";
import { LANGUAGE_CHOICES, type LanguageChoice } from "../storage/save-data";
import { LANGUAGE_NAMES, type LanguageId } from "../text/language";
import { UI_LANGUAGE, UI_TEXT } from "../text/ui-text";
import { ChoiceSelect } from "./choice-select";
import { FlagIcon } from "./flag-icon";

/** The choices of a list of languages: the browser's, then each language, named in itself. */
export const languageOptions = () => ({
  choices: LANGUAGE_CHOICES,
  names: { auto: UI_TEXT.settings.languageAuto, ...LANGUAGE_NAMES },
  langOf: (choice: LanguageChoice) => (choice === "auto" ? undefined : choice),
});

/** The flag that stands for each language. */
const LANGUAGE_FLAGS: Readonly<Record<LanguageId, CountryCode>> = {
  pl: "PL",
  en: "GB",
  de: "DE",
  nb: "NO",
  sl: "SI",
  fi: "FI",
  fr: "FR",
  ja: "JP",
  cs: "CZ",
  sk: "SK",
};

/** The flag of the language shown, which opens the list of languages. */
export function LanguageFlag({
  value,
  onChange,
}: {
  value: LanguageChoice;
  onChange: (choice: LanguageChoice) => void;
}) {
  return (
    <div className="language-flag">
      <ChoiceSelect<LanguageChoice>
        label={UI_TEXT.settings.language}
        {...languageOptions()}
        value={value}
        onChange={onChange}
      />
      {/* The list names the choice, so the picture is not read out. */}
      <span aria-hidden="true">
        <FlagIcon country={LANGUAGE_FLAGS[UI_LANGUAGE]} />
      </span>
    </div>
  );
}

export function LanguageFailedNote() {
  return (
    <p className="note error" role="status">
      {UI_TEXT.settings.languageFailed}
    </p>
  );
}
