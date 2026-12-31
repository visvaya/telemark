import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSync } from "oxc-parser";
import { describe, expect, it, vi } from "vitest";
import { OWN_HILL_SPECS } from "../hills/own-hills";
import { ROOMS_TEXT, UI_TEXT } from "./ui-text";

const SRC = fileURLToPath(new URL("..", import.meta.url));
const repositoryFile = (path: string): string => readFileSync(join(SRC, "..", path), "utf8");

/**
 * Where Polish letters with diacritics may stay outside the text module. The simulation, the reading of the
 * original's files and the glyphs of the pixel font are left out as a whole; tests are left out too.
 */
const SKIPPED = [/^text\/(?:locales|rooms)\//, /^sim\//, /^original\//, /^render\/pixel-font\.ts$/, /\.test\.tsx?$/];

const ALLOWED = {
  // The names of hills are data: the original's Polish hills, as v2.10P names them, and the game's own hills.
  "game/hill-choice.ts": "hill names",
  "hills/own-hills.ts": "hill names",
  "hills/own-hills-large.ts": "hill names",
  // The comments quote the part names of the original's colour editor from Dsj.dat.
  "game/outfit.ts": "original texts quoted in comments",
  // A character the Polish font face declares, so that the face is loaded; not a text for the player.
  "ui/web-fonts.ts": "font sample character",
} as const;

const DIACRITIC = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/;

/**
 * A JSX attribute that a player reads or hears, given a non-empty literal instead of a text from the module:
 * "...", {"..."} or {`...`}. An empty one stays allowed (alt="" marks a picture as decoration).
 */
const LITERAL_TEXT_ATTRIBUTE =
  /(?<![\w-])(aria-label|aria-description|aria-roledescription|aria-valuetext|aria-placeholder|title|alt|placeholder|label)=\{?\s*(["'`])(?!\2)/g;

/** The text attributes of a source that hold a literal, as `name=` with the line they are on. */
function literalTextAttributes(source: string): string[] {
  return source
    .split("\n")
    .flatMap((line, index) =>
      [...line.matchAll(LITERAL_TEXT_ATTRIBUTE)].map((match) => `${match[1] ?? ""}= on line ${index + 1}`),
    );
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** A podium entry of the leader with `wins` wins. */
const podiumEntryWith = (wins: number) => UI_TEXT.competition.podiumEntry(1, "K. Morioka", 180, wins);

/** A text without the marks of its places of division. */
const plain = (text: string): string => text.replaceAll("|", "");

/** The steps for a computer. */
const computer = (steps: readonly { title: string; text: string }[]) =>
  steps.filter((step) => step.title.startsWith("Komputer"));

describe("interface texts", () => {
  /**
   * A rough guard: a Polish text written without any diacritic gets past it. Text typed between JSX tags is
   * caught by the lint rule react/jsx-no-literals and text in the attributes a player reads or hears by the test
   * below, whatever its letters. Texts drawn into the picture of the jump are checked against a pseudo-language in
   * src/render/jump-view.text-source.test.ts. What none of them sees is a text without diacritics in a plain
   * string of another .ts file (a screen reader announcement, for example).
   */
  it("live in the text module, judged by Polish diacritics outside it", () => {
    const offenders = sourceFiles(SRC)
      .map((path) => relative(SRC, path).replaceAll("\\", "/"))
      .filter((path) => !SKIPPED.some((pattern) => pattern.test(path)) && !(path in ALLOWED))
      .filter((path) => DIACRITIC.test(readFileSync(join(SRC, path), "utf8")));
    expect(offenders).toEqual([]);
  });

  it("stay out of the page and the manifest, but for the page's Polish notes", () => {
    // The page holds its notes in every language; the Polish ones are marked as such.
    const page = repositoryFile("index.html").replaceAll(/<span lang="pl"[^>]*>[^]*?<\/span\s*>/g, "");
    expect(page).not.toMatch(DIACRITIC);
    expect(repositoryFile("public/manifest.webmanifest")).not.toMatch(DIACRITIC);
  });

  it("are not typed into the attributes of JSX that a player reads or hears", () => {
    const offenders = sourceFiles(SRC)
      .map((path) => relative(SRC, path).replaceAll("\\", "/"))
      .filter((path) => path.endsWith(".tsx") && !SKIPPED.some((pattern) => pattern.test(path)))
      .flatMap((path) => literalTextAttributes(readFileSync(join(SRC, path), "utf8")).map((at) => `${path}: ${at}`));
    expect(offenders).toEqual([]);
  });

  it("finds a literal in a text attribute, in each way JSX can write it", () => {
    const source = [
      '<button aria-label="Start">',
      "<img alt={'flaga'} />",
      "<Pad label={`L: start`} />",
      '<p title="Menu" className="note">',
    ].join("\n");
    expect(literalTextAttributes(source)).toEqual([
      "aria-label= on line 1",
      "alt= on line 2",
      "label= on line 3",
      "title= on line 4",
    ]);
    // Texts from the module, references to other elements, an empty alt and other attributes pass.
    const clean = [
      "<button aria-label={UI_TEXT.back}>",
      '<nav aria-labelledby="menu-title" className="menu">',
      '<img alt="" src={flag} />',
      '<span aria-hidden="true">{JUMP_TEXT.pauseKey}</span>',
    ].join("\n");
    expect(literalTextAttributes(clean)).toEqual([]);
  });

  it("keeps each listed exception needed", () => {
    for (const path of Object.keys(ALLOWED)) expect(DIACRITIC.test(readFileSync(join(SRC, path), "utf8"))).toBe(true);
  });

  it("says that the fis rule gives no points for the round and names why a jump was disqualified", () => {
    expect(UI_TEXT.competition.disqualificationRules.fis).toBe("0 punktów za serię (FIS)");
    expect(UI_TEXT.disqualificationReasons).toEqual({
      timeout: "minął czas na start",
      earlyTakeoff: "za wczesne wybicie",
    });
  });

  it("writes texts with a value the way the screens showed them", () => {
    expect(UI_TEXT.hillLabel("Ćwiczebna", 90)).toBe("Ćwiczebna K90");
    expect(UI_TEXT.hud.distance("98,5")).toBe("98,5\u2009ｍ");
    expect(UI_TEXT.menu.filesRemembered(true, true)).toBe("Pliki (Dsj.exe, Dsj.dat) zapamiętane w tej przeglądarce.");
    expect(UI_TEXT.menu.filesRemembered(false, true)).toBe("Pliki (Dsj.dat) zapamiętane w tej przeglądarce.");
  });

  it("names the keys that close the tab and leave the full screen the way the platform has them", () => {
    expect(plain(UI_TEXT.menu.quitRefused(false))).toMatch(/Ctrl[+]W.*F11/u);
    expect(plain(UI_TEXT.menu.quitRefused(true))).toMatch(/Cmd[+]W.*Ctrl[+]Cmd[+]F/u);
    expect(plain(UI_TEXT.menu.quitRefused(true))).not.toMatch(/F11|Ctrl[+]W/u);
  });

  it("says the files, not a file, stay in the browser", () => {
    expect(UI_TEXT.more.filesHelp).toBe(
      "Skocznie z DSJ2 są w pliku Dsj.exe z twojej kopii gry. Pliki zostają w przeglądarce, nic nie jest wysyłane.",
    );
  });

  it("gives each browser on a computer its own step to install and, where the game can be removed, to remove", () => {
    const install = computer(UI_TEXT.install.steps);
    expect(install.map((step) => step.title)).toEqual([
      "Komputer: Chrome",
      "Komputer: Edge",
      "Komputer: Brave",
      "Komputer: Firefox (Windows: od wersji 143, wydanie ze sklepu Microsoft od 150)",
      "Komputer: Safari (Mac, od macOS 14)",
      "Komputer: inne przeglądarki",
    ]);
    expect(install[0]?.text).toContain("„Zainstaluj stronę jako aplikację…”");
    expect(install[1]?.text).toContain("„Zainstaluj tę witrynę jako aplikację”");
    expect(install[4]?.text).toContain("„Dodaj do Docka”");
    expect(install[5]?.text).toContain("Opera");
    const removal = computer(UI_TEXT.install.removal);
    expect(removal.map((step) => step.title)).toEqual([
      "Komputer: Chrome",
      "Komputer: Edge",
      "Komputer: Brave",
      "Komputer: Firefox",
      "Komputer: Mac",
    ]);
    expect(removal[2]?.text).toContain("brave://apps");
    // Firefox moves the game back into a tab, with the same icon the install step names.
    expect(install[3]?.text).toContain("ikonę aplikacji internetowych");
    expect(removal[3]?.text).toContain("ikonę aplikacji internetowych");
    expect(removal[3]?.text).toContain("zniknie z paska zadań");
    // The web app of a Mac lives in the Applications folder of the home folder.
    expect(removal[4]?.text).toContain("w katalogu domowym");
    // A step for a platform is read alone, so it does not open with the template "Wystarczy".
    for (const step of [...install, ...computer(UI_TEXT.install.removal)]) {
      expect(step.text).not.toMatch(/^Wystarczy/u);
    }
  });

  it("never says a downloaded file was saved: the page cannot know whether the save dialog was cancelled", () => {
    const downloaded = [
      UI_TEXT.competition.fileSaved.downloaded,
      UI_TEXT.replays.exported.downloaded,
      UI_TEXT.replays.rplExported.downloaded,
      UI_TEXT.replays.rplExportedMany(1, "downloaded", { approximate: 0, unfit: 0, ownHills: 0 }),
      UI_TEXT.replays.rplExportedMany(3, "downloaded", { approximate: 1, unfit: 1, ownHills: 1 }),
    ].map(plain);
    for (const text of downloaded) expect(text).not.toMatch(/zapisano/iu);
    expect(downloaded[0]).toBe("Plik zawodów jest gotowy: przeglądarka go zapisze albo zapyta, gdzie go zapisać.");
  });

  it("names the letter keys in the switch that turns them off", () => {
    expect(UI_TEXT.settings.shortcuts(["R", "P", "S", "Z", "X"], true)).toBe("Klawisze R, P, S, Z i X w skoku: wł.");
    expect(UI_TEXT.settings.shortcuts(["R", "P", "S", "Z", "X"], false)).toBe("Klawisze R, P, S, Z i X w skoku: wył.");
  });

  it("names the button of a replay's row after its action and the replay", () => {
    expect(UI_TEXT.replays.rowAction("Usuń", "Ćwiczebna K90")).toBe("Usuń: Ćwiczebna K90");
  });

  it("tells how long after its end the jumps of a day can be watched", () => {
    expect(UI_TEXT.challenge.watchAfter(15)).toBe(
      "Skoki z tego dnia można obejrzeć 15\u00a0minut po jego zakończeniu.",
    );
  });

  it("names every own hill as its spec does", () => {
    expect(UI_TEXT.ownHills).toEqual(Object.fromEntries(OWN_HILL_SPECS.map((hill) => [hill.id, hill.name])));
  });

  it("reads out a podium entry with the wins in the right form of the word", () => {
    expect(podiumEntryWith(0)).toBe("1. miejsce: K. Morioka, 180 pkt, 0 zwycięstw");
    expect(podiumEntryWith(1)).toBe("1. miejsce: K. Morioka, 180 pkt, 1 zwycięstwo");
    expect(podiumEntryWith(3)).toBe("1. miejsce: K. Morioka, 180 pkt, 3 zwycięstwa");
    expect(podiumEntryWith(5)).toBe("1. miejsce: K. Morioka, 180 pkt, 5 zwycięstw");
    expect(UI_TEXT.competition.podiumWins(2)).toBe("2 zw.");
  });
});

/**
 * Sample arguments a text function is tried with. A row whose arguments do not fit a function throws and gives
 * nothing for it; every function must give a text for at least one row (`silent` lists those that give none).
 */
const SAMPLE_ARGUMENTS: readonly (readonly unknown[])[] = [
  ["1", "1", "1", "1"],
  [1, 1, 1, 1],
  [["A", "B"], true],
  ["A", ["A", "B"]],
  [0, false, null, ""],
];

/** The texts of a part of the module, and the paths of its functions that gave no text. */
type Found = { texts: string[]; silent: string[] };

/** Every text of a part of the module: its strings, and what its functions give for the sample arguments. */
function everyText(value: unknown, path: string): Found {
  if (typeof value === "string") return { texts: [value], silent: [] };
  if (typeof value === "function") {
    const texts = SAMPLE_ARGUMENTS.flatMap((args) => {
      try {
        return everyText(Reflect.apply(value, undefined, args), path).texts;
      } catch {
        return [];
      }
    });
    return { texts, silent: texts.length === 0 ? [path] : [] };
  }
  if (typeof value === "object" && value !== null) {
    const parts = Object.entries(value).map(([key, part]) => everyText(part, `${path}.${key}`));
    return { texts: parts.flatMap((p) => p.texts), silent: parts.flatMap((p) => p.silent) };
  }
  return { texts: [], silent: [] };
}

/** A past-tense verb of the player in one gender ("zapisałeś", "zrobiłabyś"). */
const GENDERED = /\p{L}(?:łeś|łaś|łbyś|łabyś)(?!\p{L})/u;

/**
 * A form that gives the player a gender without a past tense: "Gotowi", "gotów", "jesteś pewna". "Gotowy" alone
 * stays out: a file is "gotowy" too.
 */
const GENDERED_FORM = /(?<!\p{L})(?:gotów|gotowi|pewien|(?:jestem|jesteś) (?:gotowy|gotowa|pewny|pewna))(?!\p{L})/iu;

/** A text as the player reads it: without the marks of `typeset` and without the names it quotes („…”). */
const asRead = (text: string): string =>
  text
    .replaceAll("|", "")
    .replaceAll("~", " ")
    .replaceAll(/„[^”]*”/gu, "„”");

/** Imperatives that give the player an order when they stand in a sentence (docs/voice.md). */
const ORDER =
  /(?<!\p{L})(kliknij|naciśnij|dotknij|przeciągnij|przesuwaj|przechylaj|obróć|obracaj|wybierz|zaznacz|odznacz|otwórz|zamknij|przytrzymaj|wczytaj|zapisz|zachowaj|skopiuj|eksportuj|usuń|zainstaluj|uruchom|przeładuj|sprawdź|spróbuj|poczekaj|potwierdź|puść|włącz|wyłącz|zmień|wróć|wyjdź|obejrzyj|skocz|rozpocznij|przerwij|zakończ|powtórz|pomiń|wznów|zapomnij|szukaj|załóż|zaktualizuj|odczekaj|pisz|napisz|podawaj|podaj|obrażaj|strasz|dołącz|wpisz|ukryj|pokaż|zgłoś|wyślij|odśwież|zostań|oddaj|cofnij)(?!\p{L})/giu;

/**
 * A full stop, question or exclamation mark that ends a sentence: at the end of the text or before a capital. Not
 * the dot of a file name (".rpl") or of an ordinal ("1. serię").
 */
const SENTENCE_END = /[.?!](?:$|\s+\p{Lu})/u;

/** A yes or no that a question's button may put before its verb (the replace and abandon questions). */
const ANSWER = /^(?:Tak|Nie), /u;

/** The words of a label that name its action: without an answer before them, notes in brackets, or a name after a colon. */
const actionOf = (read: string): string =>
  read
    .replace(ANSWER, "")
    .replaceAll(/\s*\([^)]*\)/gu, "")
    .split(": ")[0] ?? "";

/**
 * Whether a text gives an order. A label (a button, a menu item) starts with the verb of its action and is no
 * sentence: no sentence end and no clause after a comma. Any other text with an imperative of the list gives an
 * order. Capitals are the legends of the picture, which are labels.
 */
function givesOrder(text: string): boolean {
  const read = asRead(text);
  const orders = [...read.matchAll(ORDER)].filter((m) => m[0] !== m[0].toUpperCase());
  if (orders.length === 0) return false;
  const action = actionOf(read);
  const label = !SENTENCE_END.test(read) && !action.includes(", ") && action.search(ORDER) === 0;
  return !label;
}

describe("the voice of the texts (docs/voice.md)", () => {
  const found = everyText(UI_TEXT, "UI_TEXT");
  const roomFound = everyText(ROOMS_TEXT, "ROOMS_TEXT");
  const texts = [...found.texts, ...roomFound.texts];

  it("invites and explains in sentences instead of giving orders, except in the steps for a platform", () => {
    const platformSteps = new Set<string>(
      [...UI_TEXT.install.steps, ...UI_TEXT.install.removal].map((step) => step.text),
    );
    // The page's note to an old browser is held word for word as index.html has it, where it gives an order.
    const asOnThePage = UI_TEXT.page.oldBrowser;
    expect(texts.filter((text) => !platformSteps.has(text) && text !== asOnThePage && givesOrder(text))).toEqual([]);
  });

  it("tells a label from a sentence that gives an order", () => {
    expect(
      ["Wczytaj pliki DSJ2", "Usuń zaznaczone (2)", "Zaznacz: Ćwiczebna K90", "KLIKNIJ: PAUZA"].filter(givesOrder),
    ).toEqual([]);
    expect(
      [
        "Kliknij lewym przyciskiem.",
        "Pliki zostają: wybierz je ponownie.",
        "Usuń star|sze, że|by za|pi|sać nowe.",
      ].filter(givesOrder),
    ).toHaveLength(3);
    // A button named in quotes is the name of the button, not an order.
    expect(givesOrder("Gra nie jest jeszcze zapisana: najpierw „Spróbuj ponownie”.")).toBe(false);
    // Labels: an answer before the verb, a note in brackets, a name or a value after a colon.
    expect(
      [
        "Nie, wróć",
        "Tak, rozpocznij nowe",
        "Wyjdź do menu (zawody zostaną zapisane)",
        "Eksportuj do pliku DSJ2 (.rpl): Ćwiczebna K90",
        "przeciągnij: pochylenie",
      ].filter(givesOrder),
    ).toEqual([]);
    // A sentence without its full stop is still a sentence; every verb of the list counts.
    expect(
      [
        "Usuń starsze, żeby zapisać nowe",
        "Zapisz zmiany przed wyjściem.",
        "Wynik jest gotowy: obejrzyj go w menu",
      ].filter(givesOrder),
    ).toHaveLength(3);
    // The orders of the rooms: of a chat rule, of a wait and of an update.
    expect(
      [
        "Nie obrażaj i nie strasz.",
        "Załóż swój. Inni zobaczą go na tej liście.",
        "Najpierw zaktualizuj grę.",
        "Odczekaj chwilę.",
      ].filter(givesOrder),
    ).toHaveLength(4);
  });

  it("writes the pronoun of the player in small letters in sentences and no form in one gender", () => {
    // A field label stands alone and starts with a capital, as every label does.
    const label = ROOMS_TEXT.yourName;
    expect(texts.filter((text) => text !== label && /(?<!\p{L})Tw(?:ój|oj|oi)/u.test(text))).toEqual([]);
    expect(texts.filter((text) => GENDERED.test(asRead(text)) || GENDERED_FORM.test(asRead(text)))).toEqual([]);
    expect(
      ["Zapisałeś.", "Zapisałaś.", "Zrobiłbyś to?", "Zrobiłabyś to?"].filter((t) => GENDERED.test(t)),
    ).toHaveLength(4);
    expect(["Gotowi 2 z 3", "Jesteś pewna?", "Jestem gotów"].filter((t) => GENDERED_FORM.test(t))).toHaveLength(3);
    expect(["Plik jest gotowy.", "Gotowość 2 z 3"].filter((t) => GENDERED_FORM.test(t))).toEqual([]);
  });

  it("finds a text in every function of the module", () => {
    expect([...found.silent, ...roomFound.silent]).toEqual([]);
  });
});

/** A one-letter word followed by an ordinary space: Polish typesetting keeps such a word with the next one. */
const LONE_LETTER_AT_LINE_END = /(?:^|\s)[aiouwzAIOUWZ] /u;

/** A word of this many letters or more is long enough to leave a wide gap on a justified line when it moves down. */
const LONG_WORD_LETTERS = 10;

/** The words of a text, each with its places of division ("|") still in it. */
const markedWords = (text: string): string[] => text.match(/[\p{L}|]+/gu) ?? [];

/**
 * Every text that reaches a framed note (src/ui/typeset.ts), with sample values for those that take them: the note
 * under the button that quits the game, the notes of a new release and the notes of the replays screen.
 */
const FRAMED_TEXTS: readonly string[] = (() => {
  const o = UI_TEXT.offline;
  const r = UI_TEXT.replays;
  return [
    UI_TEXT.menu.quitRefused(false),
    UI_TEXT.menu.quitRefused(true),
    o.updateWaiting("1.2.3"),
    o.updateWaiting(null),
    o.updateFound("1.2.3"),
    o.updateFound(null),
    o.slowWay,
    o.updatedElsewhere,
    o.installing,
    o.installFailed,
    r.notReplay,
    r.damaged,
    r.badValues,
    r.noHill(7),
    r.needsGame,
    r.removed(3),
    r.keptFull,
    r.loadedFull,
    r.notReady,
    r.budgetFull,
    r.keptDone,
    r.cleanedAway,
    r.olderRemoved(2),
    UI_TEXT.fileNotRead,
    r.exported.shared,
    r.exported.downloaded,
    r.imported(2, 0),
    r.imported(2, 1),
    r.importUnreadable(1),
    r.importSkipped(1),
    r.importUnplaceable(1, [r.needsGame]),
    r.importUntrue(1),
    r.importCleanedAway(1),
    r.notReplayFile,
    r.notTrue,
    r.hillMissing,
    r.hillRetired,
    r.rplApproximate,
    r.rplCheckingMany(1, 2),
    r.rplExportedMany(2, "shared", { approximate: 1, unfit: 1, ownHills: 1 }),
    r.rplExportedMany(1, "downloaded", { approximate: 0, unfit: 0, ownHills: 0 }),
    r.rplNoneFit(1, 1),
    r.rplExported.shared,
    r.rplExported.downloaded,
    r.rplUnfit,
    r.rplUnfitMotion,
    r.rplUnfitDiffers,
  ];
})();

describe("texts of the framed notes", () => {
  it("keep a one-letter word on the line of the word after it", () => {
    expect(FRAMED_TEXTS.filter((t) => LONE_LETTER_AT_LINE_END.test(t))).toEqual([]);
  });

  it("mark where each long word may be divided", () => {
    const unmarked = FRAMED_TEXTS.flatMap(markedWords).filter((w) => !w.includes("|") && w.length >= LONG_WORD_LETTERS);
    expect([...new Set(unmarked)]).toEqual([]);
  });

  it("bind with the mark, not with a no-break space typed in", () => {
    expect(FRAMED_TEXTS.filter((t) => t.includes("\u00a0"))).toEqual([]);
  });
});

/** What is read only later: the body of a function, and the types, which are not read at all. */
const READ_LATER =
  /^(?:ArrowFunctionExpression|FunctionExpression|FunctionDeclaration|ImportDeclaration|TSType.*|TSInterfaceDeclaration)$/;
const TEXT_BINDINGS = new Set(["UI_TEXT", "ROOMS_TEXT"]);

/** The places a module reads the texts while it is imported, as offsets into its source. */
function readsAtImport(node: unknown): number[] {
  if (Array.isArray(node)) return node.flatMap(readsAtImport);
  if (typeof node !== "object" || node === null) return [];
  const type: unknown = Reflect.get(node, "type");
  if (typeof type === "string" && READ_LATER.test(type)) return [];
  if (type === "Identifier" && TEXT_BINDINGS.has(String(Reflect.get(node, "name")))) {
    return [Number(Reflect.get(node, "start"))];
  }
  return Object.values(node).flatMap(readsAtImport);
}

const textReadsAtImport = (file: string, source: string): number[] => readsAtImport(parseSync(file, source).program);

// The language is set when the game starts and changes while it runs: a text read once, at the top of a module,
// would be read before there is any, or stay in the language of then.
describe("texts read when a module is imported", () => {
  it("are told apart from texts read later", () => {
    const source = `import { ROOMS_TEXT, UI_TEXT } from "./ui-text";
      const a = UI_TEXT.menu;
      const b: typeof UI_TEXT.menu | null = null;
      const c = () => UI_TEXT.menu;
      function d() { return UI_TEXT.menu; }
      export const e = { title: UI_TEXT.back, get back() { return UI_TEXT.back; } };`;
    expect(textReadsAtImport("sample.ts", source)).toHaveLength(2);
  });

  const ENTRIES = new Set(["main.tsx", "start-reports.ts", join("server", "worker.ts")]);
  const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter(
    // The module of the texts declares them; nothing there reads one.
    (file) => /\.tsx?$/u.test(file) && !/\.test\.tsx?$/u.test(file) && file !== join("text", "ui-text.ts"),
  );

  it("are none in any source file", () => {
    expect(files).toContain(join("ui", "app.tsx"));
    expect(files.filter((file) => textReadsAtImport(file, readFileSync(join(SRC, file), "utf8")).length > 0)).toEqual(
      [],
    );
  });

  it("are none through a function called there: every module imports with no texts set", async () => {
    vi.resetModules();
    // The game's entry needs a page, and the server's the host's runtime. Imported by path, not by a glob, which
    // would count every file as used (knip).
    const modules = files.filter((file) => !file.includes("test-support") && !ENTRIES.has(file));
    expect(modules.length).toBeGreaterThan(100);
    await expect(Promise.all(modules.map((file) => import(/* @vite-ignore */ join(SRC, file))))).resolves.toBeDefined();
  });
});
