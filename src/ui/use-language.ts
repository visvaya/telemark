import { useEffect, useRef, useState } from "react";
import type { LanguageChoice } from "../storage/save-data";
import type { LanguageId } from "../text/language";
import { UI_LANGUAGE } from "../text/ui-text";
import { languageFor, loadLanguage } from "./language-loading";

/**
 * Shows the language of the setting, "auto" being the browser's, and renders the caller again once it is there. The
 * first screen's language is chosen before it is drawn (src/main.tsx), so only a later change of the setting is
 * acted on: until the stored save is read the setting is still "auto". A language that cannot be fetched leaves the
 * one shown; true then, while the setting still asks for it.
 */
export function useLanguage(choice: LanguageChoice): boolean {
  const [, setShown] = useState(() => UI_LANGUAGE);
  const [failed, setFailed] = useState<LanguageId | null>(null);
  const last = useRef(choice);
  useEffect(() => {
    if (choice === last.current) return undefined;
    last.current = choice;
    const wanted = languageFor(choice, navigator.languages);
    let cancelled = false;
    if (wanted !== UI_LANGUAGE) {
      void loadLanguage(wanted).then((show) => {
        if (cancelled) return;
        setFailed(show ? null : wanted);
        if (!show) return;
        show();
        setShown(wanted);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [choice]);
  return failed !== null && failed === languageFor(choice, navigator.languages);
}
