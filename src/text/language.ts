/** The languages of the game, in the order a list of them shows them. */
export const LANGUAGE_IDS = ["pl", "en", "de", "nb", "sl", "fi", "fr", "ja", "cs", "sk"] as const;

export type LanguageId = (typeof LANGUAGE_IDS)[number];

/** Each language as its own speakers call it. */
export const LANGUAGE_NAMES: Readonly<Record<LanguageId, string>> = {
  pl: "Polski",
  en: "English",
  de: "Deutsch",
  nb: "Norsk bokmål",
  sl: "Slovenščina",
  fi: "Suomi",
  fr: "Français",
  ja: "日本語",
  cs: "Čeština",
  sk: "Slovenčina",
};

/** Norwegian is also tagged as the whole language and as nynorsk, which the game answers with bokmål. */
const STAND_INS: Readonly<Record<string, LanguageId>> = { no: "nb", nn: "nb" };

/** The language of the game for a browser's preferred tags: the first one it has, else English. */
export function detectLanguage(preferred: readonly string[]): LanguageId {
  for (const tag of preferred) {
    const primary = tag.toLowerCase().split("-")[0] ?? "";
    const wanted = STAND_INS[primary] ?? primary;
    const found = LANGUAGE_IDS.find((id) => id === wanted);
    if (found !== undefined) return found;
  }
  return "en";
}
