/**
 * Widths of names in ems of the screens' font, for the styles that keep a name whole: every Latin letter and digit
 * of that font is three quarters of an em wide, and a Japanese sign a whole one.
 */
const widthEm = (text: string): number =>
  Array.from(text).reduce((sum, sign) => sum + ((sign.codePointAt(0) ?? 0) >= 0x2e80 ? 1 : 0.75), 0);

/** The width of the longest word among these texts: what a line must hold for no word to be divided. */
export const longestWordEm = (texts: readonly string[]): number =>
  Math.max(0, ...texts.flatMap((text) => text.split(" ")).map(widthEm));
