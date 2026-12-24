import { setWideGlyphs } from "../render/pixel-font";
import { DEFAULT_SETTINGS, type LanguageChoice, type Settings, type SignFont } from "../storage/save-data";
import { detectLanguage, type LanguageId } from "../text/language";
import type { Messages } from "../text/messages";
import { setTexts } from "../text/ui-text";
import { EXTRA_SIGNS } from "./language-signs";
import { waitWithTimer } from "./web-fonts";

/**
 * Each language is a chunk of its own, fetched only when it is shown; the service worker keeps all of them for
 * playing without a network.
 */
const CATALOGS: Readonly<Record<LanguageId, () => Promise<{ readonly messages: Messages }>>> = {
  pl: () => import("../text/locales/pl"),
  en: () => import("../text/locales/en"),
  de: () => import("../text/locales/de"),
  nb: () => import("../text/locales/nb"),
  sl: () => import("../text/locales/sl"),
  fi: () => import("../text/locales/fi"),
  fr: () => import("../text/locales/fr"),
  ja: () => import("../text/locales/ja"),
  cs: () => import("../text/locales/cs"),
  sk: () => import("../text/locales/sk"),
};

/**
 * Fetches a language. What it gives puts that language on the screen: the texts, the glyphs the picture's font
 * needs for them and the language of the page. Null when its files cannot be fetched; why is reported, as the
 * cause may be more than a lost network.
 */
export async function loadLanguage(id: LanguageId): Promise<(() => void) | null> {
  try {
    const [{ messages }, glyphs] = await Promise.all([CATALOGS[id](), EXTRA_SIGNS[id]?.glyphs()]);
    return () => {
      if (glyphs) setWideGlyphs(glyphs);
      setTexts(id, messages);
      document.documentElement.lang = id;
    };
  } catch (error) {
    reportError(error);
    return null;
  }
}

/** Shows the first of the languages that can be fetched; false when none can. */
export async function showFirstLanguage([first, ...rest]: readonly LanguageId[]): Promise<boolean> {
  if (first === undefined) return false;
  const show = await loadLanguage(first);
  if (!show) return showFirstLanguage(rest);
  show();
  return true;
}

/** The language a choice stands for: itself, or for "auto" the first of the browser's that the game has. */
export const languageFor = (choice: LanguageChoice, browser: readonly string[]): LanguageId =>
  choice === "auto" ? detectLanguage(browser) : choice;

/** How long the first screen waits for the stored save, which only a slow storage of the page's host needs. */
const SAVE_WAIT_LIMIT_MS = 1000;

/** What of the settings the first screen is drawn by. */
type ScreenChoices = Pick<Settings, "language" | "signFont">;
const byDefault = (): ScreenChoices => DEFAULT_SETTINGS;

/**
 * The language of the first screen and the font of its signs, by the choices saved in the settings. A save that
 * cannot be read, or not in time, counts as the default settings: the screen does not wait for it, and the choices
 * are shown once it is read (use-language.ts).
 */
export async function startChoices(
  saved: Promise<ScreenChoices>,
  browser: readonly string[],
  wait: (ms: number) => Promise<void> = waitWithTimer,
): Promise<{ language: LanguageId; signFont: SignFont }> {
  const { language, signFont } = await Promise.race([saved.catch(byDefault), wait(SAVE_WAIT_LIMIT_MS).then(byDefault)]);
  return { language: languageFor(language, browser), signFont };
}
