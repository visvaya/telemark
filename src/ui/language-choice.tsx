import { LANGUAGE_CHOICES, type LanguageChoice } from "../storage/save-data";
import { LANGUAGE_NAMES } from "../text/language";
import { UI_LANGUAGE, UI_TEXT } from "../text/ui-text";
import { ChoiceSelect } from "./choice-select";
import { GLOBE_ROWS, PixelIcon } from "./pixel-icon";

/** The choices of a list of languages: the browser's, then each language, named in itself. */
export const languageOptions = () => ({
  choices: LANGUAGE_CHOICES,
  names: { auto: UI_TEXT.settings.languageAuto, ...LANGUAGE_NAMES },
  langOf: (choice: LanguageChoice) => (choice === "auto" ? undefined : choice),
});

/** The language shown, as a globe and its code; the browser's own list lies over it and keeps the focus. */
export function LanguageChoice({
  value,
  onChange,
}: {
  value: LanguageChoice;
  onChange: (choice: LanguageChoice) => void;
}) {
  return (
    <div className="language-choice">
      <ChoiceSelect<LanguageChoice>
        className="language-choice-select"
        label={UI_TEXT.settings.language}
        {...languageOptions()}
        value={value}
        onChange={onChange}
      />
      <span className="language-choice-face" aria-hidden="true">
        <PixelIcon rows={GLOBE_ROWS} width={18} height={18} />
        <span className="language-choice-code">{UI_LANGUAGE.toUpperCase()}</span>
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
