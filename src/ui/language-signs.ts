// What a language with characters the game's own fonts lack brings with it. A language without an entry is drawn
// by those fonts alone; src/ui/font-coverage.test.ts fails when a catalog needs an entry it does not have.
import type { WideGlyphs } from "../render/pixel-font";
import type { SignFont } from "../storage/save-data";
import type { LanguageId } from "../text/language";

export interface ExtraSigns {
  /** The glyphs the jump picture draws the signs with, fetched along with the texts. */
  readonly glyphs: () => Promise<WideGlyphs>;
  /** The family of fonts.css that draws them on the screens, and a sign of its range to load it by. */
  readonly face: string;
  readonly sample: string;
  /** The device's own faces for them, for a player who chooses these over the game's. */
  readonly deviceFaces: string;
}

export const EXTRA_SIGNS: Readonly<Partial<Record<LanguageId, ExtraSigns>>> = {
  ja: {
    glyphs: async () => (await import("../render/japanese-glyphs")).JAPANESE_GLYPHS,
    face: "Telemark Japanese",
    sample: "\u3042",
    deviceFaces: '"Hiragino Sans", "Noto Sans CJK JP", "Noto Sans JP", "Yu Gothic", "Meiryo", sans-serif',
  },
};

/**
 * Sets the face the screens draw the signs of `language` with: the device's own when chosen, otherwise the one
 * app.css names. The picture keeps its pixel letters either way.
 */
export function showSignFaces(
  language: LanguageId,
  choice: SignFont,
  style: Pick<CSSStyleDeclaration, "setProperty" | "removeProperty">,
): void {
  const faces = choice === "system" ? EXTRA_SIGNS[language]?.deviceFaces : undefined;
  if (faces === undefined) style.removeProperty("--font-signs");
  else style.setProperty("--font-signs", faces);
}
