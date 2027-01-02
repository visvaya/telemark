import { describe, expect, it } from "vitest";
import { CHALLENGE } from "../challenge/challenge-rules";
import { ORIGINAL_HILL_COUNTRY } from "../game/hill-choice";
import { HILL_TITLE_MAX_WIDTH_PX } from "../hills/hill-title";
import { OWN_HILL_SPECS } from "../hills/own-hills";
import { ROOM } from "../multiplayer/room-rules";
import { JAPANESE_GLYPHS } from "../render/japanese-glyphs";
import { fontDraws, setWideGlyphs, textWidth } from "../render/pixel-font";
import { LANGUAGE_IDS, type LanguageId } from "./language";
import type { Messages } from "./messages";
import type { RoomsMessages } from "./rooms-messages";
import { catalogProblems } from "./test-support/catalog-rules";
import {
  ASCII_IN_JAPANESE,
  SAME_AS_ENGLISH_IN_LANGUAGES,
  SAME_IN_EVERY_LANGUAGE,
  SAME_IN_LANGUAGES,
} from "./test-support/same-as-source";
import { messages as polish } from "./locales/pl";
import { messages as french } from "./locales/fr";
import { messages as japaneseCatalog } from "./locales/ja";
import { rooms as polishRooms } from "./rooms/pl";

const CATALOGS = import.meta.glob<{ messages: Messages }>(["./locales/*.ts", "!./locales/pl.ts"], { eager: true });
const ROOM_CATALOGS = import.meta.glob<{ rooms: RoomsMessages }>(["./rooms/*.ts", "!./rooms/pl.ts"], { eager: true });

/** Widths the picture of the jump has for a prompt, in game pixels (jump-view.test.ts has the same). */
const PROMPT_MAX_PX = { mouse: 316, touch: 252, screen: 252, tilt: 252 } as const;
const SCHEMES = ["mouse", "touch", "screen", "tilt"] as const;

const idOf = (path: string): string => path.replace(/^\.\/locales\/(.*)\.ts$/u, "$1");
const roomIdOf = (path: string): string => path.replace(/^\.\/rooms\/(.*)\.ts$/u, "$1");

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
const marked = (catalog: unknown): string[] =>
  strings(catalog, "").flatMap(([at, text]) => (/[|~]/u.test(text) ? [at] : []));

/** The main catalog and the room catalog of one language, as the screens show them together. */
type Catalog = Omit<Messages, "rooms"> & { readonly rooms: Messages["rooms"] & RoomsMessages };

/** The room catalog of every language, by its id. */
const ROOM_CATALOGS_BY_ID: Readonly<Record<string, RoomsMessages>> = {
  pl: polishRooms,
  ...Object.fromEntries(
    Object.entries(ROOM_CATALOGS).map(([path, { rooms }]): [string, RoomsMessages] => [roomIdOf(path), rooms]),
  ),
};

/** One language's main catalog with its room catalog joined into `rooms`. */
const joined = (id: string, messages: Messages): Catalog => {
  const rooms = ROOM_CATALOGS_BY_ID[id];
  if (rooms === undefined) throw new Error(`no room catalog for ${id}`);
  return { ...messages, rooms: { ...messages.rooms, ...rooms } };
};

const POLISH = joined("pl", polish);
const OTHER_CATALOGS: readonly [string, Catalog][] = Object.entries(CATALOGS).map(
  ([path, { messages }]): [string, Catalog] => {
    const id = idOf(path);
    return [id, joined(id, messages)];
  },
);
const catalogFor = (id: string): Catalog => {
  const found = OTHER_CATALOGS.find(([one]) => one === id);
  if (found === undefined) throw new Error(`no catalog for ${id}`);
  return found[1];
};
const ENGLISH = catalogFor("en");

/** Every catalog of the game, the Polish one first. */
const ALL_CATALOGS: readonly [string, Catalog][] = [["pl", POLISH], ...OTHER_CATALOGS];

/** Whether a value is an object with keys that can be read. */
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

/** Whether a value can be called, as a text function is. */
const isFunction = (value: unknown): value is (...args: readonly unknown[]) => unknown => typeof value === "function";

/** The part of a catalog at a dotted path. */
const atPath = (catalog: unknown, path: string): unknown =>
  path.split(".").reduce<unknown>((part, key) => (isRecord(part) ? part[key] : undefined), catalog);

describe("the report mail of a chat line in a room", () => {
  it.each(ALL_CATALOGS)("holds no soft hyphen in its words or fields in %s", (_id, messages) => {
    const body = messages.rooms.report.body("ACDEFG", "Konstantynopolit", "2026-12-30T00:00:00.000Z", "Cześć");
    expect(body).not.toContain("\u00ad");
    expect(messages.rooms.report.subject("ACDEFG")).not.toContain("\u00ad");
  });
});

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

describe("a distance and its unit", () => {
  it.each(ALL_CATALOGS)("stay on one line in %s", (_id, { competition, hud, replays }) => {
    const texts = [
      competition.distance("100,50"),
      competition.hillRecord("100,50", "Ala"),
      replays.distance("100,50", true),
      hud.recordOld("100,50", "Ala"),
      hud.recordOld("100,50"),
    ];
    // Either no space, as Japanese may write it, or one that never breaks.
    for (const text of texts) expect(text).toMatch(/100,50\u00a0?m/u);
  });
});

// The paragraph before the daily challenge's is the rooms'; it tells how long a room is kept without activity.
/** The stem of each language's word for the room, in lower case. */
const ROOM_STEMS: Readonly<Record<LanguageId, string>> = {
  pl: "pokój",
  en: "room",
  de: "raum",
  nb: "rom",
  sl: "sob",
  fi: "huone",
  fr: "salon",
  ja: "ルーム",
  cs: "místnost",
  sk: "miestnos",
};

describe("the notes about the leader of a room, shown beside the winner", () => {
  it.each(LANGUAGE_IDS)("say that it is the leader of the room, in %s", (id) => {
    const rooms = ROOM_CATALOGS_BY_ID[id];
    for (const note of [rooms?.result.rematchByLeader, rooms?.series.nextByLeader]) {
      expect(note?.toLowerCase().replaceAll(String.fromCodePoint(0xad), "")).toContain(ROOM_STEMS[id]);
    }
  });
});

describe("the minutes a multiplayer room is kept", () => {
  it.each(ALL_CATALOGS)("are told as the rules have them in %s", (_id, messages) => {
    expect(messages.about.privacy.paragraphs.at(-2)).toContain(String(ROOM.IDLE_ROOM_MS / 60_000));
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

describe("the messages that take a count", () => {
  const counts = [1, 2, 3, 5, 22] as const;

  /** Every message that counts things or units, and the arguments that give it the count. */
  const calls: readonly (readonly [string, (count: number) => readonly unknown[]])[] = [
    ["hud.contestPlace", (count) => [1, count]],
    ["menu.originalCount", (count) => [count]],
    ["competition.teamSummary", (count) => [count]],
    ["competition.summary", (count) => [count]],
    ["competition.eventCount", (count) => [count]],
    ["competition.podiumEntry", (count) => [1, "Name", 180, count]],
    ["competition.podiumWins", (count) => [count]],
    ["challenge.resultNote", (count) => ["Day", count]],
    ["challenge.tableCount", (count) => [count]],
    ["challenge.keeps", (count) => [count]],
    ["challenge.watchAfter", (count) => [count]],
    ["challenge.waiting.kept", (count) => [count]],
    ["challenge.dropped.expired", (count) => [count]],
    ["replays.removed", (count) => [count]],
    ["replays.olderRemoved", (count) => [count]],
    ["replays.foldedSelected", (count) => [count]],
    ["replays.imported", (count) => [count, count]],
    ["replays.importUnreadable", (count) => [count]],
    ["replays.importSkipped", (count) => [count]],
    ["replays.importUnplaceable", (count) => [count, ["Reason"]]],
    ["replays.importCleanedAway", (count) => [count]],
    ["replays.importUntrue", (count) => [count]],
    ["replays.rplCheckingMany", (count) => [count, count]],
    ["replays.rplExportedMany", (count) => [count, "shared", { approximate: 0, unfit: 0, ownHills: 0 }]],
    ["replays.rplExportedMany", (count) => [2, "downloaded", { approximate: count, unfit: count, ownHills: count }]],
    ["replays.rplNoneFit", (count) => [count, count]],
    ["replays.deleteTitle", (count) => [count, false]],
    ["replays.deleteTitle", (count) => [count, true]],
    ["replays.oldestSummary", (count) => [count]],
    ["gameFiles.loaded", (count) => [count]],
    ["gameFiles.loadedWithNames", (count) => [count]],
    ["gameFiles.loadedWithoutDat", (count) => [count]],
    ["settings.replays.recent", (count) => [count]],
  ];

  it.each(ALL_CATALOGS)("give the count for every count in %s", (id, messages) => {
    for (const [path, argsOf] of calls) {
      const give = atPath(messages, path);
      if (!isFunction(give)) throw new TypeError(`${id} ${path}: not a function`);
      for (const count of counts) {
        const text = give(...argsOf(count));
        if (typeof text !== "string") throw new TypeError(`${id} ${path} ${count}: not a text`);
        expect(text).toContain(String(count));
      }
    }
  });

  const oldestSummary: Readonly<Record<string, readonly [string, string, string, string, string]>> = {
    pl: [
      "1 powtórka, bez rekordów",
      "2 powtórki, bez rekordów",
      "3 powtórki, bez rekordów",
      "5 powtórek, bez rekordów",
      "22 powtórki, bez rekordów",
    ],
    cs: [
      "1 záznam, bez rekordů",
      "2 záznamy, bez rekordů",
      "3 záznamy, bez rekordů",
      "5 záznamů, bez rekordů",
      "22 záznamů, bez rekordů",
    ],
    de: [
      "1 Wiederholung, ohne Rekorde",
      "2 Wiederholungen, ohne Rekorde",
      "3 Wiederholungen, ohne Rekorde",
      "5 Wiederholungen, ohne Rekorde",
      "22 Wiederholungen, ohne Rekorde",
    ],
    en: [
      "1 replay, no records",
      "2 replays, no records",
      "3 replays, no records",
      "5 replays, no records",
      "22 replays, no records",
    ],
    fi: [
      "1 uusinta, ilman ennätyksiä",
      "2 uusintaa, ilman ennätyksiä",
      "3 uusintaa, ilman ennätyksiä",
      "5 uusintaa, ilman ennätyksiä",
      "22 uusintaa, ilman ennätyksiä",
    ],
    fr: [
      "1 replay, sans records",
      "2 replays, sans records",
      "3 replays, sans records",
      "5 replays, sans records",
      "22 replays, sans records",
    ],
    ja: [
      "1件のリプレイ、記録なし",
      "2件のリプレイ、記録なし",
      "3件のリプレイ、記録なし",
      "5件のリプレイ、記録なし",
      "22件のリプレイ、記録なし",
    ],
    nb: [
      "1 reprise, uten rekorder",
      "2 repriser, uten rekorder",
      "3 repriser, uten rekorder",
      "5 repriser, uten rekorder",
      "22 repriser, uten rekorder",
    ],
    sk: [
      "1 záznam, bez rekordov",
      "2 záznamy, bez rekordov",
      "3 záznamy, bez rekordov",
      "5 záznamov, bez rekordov",
      "22 záznamov, bez rekordov",
    ],
    sl: [
      "1 posnetek, brez rekordov",
      "2 posnetka, brez rekordov",
      "3 posnetki, brez rekordov",
      "5 posnetkov, brez rekordov",
      "22 posnetkov, brez rekordov",
    ],
  };

  const deleteTitle: Readonly<Record<string, readonly [string, string, string, string, string]>> = {
    pl: ["Usunąć 1 powtórkę?", "Usunąć 2 powtórki?", "Usunąć 3 powtórki?", "Usunąć 5 powtórek?", "Usunąć 22 powtórki?"],
    cs: ["Smazat 1 záznam?", "Smazat 2 záznamy?", "Smazat 3 záznamy?", "Smazat 5 záznamů?", "Smazat 22 záznamů?"],
    de: [
      "1 Wiederholung löschen?",
      "2 Wiederholungen löschen?",
      "3 Wiederholungen löschen?",
      "5 Wiederholungen löschen?",
      "22 Wiederholungen löschen?",
    ],
    en: ["Delete 1 replay?", "Delete 2 replays?", "Delete 3 replays?", "Delete 5 replays?", "Delete 22 replays?"],
    fi: [
      "Poistetaanko 1 uusinta?",
      "Poistetaanko 2 uusintaa?",
      "Poistetaanko 3 uusintaa?",
      "Poistetaanko 5 uusintaa?",
      "Poistetaanko 22 uusintaa?",
    ],
    fr: [
      "Supprimer 1 replay\u00a0?",
      "Supprimer 2 replays\u00a0?",
      "Supprimer 3 replays\u00a0?",
      "Supprimer 5 replays\u00a0?",
      "Supprimer 22 replays\u00a0?",
    ],
    ja: [
      "1件のリプレイを削除しますか？",
      "2件のリプレイを削除しますか？",
      "3件のリプレイを削除しますか？",
      "5件のリプレイを削除しますか？",
      "22件のリプレイを削除しますか？",
    ],
    nb: ["Slette 1 reprise?", "Slette 2 repriser?", "Slette 3 repriser?", "Slette 5 repriser?", "Slette 22 repriser?"],
    sk: [
      "Vymazať 1 záznam?",
      "Vymazať 2 záznamy?",
      "Vymazať 3 záznamy?",
      "Vymazať 5 záznamov?",
      "Vymazať 22 záznamov?",
    ],
    sl: [
      "Izbrisati 1 posnetek?",
      "Izbrisati 2 posnetka?",
      "Izbrisati 3 posnetke?",
      "Izbrisati 5 posnetkov?",
      "Izbrisati 22 posnetkov?",
    ],
  };

  const deleteTitleRecords: Readonly<Record<string, readonly [string, string, string, string, string]>> = {
    pl: [
      "Usunąć 1 powtórkę rekordu?",
      "Usunąć 2 powtórki rekordów?",
      "Usunąć 3 powtórki rekordów?",
      "Usunąć 5 powtórek rekordów?",
      "Usunąć 22 powtórki rekordów?",
    ],
    cs: [
      "Smazat 1 záznam rekordu?",
      "Smazat 2 záznamy rekordů?",
      "Smazat 3 záznamy rekordů?",
      "Smazat 5 záznamů rekordů?",
      "Smazat 22 záznamů rekordů?",
    ],
    de: [
      "1 Wiederholung des Rekords löschen?",
      "2 Wiederholungen der Rekorde löschen?",
      "3 Wiederholungen der Rekorde löschen?",
      "5 Wiederholungen der Rekorde löschen?",
      "22 Wiederholungen der Rekorde löschen?",
    ],
    en: [
      "Delete 1 replay of a record?",
      "Delete 2 replays of records?",
      "Delete 3 replays of records?",
      "Delete 5 replays of records?",
      "Delete 22 replays of records?",
    ],
    fi: [
      "Poistetaanko 1 uusinta ennätyksestä?",
      "Poistetaanko 2 uusintaa ennätyksistä?",
      "Poistetaanko 3 uusintaa ennätyksistä?",
      "Poistetaanko 5 uusintaa ennätyksistä?",
      "Poistetaanko 22 uusintaa ennätyksistä?",
    ],
    fr: [
      "Supprimer 1 replay d'un record\u00a0?",
      "Supprimer 2 replays de records\u00a0?",
      "Supprimer 3 replays de records\u00a0?",
      "Supprimer 5 replays de records\u00a0?",
      "Supprimer 22 replays de records\u00a0?",
    ],
    ja: [
      "1件のリプレイ（記録）を削除しますか？",
      "2件のリプレイ（記録）を削除しますか？",
      "3件のリプレイ（記録）を削除しますか？",
      "5件のリプレイ（記録）を削除しますか？",
      "22件のリプレイ（記録）を削除しますか？",
    ],
    nb: [
      "Slette 1 reprise av rekorden?",
      "Slette 2 repriser av rekordene?",
      "Slette 3 repriser av rekordene?",
      "Slette 5 repriser av rekordene?",
      "Slette 22 repriser av rekordene?",
    ],
    sk: [
      "Vymazať 1 záznam rekordu?",
      "Vymazať 2 záznamy rekordov?",
      "Vymazať 3 záznamy rekordov?",
      "Vymazať 5 záznamov rekordov?",
      "Vymazať 22 záznamov rekordov?",
    ],
    sl: [
      "Izbrisati 1 posnetek rekorda?",
      "Izbrisati 2 posnetka rekordov?",
      "Izbrisati 3 posnetke rekordov?",
      "Izbrisati 5 posnetkov rekordov?",
      "Izbrisati 22 posnetkov rekordov?",
    ],
  };

  it.each(ALL_CATALOGS)("names the oldest replays in %s", (id, messages) => {
    expect(counts.map((count) => messages.replays.oldestSummary(count))).toEqual(oldestSummary[id]);
  });

  it.each(ALL_CATALOGS)("asks to delete replays in %s", (id, messages) => {
    expect(counts.map((count) => messages.replays.deleteTitle(count, false))).toEqual(deleteTitle[id]);
    expect(counts.map((count) => messages.replays.deleteTitle(count, true))).toEqual(deleteTitleRecords[id]);
  });
});

describe("the general request failure of the daily challenge", () => {
  const neutral: Readonly<Record<string, string>> = {
    pl: "Serwer nie odpowiedział poprawnie. Możesz spróbować za chwilę.",
    en: "The server did not answer properly. You can try again in a moment.",
    de: "Der Server hat nicht richtig geantwortet. Du kannst es gleich noch einmal versuchen.",
    nb: "Serveren svarte ikke riktig. Du kan prøve igjen om litt.",
    sl: "Strežnik ni odgovoril pravilno. Čez trenutek lahko poskusiš znova.",
    fi: "Palvelin ei vastannut oikein. Voit yrittää hetken kuluttua uudelleen.",
    fr: "Le serveur n’a pas répondu correctement. Tu pourras réessayer dans un instant.",
    ja: "サーバーが正しく応答しませんでした。少し待てばもう一度試せます。",
    cs: "Server neodpověděl správně: za chvíli to můžeš zkusit znovu.",
    sk: "Server neodpovedal správne: o chvíľu to môžeš skúsiť znova.",
  };

  it.each(ALL_CATALOGS)("speaks of the server and a new try, not of saving, in %s", (id, messages) => {
    expect(messages.challenge.errors.failed).toBe(neutral[id]);
  });
});

describe("the place of a daily challenge jump in French", () => {
  it("uses the ordinal of the place, so first place is 1re place", () => {
    expect(french.challenge.resultPlace(1)).toBe("1re place");
    expect(french.challenge.resultPlace(2)).toBe("2e place");
  });
});

describe("the two sentences of the challenge beside the training action and the table", () => {
  it("are about this game and about the day, not another game or today, in Japanese", () => {
    expect(japaneseCatalog.challenge.offlineNote).toContain("ゲームのほかの部分");
    expect(japaneseCatalog.challenge.offlineNote).not.toContain("ほかのゲーム");
    expect(japaneseCatalog.challenge.tableOfDay).not.toContain("今日");
  });
});

describe("the catalogs of the other languages", () => {
  it("are named after a language of the game", () => {
    const ids = [...Object.keys(CATALOGS).map(idOf), ...Object.keys(ROOM_CATALOGS).map(roomIdOf)];
    expect(ids.filter((id) => !(LANGUAGE_IDS as readonly string[]).includes(id))).toEqual([]);
  });

  for (const [id, messages] of OTHER_CATALOGS) {
    describe(`language ${id}`, () => {
      const listed = listedFor(SAME_IN_LANGUAGES, id);

      it("translates every text and keeps every value", () => {
        const japanese = id === "ja";
        const allowSame = [...SAME_IN_EVERY_LANGUAGE, ...listed, ...(japanese ? ASCII_IN_JAPANESE : [])];
        const rules = { allowSame, japanese };
        expect(catalogProblems(POLISH, messages, rules)).toEqual([]);
      });

      it("needs each exception listed for it", () => {
        const problems = catalogProblems(POLISH, messages, { allowSame: [] });
        expect(listed.filter((at) => !problems.includes(`${at}: same as the source`))).toEqual([]);
      });

      // "|" and "~" are marks only where the page sets a text (src/ui/typeset.ts); anywhere else they are shown.
      it("marks breaks only in texts the page sets, which the Polish catalog marks too", () => {
        const set = new Set(marked(POLISH));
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
  const others = OTHER_CATALOGS.filter(([id]) => id !== "en");

  for (const [id, messages] of others) {
    describe(`language ${id}`, () => {
      const asEnglish = listedFor(SAME_AS_ENGLISH_IN_LANGUAGES, id);

      it("leaves no text in English", () => {
        const allowSame = [...SAME_IN_EVERY_LANGUAGE, ...asEnglish];
        expect(catalogProblems(ENGLISH, messages, { allowSame })).toEqual([]);
      });

      it("needs each English exception listed for it", () => {
        const problems = catalogProblems(ENGLISH, messages, { allowSame: [] });
        expect(asEnglish.filter((at) => !problems.includes(`${at}: same as the source`))).toEqual([]);
      });
    });
  }
});
