import { describe, expect, it } from "vitest";
import { JAPANESE_GLYPHS } from "../render/japanese-glyphs";
import { fontDraws, setWideGlyphs, textWidth } from "../render/pixel-font";
import { LANGUAGE_IDS } from "./language";
import type { Messages } from "./messages";
import { catalogProblems } from "./test-support/catalog-rules";
import { ASCII_IN_JAPANESE, SAME_IN_EVERY_LANGUAGE, SAME_IN_LANGUAGES } from "./test-support/same-as-polish";
import { UI_TEXT } from "./ui-text";

const CATALOGS = import.meta.glob<{ messages: Messages }>("./locales/*.ts", { eager: true });

/** Widths the picture of the jump has for a prompt, in game pixels (jump-view.test.ts has the same). */
const PROMPT_MAX_PX = { mouse: 316, touch: 252, tilt: 252 } as const;
const SCHEMES = ["mouse", "touch", "tilt"] as const;

const idOf = (path: string): string => path.replace(/^\.\/locales\/(.*)\.ts$/u, "$1");

/** Every string of a part of a catalog, with its path. */
function strings(part: unknown, path: string): [string, string][] {
  if (typeof part === "string") return [[path, part]];
  if (typeof part !== "object" || part === null) return [];
  return Object.entries(part).flatMap(([key, value]) => strings(value, `${path}.${key}`));
}

describe("the catalogs of the other languages", () => {
  it("are named after a language of the game", () => {
    const ids = Object.keys(CATALOGS).map(idOf);
    expect(ids.filter((id) => !(LANGUAGE_IDS as readonly string[]).includes(id))).toEqual([]);
  });

  for (const [path, { messages }] of Object.entries(CATALOGS)) {
    const id = idOf(path);

    describe(`language ${id}`, () => {
      const listed = Object.entries(SAME_IN_LANGUAGES)
        .filter(([, languages]) => languages.some((language) => language === id))
        .map(([at]) => at);

      it("translates every text and keeps every value", () => {
        const japanese = id === "ja";
        const allowSame = [...SAME_IN_EVERY_LANGUAGE, ...listed, ...(japanese ? ASCII_IN_JAPANESE : [])];
        const rules = { allowSame, japanese };
        expect(catalogProblems(UI_TEXT, messages, rules)).toEqual([]);
      });

      it("needs each exception listed for it", () => {
        const problems = catalogProblems(UI_TEXT, messages, { allowSame: [] });
        expect(listed.filter((at) => !problems.includes(`${at}: same as Polish`))).toEqual([]);
      });

      it("writes the picture's texts in letters its font has, within its width", () => {
        // Japanese is written with the glyphs the game gives the font along with that language.
        const wideGlyphs = id === "ja" ? JAPANESE_GLYPHS : {};
        setWideGlyphs(wideGlyphs);
        const drawn = [...strings(messages.hud, "hud"), ...strings(messages.ownHills, "ownHills")];
        const unknown = drawn.flatMap(([at, text]) =>
          Array.from(text)
            .filter((ch) => ch !== "\u2009" && !/\p{M}/u.test(ch) && !fontDraws(ch) && !(ch in wideGlyphs))
            .map((ch) => `${at}: ${ch}`),
        );
        expect(unknown).toEqual([]);
        const { prompts } = messages.hud;
        const wide = SCHEMES.flatMap((scheme) =>
          Object.entries(prompts[scheme])
            .filter(([, text]) => textWidth(text) > PROMPT_MAX_PX[scheme])
            .map(([key, text]) => `${scheme}.${key}: ${textWidth(text)} px`),
        );
        expect(wide).toEqual([]);
      });
    });
  }
});
