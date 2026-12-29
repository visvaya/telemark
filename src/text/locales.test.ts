import { describe, expect, it } from "vitest";
import { CHALLENGE } from "../challenge/challenge-rules";
import { ORIGINAL_HILL_COUNTRY } from "../game/hill-choice";
import { HILL_TITLE_MAX_WIDTH_PX } from "../hills/hill-title";
import { OWN_HILL_SPECS } from "../hills/own-hills";
import { JAPANESE_GLYPHS } from "../render/japanese-glyphs";
import { fontDraws, setWideGlyphs, textWidth } from "../render/pixel-font";
import { LANGUAGE_IDS } from "./language";
import type { Messages } from "./messages";
import { catalogProblems } from "./test-support/catalog-rules";
import {
  ASCII_IN_JAPANESE,
  SAME_AS_ENGLISH_IN_LANGUAGES,
  SAME_IN_EVERY_LANGUAGE,
  SAME_IN_LANGUAGES,
} from "./test-support/same-as-source";
import { messages as english } from "./locales/en";
import { messages as polish } from "./locales/pl";

const CATALOGS = import.meta.glob<{ messages: Messages }>(["./locales/*.ts", "!./locales/pl.ts"], { eager: true });

/** Widths the picture of the jump has for a prompt, in game pixels (jump-view.test.ts has the same). */
const PROMPT_MAX_PX = { mouse: 316, touch: 252, screen: 252, tilt: 252 } as const;
const SCHEMES = ["mouse", "touch", "screen", "tilt"] as const;

const idOf = (path: string): string => path.replace(/^\.\/locales\/(.*)\.ts$/u, "$1");

/** The paths of an exception list that name this language. */
const listedFor = (list: typeof SAME_IN_LANGUAGES, id: string): string[] =>
  Object.entries(list)
    .filter(([, languages]) => languages.some((language) => language === id))
    .map(([at]) => at);

/** Every string of a part of a catalog, with its path. */
function strings(part: unknown, path: string): [string, string][] {
  if (typeof part === "string") return [[path, part]];
  if (typeof part !== "object" || part === null) return [];
  return Object.entries(part).flatMap(([key, value]) => strings(value, `${path}.${key}`));
}

/** An original hill's K point, with as many digits as the longest has. */
const LONG_K_POINT_M = 200;

/** The paths of the plain texts that carry a break mark. */
const marked = (catalog: Messages): string[] =>
  strings(catalog, "").flatMap(([at, text]) => (/[|~]/u.test(text) ? [at] : []));

/** Every catalog of the game, the Polish one first. */
const ALL_CATALOGS: [string, Messages][] = [
  ["pl", polish],
  ...Object.entries(CATALOGS).map(([path, { messages }]): [string, Messages] => [idOf(path), messages]),
];

describe("the count of players in the table", () => {
  const expected: Readonly<Record<string, readonly [string, string, string]>> = {
    pl: ["Tabela, 1 gracz", "Tabela, 2 graczy", "Tabela, 5 graczy"],
    en: ["Table, 1 player", "Table, 2 players", "Table, 5 players"],
    de: ["Tabelle, 1 Spieler", "Tabelle, 2 Spieler", "Tabelle, 5 Spieler"],
    nb: ["Tabell, 1 hopper", "Tabell, 2 hoppere", "Tabell, 5 hoppere"],
    sl: ["Tabela, 1 skakalec", "Tabela, 2 skakalca", "Tabela, 5 skakalcev"],
    fi: ["Taulukko, 1 hyppääjä", "Taulukko, 2 hyppääjää", "Taulukko, 5 hyppääjää"],
    fr: ["Tableau, 1 sauteur", "Tableau, 2 sauteurs", "Tableau, 5 sauteurs"],
    ja: ["順位表、1人", "順位表、2人", "順位表、5人"],
    cs: ["Tabulka, 1 hráč", "Tabulka, 2 hráči", "Tabulka, 5 hráčů"],
    sk: ["Tabuľka, 1 skokan", "Tabuľka, 2 skokani", "Tabuľka, 5 skokanov"],
  };

  it.each(ALL_CATALOGS)("uses the right forms in %s", (id, messages) => {
    expect([1, 2, 5].map((count) => messages.challenge.tableCount(count))).toEqual(expected[id]);
  });
});

describe("the words of the names of downloaded files", () => {
  it.each(ALL_CATALOGS)("are ASCII in %s", (_id, messages) => {
    expect(Object.values(messages.fileNames).filter((word) => !/^[a-z]+$/u.test(word))).toEqual([]);
  });
});

// The last paragraph of the privacy text is the daily challenge's; it tells how long it keeps a jump.
describe("the days the daily challenge keeps a jump", () => {
  it.each(ALL_CATALOGS)("are told as the rules have them in %s", (_id, messages) => {
    expect(messages.about.privacy.paragraphs.at(-1)).toContain(String(CHALLENGE.RETENTION_DAYS));
  });
});

// Only the Polish game names the original's hills as the player's Dsj.dat does; every other names them by number.
describe("the message of hills loaded with a Dsj.dat", () => {
  it.each(ALL_CATALOGS.filter(([id]) => id !== "pl"))("claims no names from it in %s", (_id, messages) => {
    expect(messages.gameFiles.loadedWithNames(7)).toBe(messages.gameFiles.loaded(7));
  });
});

describe("the hill titles of the picture", () => {
  it.each(ALL_CATALOGS)("fit their room in %s", (id, messages) => {
    setWideGlyphs(id === "ja" ? JAPANESE_GLYPHS : {});
    const names: Readonly<Record<string, string | undefined>> = messages.ownHills;
    const titles = [
      ...OWN_HILL_SPECS.map((spec) => messages.hillLabel(names[spec.id] ?? spec.name, spec.kPointM)),
      // Hills of the original that have no name of their own are named after their countries.
      ...ORIGINAL_HILL_COUNTRY.map((country) =>
        messages.hillLabel(messages.flags.countryName[country], LONG_K_POINT_M),
      ),
      ...messages.townHills.map((name) => messages.hillLabel(name, LONG_K_POINT_M)),
    ];
    expect(titles.filter((title) => textWidth(title) > HILL_TITLE_MAX_WIDTH_PX)).toEqual([]);
  });
});

describe("the catalogs of the other languages", () => {
  it("are named after a language of the game", () => {
    const ids = Object.keys(CATALOGS).map(idOf);
    expect(ids.filter((id) => !(LANGUAGE_IDS as readonly string[]).includes(id))).toEqual([]);
  });

  for (const [path, { messages }] of Object.entries(CATALOGS)) {
    const id = idOf(path);

    describe(`language ${id}`, () => {
      const listed = listedFor(SAME_IN_LANGUAGES, id);

      it("translates every text and keeps every value", () => {
        const japanese = id === "ja";
        const allowSame = [...SAME_IN_EVERY_LANGUAGE, ...listed, ...(japanese ? ASCII_IN_JAPANESE : [])];
        const rules = { allowSame, japanese };
        expect(catalogProblems(polish, messages, rules)).toEqual([]);
      });

      it("needs each exception listed for it", () => {
        const problems = catalogProblems(polish, messages, { allowSame: [] });
        expect(listed.filter((at) => !problems.includes(`${at}: same as the source`))).toEqual([]);
      });

      // "|" and "~" are marks only where the page sets a text (src/ui/typeset.ts); anywhere else they are shown.
      it("marks breaks only in texts the page sets, which the Polish catalog marks too", () => {
        const set = new Set(marked(polish));
        // The About screen sets every section and paragraph, also one whose Polish text needs no mark.
        const stray = marked(messages).filter((at) => !set.has(at) && !/^\.about\.(sections|privacy)\./u.test(at));
        expect(stray).toEqual([]);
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

// Where a text differs from Polish it can still be the English one, left in place.
describe("the catalogs translated besides English", () => {
  const others = Object.entries(CATALOGS).filter(([path]) => idOf(path) !== "en");

  for (const [path, { messages }] of others) {
    const id = idOf(path);

    describe(`language ${id}`, () => {
      const asEnglish = listedFor(SAME_AS_ENGLISH_IN_LANGUAGES, id);

      it("leaves no text in English", () => {
        const allowSame = [...SAME_IN_EVERY_LANGUAGE, ...asEnglish];
        expect(catalogProblems(english, messages, { allowSame })).toEqual([]);
      });

      it("needs each English exception listed for it", () => {
        const problems = catalogProblems(english, messages, { allowSame: [] });
        expect(asEnglish.filter((at) => !problems.includes(`${at}: same as the source`))).toEqual([]);
      });
    });
  }
});
