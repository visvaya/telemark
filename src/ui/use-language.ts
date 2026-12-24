import { useEffect, useState } from "react";
import type { LanguageChoice } from "../storage/save-data";
import { detectLanguage } from "../text/language";
import { UI_LANGUAGE } from "../text/ui-text";
import { loadLanguage } from "./language-loading";

/**
 * Shows the language of the setting, "auto" being the browser's, and renders the caller again once it is there. A
 * language that cannot be fetched leaves the one shown.
 */
export function useLanguage(choice: LanguageChoice): void {
  const [, setShown] = useState(() => UI_LANGUAGE);
  useEffect(() => {
    const wanted = choice === "auto" ? detectLanguage(navigator.languages) : choice;
    let cancelled = false;
    if (wanted !== UI_LANGUAGE) {
      void loadLanguage(wanted).then((show) => {
        if (cancelled || !show) return;
        show();
        setShown(wanted);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [choice]);
}
