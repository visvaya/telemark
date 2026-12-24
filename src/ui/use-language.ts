import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LanguageChoice, SignFont } from "../storage/save-data";
import { detectLanguage, type LanguageId } from "../text/language";
import { UI_LANGUAGE } from "../text/ui-text";
import { languageFor, loadLanguage } from "./language-loading";
import { showSignFaces } from "./language-signs";

/**
 * Draws the signs of the language shown with the font the setting asks for, after a change of either. As with the
 * language, the first screen's is set before it is drawn (src/main.tsx): until the stored save is read the setting
 * is still the default, which must not undo that.
 */
function useSignFaces(language: LanguageId, signFont: SignFont): void {
  const last = useRef(`${language} ${signFont}`);
  useLayoutEffect(() => {
    const wanted = `${language} ${signFont}`;
    if (wanted === last.current) return;
    last.current = wanted;
    showSignFaces(language, signFont, document.documentElement.style);
  }, [language, signFont]);
}

/**
 * Shows the language of the setting, "auto" being the browser's, and renders the caller again once it is there. The
 * first screen's language is chosen before it is drawn (src/main.tsx), so only a later change of the setting is
 * acted on: until the stored save is read the setting is still "auto". A language that cannot be fetched leaves the
 * one shown; true then, while the setting still asks for it. The signs of the language shown get the font of
 * `signFont`.
 */
export function useLanguage(choice: LanguageChoice, signFont: SignFont): boolean {
  const [shown, setShown] = useState(() => UI_LANGUAGE);
  useSignFaces(shown, signFont);
  // The browser's language counts as asked for at the start: with "auto" nothing else would tell that it is missing.
  const [failed, setFailed] = useState<LanguageId | null>(() => detectLanguage(navigator.languages));
  const last = useRef(choice);
  useEffect(() => {
    if (choice === last.current) return undefined;
    last.current = choice;
    // The last failure says nothing about a language only now asked for.
    setFailed(null);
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
  return failed !== shown && failed === languageFor(choice, navigator.languages);
}
