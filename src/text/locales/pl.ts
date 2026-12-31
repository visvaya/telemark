import type { CountryCode } from "../../render/flags";
import type { ControlScheme } from "../../render/jump-view-model";
import { pluralForm, pluralIn } from "../plural";

const plural = pluralIn("pl");

/**
 * Every text the player sees or hears, in Polish, grouped by where it appears. The catalog of every other
 * language has the same shape (../messages.ts). Texts with a value in them are functions; how the value itself
 * is written (decimal comma, digits) stays with the code that shows it. Texts shown in a frame carry the marks
 * of `typeset` (src/ui/typeset.ts): "|" where a word may be divided, "~" after a one-letter word;
 * ui-text.test.ts lists them.
 */
const COMPETITION_WORD = { one: "konkurs", few: "konkursy", many: "konkursów" } as const;
const competitions = (count: number): string => `${count} ${COMPETITION_WORD[pluralForm(count)]}`;
const WIN_WORD = { one: "zwycięstwo", few: "zwycięstwa", many: "zwycięstw" } as const;
/** Replays as the object of a verb: "usunąć 1 powtórkę, 2 powtórki, 5 powtórek". */
const REPLAY_WORD = { one: "powtórkę", few: "powtórki", many: "powtórek" } as const;
const REPLAY_NAME = { one: "powtórka", few: "powtórki", many: "powtórek" } as const;
const RECORD_WORD = { one: "rekordu", few: "rekordów", many: "rekordów" } as const;
const DAY_WORD = { one: "dzień", few: "dni", many: "dni", other: "dnia" } as const;
const MINUTE_WORD = { one: "minutę", few: "minuty", many: "minut", other: "minuty" } as const;
const dayCount = (count: number): string => `${count}\u00a0${plural(count, DAY_WORD)}`;
const minuteCount = (count: number): string => `${count}\u00a0${plural(count, MINUTE_WORD)}`;

/** What a telemark is, said first in the step of the telemark for every way of steering. */
const TELEMARK = "Telemark to lądowanie z jedną nogą wysuniętą przed drugą.";

/**
 * The steps of a jump with the mouse. `letters`: whether the single-letter keys (Z, X, R, P, S) act, and are named;
 * without them the menu is where a jump is watched and kept.
 */
const mouseSteps = (letters: boolean): readonly string[] => [
  `Gdy wiatr ci odpowiada, klikasz lewym przyciskiem myszy${letters ? " (albo naciskasz Z)" : ""} i skoczek rusza. Na start jest 16 sekund.`,
  `Tuż przed progiem naciskasz oba przyciski myszy naraz${letters ? " (albo Z i X)" : ""} i puszczasz je po wybiciu. Jeden przycisk wybija słabiej.`,
  "Mysz przesuwasz do siebie i od siebie, żeby pochylić skoczka; to samo robisz strzałkami w górę i w dół.",
  `${TELEMARK} Tuż nad ziemią naciskasz lewy albo prawy przycisk, najlepiej około 0,4 sekundy przed lądowaniem. Drugi przycisk naciśnięty zaraz po pierwszym daje wąski telemark; im dłuższa przerwa, tym szerszy.`,
  "Gdy naciśniesz oba przyciski naraz, skoczek ląduje na dwie nogi. Tak ląduje się pewniej przy bardzo długim skoku, ale noty za styl są niższe.",
  `Gdy pojawią się noty, klikasz lewym przyciskiem${letters ? " (albo naciskasz R)" : ""} i przechodzisz do następnego skoku. Gdy skoczek zatrzyma się na wybiegu, ${letters ? "klawisz P pokazuje powtórkę skoku, a S go zachowuje" : "skok obejrzysz i zachowasz w menu"}. W powtórce Spacja albo kliknięcie obrazu ją wstrzymuje i wznawia.`,
  "Esc otwiera menu z ustawieniami i tą instrukcją; gra wtedy stoi. Pełny ekran włączysz w menu albo klawiszem F11 w przeglądarce.",
];

/** What a screen reader hears during a jump. */
const announcement = {
  jumpStarted: "Skok rozpoczęty.",
  replayStarted: "Powtórka skoku. Kliknięcie albo dotknięcie obrazu: pauza, Esc: menu.",
  /** Once a replay is over: what a press of the picture does now, after the player's own jump or a file. */
  replayOver: {
    own: "Koniec powtórki. Kliknięcie albo dotknięcie obrazu: nowy skok.",
    original: "Koniec powtórki. Kliknięcie albo dotknięcie obrazu: menu.",
  },
  /** Said once the jumper stands still: from then on the jump can be watched again and kept. */
  replayReady: {
    mouse: "Skok obejrzysz klawiszem P i zachowasz klawiszem S.",
    touch: "Skok obejrzysz i zachowasz w menu.",
    tilt: "Skok obejrzysz i zachowasz w menu.",
  },
  nextJump: {
    mouse: "Lewy przycisk albo R: jeszcze raz.",
    /** With the letter shortcuts off. */
    mouseWithoutLetters: "Lewy przycisk: jeszcze raz.",
    touch: "Pole L: jeszcze raz.",
    tilt: "Dotknięcie ekranu: jeszcze raz.",
  },
  /** In a competition: what moves on to the next jumper once the jump is over. */
  contestNext: {
    mouse: "Lewy przycisk: dalej.",
    touch: "Pole L: dalej.",
    tilt: "Dotknięcie ekranu: dalej.",
  },
  /** Once a competition jump shown again, or a computer jumper's watched jump, is over. */
  contestOver: "Kliknięcie albo dotknięcie obrazu: dalej.",
  record: "Nowy rekord na tym urządzeniu.",
  disqualified: (reason: string) => `Dyskwalifikacja: ${reason}`,
  distance: (distance: string) => `${distance} metra`,
  landing: (distance: string) => `Lądowanie: ${distance}`,
  fall: (distance: string) => `Upadek: ${distance}`,
  notes: (notes: string) => `Noty: ${notes}.`,
  points: (points: string) => `Wynik: ${points} punktu.`,
} as const;

/** Drawn in the picture of the jump with the pixel font. */
const hud = {
  playerName: "GRACZ 1",
  newRecord: "NOWY REKORD NA TYM URZĄDZENIU!",
  /** Under the distances: the old record and its holder, as the original writes them. */
  recordOld: (distance: string, author?: string) =>
    author !== undefined && author !== "" ? `STARY: ${distance}\u00a0m, ${author}` : `STARY: ${distance}\u00a0m`,
  /** Under the distances: whether the record is stored on the device. */
  recordSave: {
    saving: "ZAPISUJĘ...",
    saved: "ZAPISANY",
    visit: "ZNIKNIE PO ZAMKNIĘCIU STRONY",
    failed: "Nie udało się go zapisać",
  },
  /** In a competition, on the gate: the points that would equal the leader, and the distance they take. */
  startIn: (seconds: number) => `Start: ${seconds} s`,
  neededToLead: (points: string, distance: string) => `DO PROWADZENIA: ${points} ｐｋｔ (= ${distance} ｍ)`,
  /** In a competition, after the jump: the total so far and the place after this jump. */
  contestFirst: (distance: string, points: string) => `1. skok ${distance}, ${points}`,
  contestSum: (points: string) => `Razem ${points} pkt`,
  contestPlace: (place: number, jumps: number) => `${place}. miejsce po ${jumps} ${jumps === 1 ? "skoku" : "skokach"}`,
  contestTotal: (points: string, place: number) => `${points} (${place})`,
  /** The bar's word for a disqualified jump: why, and what it counts. */
  disqualified: (reason: string) => `DYSKW. ${reason}`,
  /**
   * Units in small letters, signs of their own in the picture's font (full-width forms): the original's small
   * "m" after a distance, and in its style "km/h" and "pkt"; a thin space (U+2009) parts each from its number.
   */
  distance: (distance: string) => `${distance}\u2009ｍ`,
  speed: (speed: string) => `${speed}\u2009ｋｍ／ｈ`,
  /** Points after a jump, named so the number in the bar is not taken for another distance. */
  points: (points: string) => `${points}\u2009ｐｋｔ`,
  /** A replay, with its tempo (1, 1/2, 1/4); the second while it is paused. */
  replay: (speed: string) => `POWTÓRKA ${speed}`,
  replayPaused: (speed: string) => `POWTÓRKA ${speed}: PAUZA`,
  phase: {
    crash: "UPADEK",
    gate: "BELKA",
    inrun: "NAJAZD",
    takeoff: "WYBICIE",
    flight: "LOT",
    landing: "LĄDOWANIE",
    outrun: "WYBIEG",
  },
  prompts: {
    mouse: {
      replay: "KLIKNIJ: PAUZA   ESC: MENU",
      replayMenu: "KLIKNIJ: MENU",
      nextJump: "KLIKNIJ: JESZCZE RAZ   ESC: MENU",
      onward: "KLIKNIJ: DALEJ   ESC: MENU",
      start: "LEWY PRZYCISK: START",
      takeoff: "OBA PRZYCISKI NA PROGU",
      lean: "MYSZ: POCHYLENIE",
      telemark: "PRZYCISK TUŻ NAD ZIEMIĄ: TELEMARK",
      width: "SZYBKO DRUGI PRZYCISK: WĄSKI TELEMARK",
      twoFeet: "OBA NARAZ: NA DWIE NOGI",
    },
    touch: {
      replay: "DOTKNIJ OBRAZU: PAUZA",
      replayMenu: "DOTKNIJ OBRAZU: MENU",
      nextJump: "L: JESZCZE RAZ",
      onward: "L: DALEJ",
      start: "Możesz startować",
      takeoff: "L+P NA PROGU: WYBICIE",
      lean: "PRZECIĄGAJ W POLU L: POCHYLENIE",
      telemark: "P TUŻ NAD ZIEMIĄ: TELEMARK",
      width: "SZYBKO ZNOWU P: WĄSKI TELEMARK",
      twoFeet: "L+P: NA DWIE NOGI",
    },
    /** Where these differ from the tilted phone's. */
    screen: {
      lean: "PRZESUWAJ KCIUK: POCHYLENIE",
      telemark: "DRUGI KCIUK NAD ZIEMIĄ: TELEMARK",
      width: "SZYBKO ZNOWU: WĄSKI TELEMARK",
    },
    tilt: {
      replay: "DOTKNIJ OBRAZU: PAUZA",
      replayMenu: "DOTKNIJ OBRAZU: MENU",
      nextJump: "DOTKNIJ EKRANU: JESZCZE RAZ",
      onward: "DOTKNIJ EKRANU: DALEJ",
      start: "Możesz startować",
      takeoff: "DWA KCIUKI NA PROGU: WYBICIE",
      lean: "PRZECHYLAJ TELEFON: POCHYLENIE",
      telemark: "KCIUK TUŻ NAD ZIEMIĄ: TELEMARK",
      width: "SZYBKO DRUGI: WĄSKI TELEMARK",
      twoFeet: "DWA KCIUKI NARAZ: NA DWIE NOGI",
    },
  },
} as const;

export const messages = {
  appName: "Telemark",
  version: (version: string) => `wersja ${version}`,
  back: "Wstecz",

  screenBar: {
    hillOfDay: "Skocznia dnia",
    record: "Rekord",
    jumper: "Skoczek",
    save: "Zapis",
    onThisDevice: "Na tym urządzeniu",
    notStored: "Nic się nie zapisuje",
    used: "Zajęte",
    usedOf: (used: string, budget: string) => `${used} z ${budget}`,
    newHill: "Nowa skocznia",
    atTime: (time: string) => `o\u00a0${time}`,
    next: "Następny",
    winner: "Wygrywa",
    version: "Wersja",
    event: (n: number, of: number) => `${n} z ${of}`,
    starts: (name: string) => `zaczyna ${name}`,
    nextEvent: (hill: string, n: number, of: number) => `${hill}, ${n} z ${of}`,
    state: "Stan",
    offline: "bez internetu",
    replays: "Powtórek",
  },
  /** A file the player chose, which the browser could not read (moved, deleted, no permission, not on the device). */
  fileNotRead: "Nie udało się odczytać wybranego pliku. Można go wybrać jeszcze raz.",
  /** Under a name field, once it left out what was typed. */
  nameLettersMissing: "Gra nie ma takich liter ani znaków: możesz pisać łacińskimi literami.",
  /** A hill as the jump view and the page title name it. */
  hillLabel: (name: string, kPointM: number) => `${name} K${kPointM}`,
  /** A hill of the original whose name is not known. */
  fallbackHill: (number: number) => `Skocznia ${number}`,
  /** Hills 33 to 37 of the original, named after Polish towns. */
  townHills: ["Zakopane 1", "Zakopane 2", "Karpacz", "Wisła", "Szczyrk"],
  /** The names of the game's own hills, by their ids. */
  ownHills: {
    "own-3": "Ćwiczebna",
    "own-14": "Zajęcza",
    "own-15": "Polana",
    "own-16": "Wrzosowa",
    "own-17": "Mroźna",
    "own-18": "Słoneczna",
    "own-19": "Wieczorna",
    "own-20": "Lodowa",
    "own-21": "Halna",
    "own-22": "Sokola",
    "own-23": "Orla",
    "own-24": "Jodłowa",
    "own-25": "Grań",
    "own-26": "Turnia",
    "own-27": "Kozica",
    "own-28": "Przełęcz",
    "own-29": "Smrekowa",
    "own-30": "Szczyt",
    "own-31": "Lawina",
    "own-32": "Wichura",
    "own-33": "Lodowiec",
    "own-34": "Grzmot",
    "own-35": "Olbrzym",
  },

  /** How a number and a date are written. */
  format: { decimalSeparator: ",", dateLocale: "pl-PL" },
  /** What joins the parts of a line or a spoken message put together from several texts. */
  punctuation: { list: ", ", notes: "; ", sentenceEnd: ".", sentenceGap: " ", parts: " · " },
  /** The words in the names of downloaded files; ASCII, as the names must be. */
  fileNames: { replay: "powtorka", replays: "powtorki", contest: "zawody" },
  /** What index.html shows before the game starts, held here word for word as the page has it. */
  page: {
    /** Followed by the link `reload` and a full stop. */
    loading: "Telemark: wczytywanie gry. Jeśli ten napis nie znika,",
    reload: "wczytaj stronę ponownie",
    oldBrowser:
      "Ta przeglądarka jest za stara dla gry Telemark. Gra działa w Chrome i Edge od wersji 109, w Firefoksie od wersji 113 i w Safari od wersji 16.4: zaktualizuj przeglądarkę albo otwórz grę w innej.",
    noScript: "Telemark potrzebuje JavaScriptu, a w tej przeglądarce jest wyłączony.",
  },

  pageTitle: {
    hills: "Wybór skoczni",
    outfit: "Strój",
    howTo: "Jak skakać",
    install: "Gra jako aplikacja",
    about: "O grze",
    settings: "Ustawienia",
    replays: "Powtórki",
    more: "Więcej",
    privacy: "Prywatność",
    competitionSetup: "Zawody",
    competition: (hillLabel: string) => `Zawody: ${hillLabel}`,
    cupStandings: "Puchar Świata: klasyfikacja",
    cupEnd: "Puchar Świata: wyniki końcowe",
    teamCupStandings: "Puchar Drużynowy: klasyfikacja",
    teamCupEnd: "Puchar Drużynowy: wyniki końcowe",
    jump: (hillLabel: string) => `Skok: ${hillLabel}`,
    /** The screen first, the name of the game after it. */
    withApp: (screen: string, app: string) => `${screen} · ${app}`,
  },

  /** Why a jump with no distance was disqualified, as the picture and the screen reader say it. */
  disqualificationReasons: {
    timeout: "minął czas na start",
    earlyTakeoff: "za wczesne wybicie",
  },

  menu: {
    /** Under the title: the game this one follows and its author; its name links to its page. */
    homage: { before: "Nawiązuje do ", original: "Deluxe Ski Jump 2", after: " (Mediamond, Jussi Koskela)" },
    navigation: "Główne menu",
    training: "Trening",
    challenge: "Wyzwanie dnia",
    multiplayer: "Wielu graczy",
    replays: "Powtórki",
    outfit: "Strój",
    settings: "Ustawienia",
    howTo: "Jak skakać",
    install: "Gra jako aplikacja",
    about: "O grze",
    more: "Więcej",
    loadFiles: "Wczytaj pliki DSJ2",
    quit: "Wyłącz grę",
    /** A framed note: "|" and "~" are the marks of `typeset` (src/ui/typeset.ts). */
    quitRefused: (mac: boolean) =>
      `Gra nie może sama za|mknąć tej kar|ty. Za|mkniesz ją krzy|ży|kiem albo kla|wi|sza|mi ${mac ? "Cmd+W" : "Ctrl+W"}, a~z~try|bu peł|no|ekra|no|we|go wyj|dziesz ${mac ? "kla|wi|sza|mi Ctrl+Cmd+F" : "kla|wi|szem F11"}.`,
    originalCount: (count: number) => `Skocznie z DSJ2: ${count}. `,
    filesRemembered: (withExe: boolean, withDat: boolean) =>
      `Pliki (${[withExe && "Dsj.exe", withDat && "Dsj.dat"].filter(Boolean).join(", ")}) zapamiętane w tej przeglądarce.`,
    filesNotRemembered:
      "Ta przeglądarka nie pozwala ich zapamiętać: po zamknięciu strony trzeba będzie wybrać je ponownie.",
    filesForgotten: "Usunięto z gry zapamiętane pliki DSJ2.",
    filesNotForgotten:
      "Przeglądarka nie usunęła zapamiętanych plików DSJ2. Po ponownym wczytaniu gry można spróbować jeszcze raz.",
    forgetFiles: "Usuń z gry zapamiętane pliki DSJ2",
    notPersistent: "Przeglądarka nie pozwala zapisywać danych: rekordy znikną po zamknięciu strony.",
    replaysNotStored: "Nie udało się zapisać powtórek: nowe mogą zniknąć po zamknięciu strony.",
  },

  /** The screens of multiplayer rooms: choosing one, the list, making and joining, the room and its chat. */
  rooms: {
    loader: {
      waiting: "Wczytuję pokoje…",
      failed: "Nie udało się wczytać pokoi. Przy połączeniu z internetem możesz spróbować jeszcze raz.",
    },
  },

  /** The screen "More": its links, the files of DSJ2 and the notes under them. */
  more: {
    filesHelp:
      "Skocznie z DSJ2 są w pliku Dsj.exe z twojej kopii gry. Pliki zostają w przeglądarce, nic nie jest wysyłane.",
    homage:
      "Telemark nawiązuje do Deluxe Ski Jump 2. Jussi Koskela stworzył grę, w której kilka ruchów myszą wystarcza, żeby poczuć lot.",
    dsj2: "DSJ2",
    dsj2Site: "mediamond.fi",
    dsj2Label: "Deluxe Ski Jump 2, strona Mediamond, otwiera się w przeglądarce",
    sourceCode: "Kod źródłowy",
    sourceCodeHost: "GitHub",
    sourceCodeLabel: "Kod źródłowy na GitHubie, otwiera się w przeglądarce",
  },

  turns: {
    subtitle: "Kto skacze?",
    note: "Na zmianę, na jednym urządzeniu",
    pickNote: "Zaznaczenie wybiera, kto skacze. Wybór nazwy otwiera strój gracza.",
    rounds: "Serie",
    noRivals: "bez",
    start: "Zacznij",
    playerCount: (count: number) =>
      `${count} ${plural(count, { one: "gracz", few: "graczy", many: "graczy", other: "gracza" })}`,
    needTwo: "Do gry potrzeba co najmniej dwóch graczy.",
    jumpOf: (n: number, of: number) => `skok ${n} z ${of}`,
    nowJumps: "Teraz skacze",
    leads: "Prowadzi",
    leaderScore: "Wynik lidera",
    toLead: "Do prowadzenia",
    handOverPhone: "Telefon przejmuje",
    handOverSeat: "Miejsce przejmuje",
    jump: "Skacz",
    table: "Tabela",
    finalNote: "Wynik końcowy po 2 seriach",
    rematch: "Rewanż",
    changePlayers: "Zmień skład",
    longest: "Najdłuższy",
    noJumps: "Brak skoków",
    loading: "Wczytuję…",
    loadError: "Nie udało się wczytać gry. Przy połączeniu z internetem możesz spróbować jeszcze raz.",
  },
  competition: {
    /** The kinds of competition. */
    kinds: { individual: "Indywi\u00addualne", team: "Drużynowe" },
    /** The teams of a team competition, as they are set. */
    teams: "Drużyny",
    teamName: (number: number) => `Drużyna ${number}`,
    lastTeam: "W zawodach musi startować co najmniej jedna drużyna.",
    /** Who controls all four jumpers of a team; "mieszane" shows when they differ and cannot be chosen. */
    teamControl: "Cała drużyna",
    teamControls: { player: "gracze", cpu: "komputer", mixed: "mieszane" },
    /** Who controls one jumper of a team. */
    memberControls: { player: "gracz", cpu: "komputer" },
    /** The country of a team or a jumper, and the choice of none. */
    country: "Kraj",
    noCountry: "brak",
    controlLabel: (who: string) => `Sterowanie: ${who}`,
    /** Editing the names of a team and its jumpers. */
    memberNameLabel: (who: string) => `Imię zawodnika: ${who}`,
    /** The button that opens the editor of a jumper, and the name of the editor. */
    defaultColours: "Barwy domyślne",
    defaultColoursOf: (team: string) => `Barwy domyślne: ${team}`,
    swatchOf: (who: string, part: string, colour: string) => `${who}, ${part}: ${colour}`,
    previewOf: (who: string) => `Podgląd skoczka w wybranym stroju: ${who}`,
    teamWatchCpu: "Oglądaj skoki komputera",
    /** What the start button starts in a team competition: one competition, or a team cup of several. */
    teamSummary: (count: number) => competitions(count),
    /** The order the teams jump in during the second round: the one of real competitions first, as the default. */
    secondRound: "Druga seria",
    secondRounds: {
      fis: "od ostatniej drużyny do pierwszej (FIS)",
      original: "jak w pierwszej serii (DSJ2)",
    },
    hills: "Skocznie",
    ownHills: "Własne",
    originalHills: "Z DSJ2",
    selectAllHills: "Zaznacz wszystkie",
    clearHills: "Wyczyść",
    noHill: "Do zawodów potrzebna jest co najmniej jedna skocznia.",
    doubleCup: "Podwójny Puchar",
    /** What the switch of the double cup does, for the state it is in. */
    doubleCupNote: (on: boolean) =>
      on
        ? "Na każdej zaznaczonej skoczni odbędą się dwa konkursy: najpierw na wszystkich po kolei, potem jeszcze raz w tej samej kolejności."
        : "Na każdej zaznaczonej skoczni odbędzie się jeden konkurs. Po włączeniu Podwójnego Pucharu będą dwa, w tej samej kolejności skoczni.",
    /** What the start button starts: one competition, or a world cup of several. */
    summary: (count: number) => competitions(count),
    classification: "Klasyfikacja",
    toCupEnd: "Wyniki końcowe",
    cupTitle: "Puchar Świata",
    teamCupTitle: "Puchar Drużynowy",
    cupAfter: (n: number, of: number) => `Po ${n} z ${of} konkursów`,
    eventCount: (count: number) => competitions(count),
    cupNext: "Następny konkurs",
    cupPoints: "Punkty",
    cupLastPoints: "Ostatni",
    cupGained: (points: number) => (points === 0 ? "0" : `+${points}`),
    leader: "lider",
    /** The same competitions again, with the same settings and a new draw. */
    repeat: "Powtórz zawody",
    cupTableName: "Klasyfikacja Pucharu",
    teamCupTableName: "Klasyfikacja drużyn",
    skippedPlaces: "pominięte miejsca",
    yourRow: "twój wiersz",
    wholeTable: "Cała tabela",
    less: "Mniej",
    wholeStandings: "Cała klasyfikacja",
    placeNamed: (place: number) => `Miejsce ${place}.`,
    teamJumps: "Skoki drużyny",
    podium: "Podium",
    /** The podium read out: a place and the competitor on it. */
    podiumEntry: (place: number, name: string, points: number, wins: number) =>
      `${place}. miejsce: ${name}, ${points} pkt, ${wins} ${WIN_WORD[pluralForm(wins)]}`,
    /** A podium entrant's wins, short under the points; read out in full with the entry. */
    podiumWins: (wins: number) => `${wins} zw.`,
    cupPointsText: (points: number) => `${points} pkt`,
    players: "Gracze",
    playerName: (number: number) => `Gracz ${number}`,
    cpus: "Rywale",
    /** The levels of the computer jumpers, as the original names them, and its random one last. */
    levels: ["najsłabszy", "słaby", "średni", "dobry", "super", "losowo"],
    levelLabel: (name: string) => `Poziom: ${name}`,
    takesPart: (name: string) => `${name} startuje`,
    watchCpu: "Oglądaj skoki rywali",
    /** The rule for a disqualified jump, chosen in the setup; the original's first, as the default. */
    disqualificationRule: "Dyskwa\u00adlifi\u00adkacja",
    disqualificationRules: {
      original: "punkty karne (DSJ2)",
      fis: "0 punktów za serię (FIS)",
    },
    /** How the computer jumpers land, chosen in the setup; the original's pilot first, as the default. */
    rivalLanding: "Lądowanie rywali",
    rivalLandings: {
      original: "jak w DSJ2",
      improved: "ulepszone",
    },
    start: "Rozpocznij",
    nobody: "W zawodach musi startować co najmniej jeden zawodnik.",
    boardTitle: "Konkurs",
    round: (round: number) => `${round}. seria`,
    teamRound: (round: number) => `seria ${round}`,
    afterRoundShort: (round: number) => `Po ${round}. serii`,
    afterRound: (round: number) => `Wyniki po ${round}. serii`,
    finalTitle: "Klasyfikacja końcowa",
    next: (name: string) => `Dalej: skacze ${name}`,
    nextRound: "Następna seria",
    menu: "Menu",
    leaveJump: "Wyjdź z zawodów",

    abandonQuestion: "Wyjść z zawodów?",
    abandonLeave: "Wyjdź",
    abandonEnd: "Zakończ zawody",
    abandonBack: "Wróć do zawodów",
    /** A kept competition, told in one line: its parts joined. */
    keptLine: (parts: readonly string[]) => parts.join(" · "),
    keptCompetition: (n: number, of: number) => `konkurs ${n} z ${of}`,
    keptStandings: (n: number, of: number) => `klasyfikacja po ${n} z ${of}`,
    keptOver: "wyniki końcowe",
    keptFinal: "klasyfikacja końcowa",
    keptTeams: "drużynowe",
    /** Told in the question before a new competition replaces one this game cannot read. */
    keptUnreadable: "nie da się ich odczytać w tej wersji gry",
    /** A hill of the original by its number, when its name is not known on this device. */
    originalHillsByNumber: (numbers: readonly number[]) =>
      numbers.length === 1 ? `skocznia z DSJ2 nr ${numbers.join("")}` : `skocznie z DSJ2 nr ${numbers.join(", ")}`,
    /**
     * The hills a kept competition lacks. `originalOnly`: all of them are hills of the original, which the game files
     * bring; an own hill this version does not have never comes back.
     */
    missingHills: (hills: string, originalOnly: boolean) =>
      `Brakuje skoczni tych zawodów: ${hills}. ${
        originalOnly
          ? "Skocznie z DSJ2 pojawią się po wczytaniu plików DSJ2 na ekranie „Więcej”; zapisane zawody poczekają."
          : "Skoczni własnych z tej listy nie ma w tej wersji gry, więc tych zawodów nie da się tu dokończyć."
      }`,
    replaceQuestion: (kept: string) => `Zapisane zawody: ${kept}. Nowe je zastąpią.`,
    replaceYes: "Rozpocznij nowe",
    replaceNo: "Wróć do zapisanych",
    saveToFile: "Zapisz do pliku",
    fileTitle: "Zawody z gry Telemark",
    fileSaved: {
      shared: "Udostępniono plik zawodów.",
      downloaded: "Plik zawodów jest gotowy: przeglądarka go zapisze albo zapyta, gdzie go zapisać.",
      cancelled: "",
    },
    loadFromFile: "Wczytaj z\u00a0pliku",
    fileRefused: {
      notContest: "To nie jest plik zawodów Telemarku.",
      newer: "Ten plik zapisała nowsza wersja gry.",
      damaged: "Plik zawodów jest uszkodzony albo niepełny.",
    },
    /** The captions of the board's table: before the first jump, during a round, after it, at the end. */
    startList: "Lista startowa",
    duringRound: (round: number) => `Wyniki w trakcie ${round}. serii`,
    columns: {
      place: "Miejsce",
      placeShort: "M.",
      /** The start number, as FIS lists name it: shown short, read out in full. */
      startNumber: "Numer startowy",
      startNumberShort: "Nr",
      name: "Zawodnik",
      /** The name column of the team cup's tables. */
      team: "Drużyna",
      jump: (round: number) => `${round}. skok`,
      /** The cup tables' competitions won. */
      jumper: "Skoczek",
      loss: "Strata",
      distance: "Odległość",
      jumps: "Skoki (m)",
      series: (round: number) => `${round}. seria`,
      rounds: "Serie 1 i 2",
      wins: "Zwycięstwa",
    },
    /** Under cup standings in which entrants are on the same points: how they were ordered (FIS rules). */
    cupTieRule:
      "Przy równych punktach wyżej jest zawodnik z większą liczbą zwycięstw, potem drugich miejsc i kolejnych; przy pełnej równości decyduje losowanie.",
    teamCupTieRule:
      "Przy równych punktach wyżej jest drużyna z większą liczbą zwycięstw, potem drugich miejsc i kolejnych; przy pełnej równości decyduje losowanie.",
    /** A plain space: a reader's wider text spacing may break the unit to a line of its own in the board's column. */
    distance: (distance: string) => `${distance}\u00a0m`,
    /** The unit of points in the table: in full, and the letter it shrinks to where the table is narrow. */
    pointsUnit: "pkt",
    /** Read out for a fall: the table shows a fall by its slanted letters. */
    fell: "upadek",
    /** A disqualified jump in the table, short, and as it is read out. */
    disqualifiedShort: "dyskw.",
    disqualified: "dyskwalifikacja",
    place: (place: number) => `${place}.`,
    /** A start number where the place stands before the first jump, on a narrow table, as it is read out. */
    startNumberSpoken: (n: number) => `numer startowy ${n}`,
    noJump: "-",
    /** The mark of the competitor who jumps next, and its shorter word where the table has least room (below 350 px). */
    nextJumper: "skacze teraz",
    nextJumperShort: "skacze",
    /** The record the game keeps for the hill on this device, under the table, with its holder when kept. */
    hillRecord: (distance: string, holder: string | undefined) =>
      `rekord ${distance}\u00a0m${holder === undefined ? "" : `, ${holder}`}`,
    noHillRecord: "rekord -",
    /** The next jumper in the second round, with the place after the first. */
    nextWithPlace: (name: string, place: number) => `Dalej: skacze ${name} (${place}.)`,
    /** The bar of the jump view: the jumper and the round, in the picture's capitals. */
    hudName: (name: string, round: number) => `${name.toUpperCase()} · ${round}. SERIA`,
    skip: "Pomiń",
    skipKey: " (Enter)",
    soloSubtitle: "Nowy Puchar Świata",
    teamSubtitle: "Nowy Puchar Drużynowy",
    soloNote: "Konkurs na każdej zaznaczonej skoczni. Rywalami steruje komputer.",
    teamNote: "Konkurs na każdej zaznaczonej skoczni.",
    rules: "Zasady",
    remainingHills: "Pozostałe skocznie",
    remainingRivals: "Pozostali rywale",
    rivalTitle: "Rywal",
    teamTitle: "Drużyna",
    personName: "Nazwisko",
    teamNameField: "Nazwa drużyny",
    done: "Gotowe",
    changeOutfit: "Zmień strój",
    resume: "Wznów",
    newCompetition: "Nowe zawody",
    newCompetitionNote: "zapis zniknie dopiero po starcie",
    replaceTitle: "Rozpocząć nowe zawody?",
    replaceDelete: (saved: string) => `zapisane zawody (${saved}) zostaną usunięte`,
    levelTitle: "Poziom",
    members: "Zawodnicy",
    colours: "Barwy",
    teamOpenNote: "Wybór drużyny otwiera jej nazwę, zawodników i barwy.",
    abandonLeaveNote: "zawody zostaną zapisane",
    abandonEndNote: "zapis zostanie usunięty",
  },

  /** What the phone shows of the game's sound outside the page (lock screen, control centre). */
  /** A size, kept on one line with its unit. */
  size: {
    kb: (amount: string) => `${amount}\u00a0KB`,
    mb: (amount: string) => `${amount}\u00a0MB`,
  },

  nowPlaying: {
    training: (hillLabel: string) => `Trening: ${hillLabel}`,
    challenge: (hillLabel: string) => `Wyzwanie dnia: ${hillLabel}`,
  },

  /** The daily challenge: one hill and one wind for everyone, and a table of the best jumps. */
  challenge: {
    title: "Wyzwanie dnia",
    intro:
      "Jedna skocznia i ten sam wiatr dla wszystkich. Do tabeli liczy się najlepsza próba, a próba liczy się dopiero po wybiciu.",
    today: "Dziś",
    dayHeading: (day: string, hillLabel: string) => `${day}: ${hillLabel}`,
    calendar: "Kalendarz",
    firstDay: "Pierwszy",
    previousDay: "Poprzedni",
    nextDay: "Następny",
    dayPast: "Ten dzień już się skończył. Możesz obejrzeć tabelę i\u00a0skoki.",
    noAttempts: "Dzisiejsze próby są już wykorzystane.",
    name: "Imię w tabeli",
    nameMissing: "Do skoku potrzebne jest imię do tabeli.",
    badName: "To imię nie może trafić do tabeli: potrzebne jest inne.",
    changeName: "Zmień imię",
    nameChanged: "Imię w tabeli jest zmienione.",
    jump: "Skacz",
    asking: "Pytam serwer…",
    loading: "Wczytuję tabelę…",
    retry: "Spróbuj ponownie",
    errors: {
      offline: "Brak połączenia z serwerem. Reszta gry działa bez sieci.",
      tooMany: "Za dużo zapytań w krótkim czasie: za chwilę możesz spróbować ponownie.",
      failed: "Serwer nie odpowiedział poprawnie. Możesz spróbować za chwilę.",
      otherRevision: "Ta wersja gry jest starsza niż wyzwanie. Wyzwanie ruszy po aktualizacji gry.",
      dayFull: "Na dziś serwer nie przyjmuje już nowych prób.",
      dayOver: "Tamten dzień się skończył: poniżej jest nowa skocznia.",
    },
    tableName: "Tabela",
    placeName: (place: number, name: string) => `${place}. ${name}`,
    points: (points: string) => `${points}\u00a0pkt`,
    empty: "Tabela jest jeszcze pusta.",
    watch: "Obejrzyj",
    watchJump: (name: string) => `Obejrzyj skok: ${name}`,
    keeps: (days: number) =>
      `Serwer przechowuje jeszcze ${dayCount(days)} po dniu skoku imię, skok z~jego wynikiem, godziny jego rozpoczęcia i~wysłania oraz kod utworzony na tym urządzeniu. Imię i~wynik widzą w~tabeli wszyscy, przy powtórzonym imieniu także trzy znaki utworzone z~kodu, a~po skończonym dniu każdy może obejrzeć skok. Do końca dnia serwer pamięta też, ile prób masz za sobą. Nie pyta o~e-mail ani hasło.`,
    forget: "Usuń moje wyniki",
    confirmForget: "Na pewno usunąć twoje wyniki?",
    confirmForgetNote: "Usuniesz, gdy jeszcze raz wybierzesz „Na pewno usunąć twoje wyniki?”.",
    forgetting: "Usuwam…",
    forgotten: "Wyniki są usunięte. Wykorzystane dziś próby zostają wykorzystane.",
    forgetFailed: "Nie udało się usunąć wszystkich wyników: możesz spróbować ponownie.",
    yourJump: (result: string) => `Wynik skoku: ${result}`,
    place: (place: number) => `Miejsce w tabeli: ${place}.`,
    sending: "Wysyłam skok…",
    waiting: {
      kept: (minutes: number) =>
        `Skok czeka na wysłanie. Serwer przyjmie go przez ${minuteCount(minutes)} od startu próby.`,
    },
    resend: "Wyślij ponownie",
    pendingFirst: "Najpierw musi dotrzeć poprzedni skok.",
    lapsed:
      "Skok się nie rozpoczął, bo czekanie na belce trwało za długo i serwer już by go nie przyjął. Próba nie została zużyta.",
    dropped: {
      expired: (minutes: number) => `Skoku nie dało się zapisać: od startu próby minęło ponad ${minuteCount(minutes)}.`,
      alreadySent: "Ta próba ma już zapisany skok.",
      otherRevision: "Skoku nie dało się zapisać: pochodzi z innej wersji gry niż obecne wyzwanie.",
      badName: "Skoku nie dało się zapisać: to imię nie może trafić do tabeli.",
      other: "Serwer nie przyjął skoku.",
    },
    backToChallenge: "Wróć do wyzwania dnia",
    leave: {
      free: "Wyjście przed progiem nie zużywa próby.",
      used: "Próba jest już zużyta: po wyjściu ten skok przepadnie.",
      scored: "Wynik skoku się liczy.",
    },
    todayButton: "Dzisiaj",
    attemptOf: (number: number, all: number) => `próba ${number} z ${all}`,
    bestJump: "Najlepszy skok",
    attemptsTitle: "Próby",
    attemptColumn: "Próba",
    attemptBest: (number: number) => `${number} naj\u00adlepsza`,
    resultNote: (day: string, left: number) =>
      left === 0 ? `${day}, dzisiejsze próby są już wykorzystane` : `${day}, pozostało prób: ${left}`,
    resultPlace: (place: number) => `${place}. miejsce`,
    copyResult: "Kopiuj wynik",
    resultCopied: "Wynik jest skopiowany.",
    copyFailed: "Nie udało się skopiować wyniku: możesz spróbować ponownie.",
    offlineTitle: "Brak połączenia",
    offlineNote: "Reszta gry działa bez sieci.",
    watchAfter: (minutes: number) => `Skoki z tego dnia można obejrzeć ${minuteCount(minutes)} po jego zakończeniu.`,
    tableOfDay: "Tabela dnia",
    jumperColumn: "Skoczek",
    distanceColumn: "Odległość",
    replay: "Powtórka",
    keptData: "twoje dane",
    beganOn: (day: string) => `Wyzwanie ruszyło ${day}: wcześniejszych dni nie ma.`,
    tableCount: (count: number) =>
      `Tabela, ${count} ${plural(count, { one: "gracz", few: "graczy", many: "graczy", other: "gracza" })}`,
    myPlace: "Moje miejsce",
    fromTop: "Od początku",
  },

  /** The screen for replays of the original game. */
  replays: {
    title: "Powtórki",
    load: "Wczytaj powtórki",
    needsGame:
      "Po|wtór|ki z~DSJ2 po|trze|bu|ją skocz|ni z~DSJ2, a~te po|ja|wią się po wczy|ta|niu pli|ków DSJ2 na ekra|nie „Więcej”.",
    notReplay: "To nie jest plik po|wtór|ki DSJ2 (.rpl).",
    damaged: "Plik po|wtór|ki jest uszko|dzo|ny: suma kon|trol|na się nie zga|dza.",
    badValues: "Po|wtór|ka ma nie|po|praw|ne dane i~nie da się jej od|two|rzyć.",
    noHill: (hillNumber: number) =>
      `Wczy|ta|ny Dsj.exe nie ma skocz|ni nr ${hillNumber}, z~któ|rej jest ta po|wtór|ka.`,
    groups: { record: "Rekordy skoczni", kept: "Zachowane", recent: "Ostatnie skoki", loaded: "Wczytane" },
    /** The heading of a group that folds: its name and how many replays it holds. */
    empty: "Jeszcze nic tu nie ma",
    /** One replay of the list: its result, its date and what it weighs. */
    row: (distance: string, points: string, date: string, size: string) =>
      `${distance} · ${points}\u00a0pkt · ${date} · ${size}`,
    /** The day and the time of a replay, kept together on one line. */
    when: (day: string, time: string) => `${day}\u00a0${time}`,
    distance: (metres: string, fell: boolean) => (fell ? `${metres}\u00a0m (upadek)` : `${metres}\u00a0m`),
    watch: "Obejrzyj",
    keep: "Zachowaj",
    remove: "Usuń",
    removeOldest: "Usuń najstarsze",
    removeOldestCount: "Ile najstarszych usunąć (rekordy zostają)",
    removed: (count: number) => `Usu|nię|to po|wtó|rek: ${count}.`,
    keptFull:
      "Miej|sce na za|cho|wa|ne po|wtór|ki (100) się skoń|czy|ło. Że|by za|cho|wać nowe, wy|star|czy usu|nąć star|sze.",
    loadedFull:
      "Miej|sce na wczy|ta|ne po|wtór|ki (100) się skoń|czy|ło. Że|by wczy|tać nowe, wy|star|czy usu|nąć star|sze.",
    alreadyKept: "Ten skok jest już zachowany.",
    keptDone: "Za|cho|wa|no.",
    cleanedAway: "Nie za|cho|wa|no. Za|sa|da usu|wa|nia po|wtó|rek z~usta|wień usu|nę|ła|by ją od ra|zu.",
    /** Added when the clean-up of the settings removed other replays after one was kept or read. */
    olderRemoved: (count: number) =>
      `Za|sa|da usu|wa|nia po|wtó|rek z~usta|wień usu|nę|ła star|sze po|wtór|ki: ${count}.`,
    notReady: "Powtórki jeszcze się wczytują; za chwilę możesz spróbować ponownie.",
    select: (replay: string) => `Zaznacz: ${replay}`,
    /** The name of a button of a replay's row: what it does, and to which replay. */
    rowAction: (action: string, replay: string) => `${action}: ${replay}`,
    /** Under the heading of a folded group, whose ticked replays are out of sight. */
    foldedSelected: (count: number) => `Zaznaczone: ${count}`,
    selectAll: "Zaznacz wszystkie",
    selectNone: "Odznacz wszystkie",
    exportSelected: "Eksportuj",
    exportTitle: "Powtórki z gry Telemark",
    exported: {
      shared: "Udo|stęp|nio|no plik z~po|wtór|ka|mi.",
      downloaded: "Plik z~po|wtór|ka|mi jest go|to|wy: prze|glą|dar|ka go za|pi|sze albo za|py|ta, gdzie go za|pi|sać.",
      cancelled: "",
    },
    imported: (added: number, already: number) =>
      already === 0
        ? `Wczy|ta|no po|wtó|rek: ${added}.`
        : `Wczy|ta|no po|wtó|rek: ${added}; już za|cho|wa|nych: ${already}.`,
    importUnreadable: (count: number) => `Nie dało się od|czy|tać po|wtó|rek: ${count}.`,
    importSkipped: (count: number) => `Po|mi|nię|te pli|ki, któ|re nie są po|wtór|ka|mi: ${count}.`,
    importUnplaceable: (count: number, reasons: readonly string[]) =>
      `Nie do|da|no po|wtó|rek z~DSJ2: ${count}. ${reasons.join(" ")}`,
    importCleanedAway: (count: number) =>
      `Po|mi|nię|te, bo za|sa|da usu|wa|nia po|wtó|rek z~usta|wień usu|nę|ła|by je od ra|zu: ${count}.`,
    importUntrue: (count: number) =>
      `Po|mi|nię|te, bo nie zga|dza|ją się z~wy|ni|kiem za|pi|sa|nym w~pli|ku: ${count}.`,
    notReplayFile: "To nie jest plik po|wtór|ki DSJ2 (.rpl) ani plik po|wtó|rek tej gry.",
    onlyForVisit: "Ta przeglądarka nie pozwala zapisać powtórek na stałe: znikną po zamknięciu strony.",
    budgetFull:
      "Po|wtór|ki zaj|mu|ją już całe prze|wi|dzia|ne miej|sce. Że|by za|pi|sać nowe, wy|star|czy usu|nąć star|sze.",
    notTrue: "Ta po|wtór|ka nie pa|su|je do tej wer|sji gry albo jest uszko|dzo|na, więc nie da się jej obej|rzeć.",
    hillMissing:
      "Skocz|ni tej po|wtór|ki nie ma w~grze: skocz|nie z~DSJ2 po|ja|wią się po wczy|ta|niu pli|ków DSJ2 na ekra|nie „Więcej”.",
    hillRetired:
      "Ten skok od|da|no na po|przed|nim kształ|cie tej skocz|ni, któ|rego gra już nie ma, więc po|wtór|ki nie da się obej|rzeć. Mo|żesz ją usu|nąć.",
    retiredHill: (hillLabel: string) => `${hillLabel} (dawny kształt)`,
    rplExport: "Eksportuj .rpl",
    rplTitle: "Powtórka do DSJ2",
    /** Added when a file plays to the same result, but not frame by frame the same jump. */
    rplApproximate:
      "W~DSJ2 ten skok da ten sam wy|nik, ale ru|chy skocz|ka (na przy|kład po upad|ku) mogą wy|glą|dać tro|chę ina|czej.",
    rplCheckingMany: (done: number, all: number) => `Spraw|dzam sko|ki do pli|ków DSJ2: ${done} z~${all}…`,
    /** What came of exporting the selected replays to files of the original. */
    rplExportedMany: (
      files: number,
      outcome: "shared" | "downloaded",
      counts: { approximate: number; unfit: number; ownHills: number },
    ) =>
      [
        `${outcome === "shared" ? "Udo|stęp|nio|no pli|ków .rpl" : "Go|to|we pli|ki .rpl"}: ${files}${files > 1 ? " (w~archiwum .zip)" : ""}.${outcome === "shared" ? "" : " Prze|glą|dar|ka je za|pi|sze albo za|py|ta, gdzie je za|pi|sać."}`,
        counts.approximate > 0
          ? `Z~drob|ną róż|ni|cą w~ru|chach skocz|ka, przy tym sa|mym wy|ni|ku: ${counts.approximate}.`
          : "",
        counts.unfit > 0 ? `Nie dało się za|pi|sać: ${counts.unfit}.` : "",
        counts.ownHills > 0 ? `Po|mi|nię|te, bo ze skocz|ni włas|nych: ${counts.ownHills}.` : "",
        "W~DSJ2 otwo|rzysz je, gdy bę|dą w~ka|ta|lo|gu gry.",
      ]
        .filter((part) => part !== "")
        .join(" "),
    rplNoneFit: (unfit: number, ownHills: number) =>
      [
        "Żad|ne|go z~za|zna|czo|nych sko|ków nie da się za|pi|sać jako .rpl.",
        unfit > 0 ? `Nie miesz|czą się w~pli|ku DSJ2: ${unfit}.` : "",
        ownHills > 0 ? `Ze skocz|ni włas|nych, któ|rych DSJ2 nie zna: ${ownHills}.` : "",
      ]
        .filter((part) => part !== "")
        .join(" "),
    keepForGood: "Zachowaj na stałe",
    rplExported: {
      shared: "Udo|stęp|nio|no plik .rpl. W~DSJ2 otwo|rzysz go, gdy bę|dzie w~ka|ta|lo|gu gry.",
      downloaded:
        "Plik .rpl jest go|to|wy: prze|glą|dar|ka go za|pi|sze albo za|py|ta, gdzie go za|pi|sać. W~DSJ2 otwo|rzysz go, gdy bę|dzie w~ka|ta|lo|gu gry.",
      cancelled: "",
    },
    rplUnfit:
      "Tego sko|ku nie da się za|pi|sać jako .rpl: plik DSJ2 nie mieś|ci wszyst|kich na|ciś|nięć, na któ|re skok za|re|a|go|wał (na przy|kład wy|bi|cia sa|mym pra|wym przy|ci|skiem albo dwóch osob|nych na|ciś|nięć przy wy|bi|ciu).",
    rplUnfitMotion:
      "Tego sko|ku nie da się za|pi|sać jako .rpl. Plik DSJ2 mieś|ci oko|ło 15 s po|chy|la|nia (my|szą, pal|cem albo prze|chy|łem), a~w tym sko|ku trwa|ło ono dłu|żej, na przy|kład po upad|ku.",
    rplUnfitDiffers: "Tego sko|ku nie da się za|pi|sać jako .rpl: plik DSJ2 od|two|rzył|by inny skok.",
    emptyNote: "Rekord skoczni zapisuje się sam. Inny skok zachowasz po lądowaniu.",
    tidy: "Porządki",
    deleteTitle: (count: number, records: boolean) =>
      `Usunąć ${count} ${REPLAY_WORD[pluralForm(count)]}${records ? ` ${RECORD_WORD[pluralForm(count)]}` : ""}?`,
    deleteNote: "Znikną powtórki tych skoków. Nie da się ich odzyskać.",
    toDelete: "Do usunięcia",
    leave: "Zostaw",
    oldestSummary: (count: number) => `${count} ${REPLAY_NAME[pluralForm(count)]}, bez rekordów`,
    noSpaceTitle: "Nie ma już miejsca",
    noSpaceNote: (used: string, budget: string) =>
      `Powtórki zajmują ${used} z ${budget}. Ten skok nie jest zapisany. Żeby zrobić miejsce, wystarczy usunąć starsze powtórki albo zapisać je do pliku.`,
    dontSave: "Nie zapisuj",
    listTitle: "Lista",
  },

  gameFiles: {
    datOnly: "Wczytano Dsj.dat. Skocznie są w Dsj.exe: wystarczy wybrać jeszcze ten plik.",
    noExe: "Wśród wybranych plików nie ma Dsj.exe.",
    loaded: (count: number) => `Wczytano skocznie: ${count}.`,
    loadedWithNames: (count: number) => `Wczytano skocznie: ${count} (nazwy z Dsj.dat).`,
    loadedWithoutDat: (count: number) => `Wczytano skocznie: ${count}. Wybrany Dsj.dat nie został użyty.`,
    unreadable: "Nie udało się odczytać plików: to nie są pliki DSJ2 w wersji 2.10P albo są uszkodzone.",
  },

  hills: {
    title: "Wybierz skocznię do treningu",
    own: "Skocznie własne",
    original: "Skocznie z DSJ2",
    kPoint: (kPointM: number) => `K${kPointM}`,
    /** The word before a record's distance, and its short form for a narrow screen (a screen reader still gets the word). */
    recordWord: "rekord",
    recordShort: "R.",
    watchRecord: "Powtórka",
    watchRecordLabel: (hillLabel: string) => `Powtórka rekordu: ${hillLabel}`,
    choose: "Wybierz skocznię",
    columnHill: "Skocznia",
    kPointLabel: "Punkt K",
    noRecord: "Brak rekordu",
    recordReplay: "Powtórka rekordu",
    previous: "Poprzednia",
    next: "Następna",
    pages: "Strony skoczni",
    selected: "Wybrana skocznia",
  },

  flags: {
    unknownCountry: "Kraj nieznany",
    // oxfmt-ignore
    countryName: {
      AT: "Austria", AU: "Australia", BE: "Belgia", BY: "Białoruś", CA: "Kanada", CH: "Szwajcaria", CN: "Chiny",
      CZ: "Czechy", DE: "Niemcy", DK: "Dania", EE: "Estonia", ENG: "Anglia", FI: "Finlandia", FR: "Francja",
      GB: "Wielka Brytania", HU: "Węgry", IE: "Irlandia", IS: "Islandia", IT: "Włochy", JP: "Japonia", KR: "Korea",
      KZ: "Kazachstan", LT: "Litwa", LV: "Łotwa", NL: "Holandia", NO: "Norwegia", PL: "Polska", RU: "Rosja",
      SE: "Szwecja", SI: "Słowenia", SK: "Słowacja", UA: "Ukraina", US: "USA",
    } satisfies Readonly<Record<CountryCode, string>>,
  },

  settings: {
    title: "Ustawienia",
    sections: {
      steering: "Sterowanie",
      picture: "Obraz",
      sound: "Dźwięk",
      results: "Wyniki",
      replays: "Powtórki",
      game: "Gra",
    },
    labels: {
      sensitivity: "Czułość",
      hints: "Podpowiedzi",
      shortcuts: (keys: readonly string[]) => `Klawisze ${keys.join(", ")}`,
      soundSet: "Zestaw",
      precision: "Dokładność skoku",
      points: "Punkty za odległość",
      recent: "Ostatnie skoki",
      maxAge: "Usuwaj po",
      maxSize: "Limit miejsca",
      visits: "Licz odwiedziny",
      daysUnit: "dni",
    },
    never: "nigdy",
    language: "Język",
    /** The choice that follows the languages of the browser. */
    languageAuto: "z przeglądarki",
    /** Under the list of languages, when the files of the chosen one could not be fetched. */
    languageFailed: "Nie udało się pobrać tego języka. Przy połączeniu z internetem pomoże ponowne wczytanie strony.",
    signFont: "Czcionka znaków",
    signFontName: { pixel: "pikselowa", system: "z urządzenia" },
    leanTilt: "Pochylanie: przechył",
    leanFinger: "Pochylanie: palec",
    /** Where a finger steers while it leans the jumper; a tap on the button changes it. */
    touchAreaZones: "Dotyk: dwa pola",
    touchAreaScreen: "Dotyk: cały ekran",
    sensitivityGroup: "Czułość sterowania",
    sensitivityDown: "Mniejsza czułość",
    sensitivityUp: "Większa czułość",
    /** What is kept of the replays besides the hill records, and what goes on its own. */
    replays: {
      recent: (count: number) => (count === 0 ? "Zapisuj ostatnie skoki: wył." : `Zapisuj ostatnie skoki: ${count}`),
      recordsStay:
        "Obie zasady usuwają zachowane i wczytane powtórki oraz ostatnie skoki; wiek liczy się od dnia skoku. Rekordów skoczni nie usuwają.",
      sliderOn: "Suwak powtórki: wł.",
      sliderOff: "Suwak powtórki: wył.",
      sliderNote: "Suwak pod obrazem powtórki pozwala przewinąć ją do dowolnego momentu.",
      ghostOn: "Duch rekordu: wł.",
      ghostOff: "Duch rekordu: wył.",
      ghostNote:
        "W treningu obok twojego skoczka skacze półprzezroczysty duch, który powtarza rekord skoczni zapisany na tym urządzeniu.",
    },
    sensitivity: "Czułość ",
    scenery: "Pora dnia",
    sceneryName: { varied: "zmienna", day: "dzień", dusk: "zmierzch", night: "noc" },
    weather: "Pogoda",
    weatherName: { varied: "zmienna", clear: "bez opadów", snow: "śnieg", fog: "mgła", snowFog: "śnieg i mgła" },
    soundOn: "Dźwięk: włączony",
    soundOff: "Dźwięk: wyłączony",
    /** The sounds of the game: its own, or the original's samples from the player's Dsj.dat. */
    soundSetName: { own: "nowe", original: "oryginalne" },
    /** Why the original's sounds cannot be chosen, with the label of the button that loads the files in “More”. */
    originalNeedsDat: (loadButton: string) =>
      `Oryginalne dźwięki są w pliku Dsj.dat, który wczytasz na ekranie „Więcej” („${loadButton}”). Bez niego grają nowe.`,
    originalDatIncomplete: "Wczytany Dsj.dat nie ma wszystkich oryginalnych dźwięków. Bez nich grają nowe.",
    ownVolumeGroup: "Głośność nowych dźwięków",
    originalVolumeGroup: "Głośność oryginalnych dźwięków",
    volumeDown: "Ciszej",
    volumeUp: "Głośniej",
    volume: (volume: number) => `Głośność ${volume}%`,
    /** Plays the chosen set's sound of the gate at the volume chosen, as the original's sound setup does. */
    volumeTest: "Sprawdź głośność",
    originalImprovedOn: "Ulepszenia oryginalnych dźwięków: wł.",
    originalImprovedOff: "Ulepszenia oryginalnych dźwięków: wył.",
    originalImprovedNote:
      "Słychać mruganie zielonego światła na belce, a upadki są głośniejsze i słychać je od zderzenia z ziemią. Szum jazdy i lotu jest czystszy. Po wyłączeniu gra brzmi jak DSJ2.",
    hintsOn: "Podpowiedzi na skoczni: wł.",
    hintsOff: "Podpowiedzi na skoczni: wył.",
    /** The switch of the single-letter keys of the jump screen, which names them. */
    shortcuts: (keys: readonly string[], on: boolean) =>
      `Klawisze ${keys.slice(0, -1).join(", ")} i ${keys.at(-1) ?? ""} w skoku: ${on ? "wł." : "wył."}`,
    fullscreenOn: "Pełny ekran: wł.",
    fullscreenOff: "Pełny ekran: wył.",
    vibrationOn: "Wibracje: wł.",
    vibrationOff: "Wibracje: wył.",
    distancePrecisionName: { cm: "0,01 m", half: "0,5 m, jak w DSJ2" },
    halfMetresNote:
      "Przykład: skok na 100,37 m. Przy 0,01 m pasek skoku i tabela zawodów pokazują 100,37 m, przy 0,5 m pokazują 100,0 m. Rekordy i lista powtórek zawsze podają centymetry.",
    pointsRuleName: { centimetre: "co 1 cm", dsj2: "co 0,5 m, jak w DSJ2" },
    pointsRuleNote:
      "Przykład: skok na 100,37 m na skoczni K90. Liczone co 1 cm dają za odległość 80,74 pkt, a co 0,5 m, jak w DSJ2, 80,0 pkt. Rozpoczęte zawody liczą się do końca tak, jak się zaczęły.",
    countVisitsOn: "Licz moje odwiedziny: wł.",
    countVisitsOff: "Licz moje odwiedziny: wył.",
    countVisitsNote: "Zmiana działa od następnego wczytania gry. Szczegóły: „Prywatność” na ekranie „Więcej”.",
    reportsOn: "Wysyłaj raporty o błędach: wł.",
    reportsOff: "Wysyłaj raporty o błędach: wył.",
    reportsNote:
      "Po włączeniu gra wysyła do Sentry krótkie raporty o błędach. Zmiana działa od razu. Szczegóły: „Prywatność” na ekranie „Więcej”.",
    tiltRefused: "Brak zgody na czujnik ruchu: skoczka pochylasz palcem.",
    browserFullscreen: "Ten pełny ekran włączyła przeglądarka. Wyłączysz go klawiszem F11.",
  },

  outfit: {
    title: "Strój",
    colourOf: (part: string) => `Kolor: ${part}`,
    savedNote: "Zmiana jest zapisana od razu.",
    /** Part labels as in the original's editor. */
    part: { pants: "Spodnie", sleeves: "Rękawy", gloves: "Rękawice", helmet: "Kask", skis: "Narty" },
    swatch: [
      "czarny",
      "szary",
      "oliwkowy",
      "pomarańczowy",
      "brązowy",
      "czerwony",
      "karmazynowy",
      "purpurowy",
      "fioletowy",
      "niebieski",
      "morski",
      "zielony",
    ],
    preview: "Podgląd skoczka w wybranym stroju",
  },

  consent: {
    label: "Decyzje o twoich danych",
    summary: "Każda z~tych rzeczy dzieje się tylko po twoim „tak”. Po „nie” gra działa tak samo.",
    underAge: "Jeśli masz mniej niż 16 lat, decyduje rodzic albo opiekun.",
    details: "Co jest wysyłane, do kogo i~na jak długo",
    reports: {
      question: "Wysyłać raporty o~błędach?",
      summary: "Gdy coś się zepsuje, firma Sentry dostanie krótki opis błędu, bez zapisów gry, imion i~plików.",
    },
    visits: {
      question: "Liczyć twoje odwiedziny?",
      summary:
        "Skrypt Cloudflare wyśle adres strony, czasy wczytywania oraz nazwę przeglądarki i~systemu. To pokazuje, ile osób gra.",
    },
    yes: "Tak",
    no: "Nie",
  },

  about: {
    title: "O grze",
    /**
     * Texts set by `typeset` (src/ui/typeset.ts): "~" keeps a one-letter word with the next; the nickname's hyphen
     * is glued to its second half (U+2060), so the name does not break there.
     */
    sections: [
      {
        title: "Czym jest Telemark",
        text: "Telemark to przeglądarkowa gra w~skoki narciarskie. Fizyka skoku wiernie odtwarza Deluxe Ski Jump~2 (wersja 2.10P na DOS, 2001): powstała na podstawie analizy oryginalnej gry i~jest z~nią sprawdzana klatka po klatce. Grafika, interfejs i~dźwięk powstały od nowa, w~duchu oryginału.",
      },
      {
        title: "Podziękowania",
        text: "Ta gra nie powstałaby bez Deluxe Ski Jump. Jussi Koskela stworzył grę, w~której kilka ruchów myszą wystarcza, żeby poczuć lot, a~o~każdy metr trzeba walczyć. Na jego skoczniach wyrosło pokolenie graczy, także w~Polsce. Dziękujemy.",
      },
      {
        title: "Deluxe Ski Jump 2",
        text: "Gra: Jussi Koskela (Mediamond). Zdjęcia: Kalevi Koskela. Polskie tłumaczenie wersji 2.10P: Piotr „V-\u2060car” Wikarek.",
      },
      {
        title: "Telemark",
        text: "Maciej Budzyński. Kod na licencji GPL-3.0-or-later; czcionki Silkscreen i Fusion Pixel na licencji SIL Open Font License 1.1.",
      },
      {
        title: "Niezależny projekt",
        text: "Telemark jest niezależnym projektem, niezwiązanym z~autorami ani wydawcami Deluxe Ski Jump. Pliki DSJ2 nie są częścią Telemarka: skocznie z~DSJ2 gra czyta z~własnej kopii gracza.",
      },
    ],
    privacy: {
      title: "Prywatność",
      paragraphs: [
        "Za opisane tu dane odpowiada Maciej Budzyński (administrator). W~każdej sprawie i~z~każdym żądaniem można pisać na visvaya@disroot.org.",
        "Ustawienia, rekordy, powtórki i~pliki DSJ2 zostają w~przeglądarce i~nie są nigdzie wysyłane. Tam też gra zapisuje twoje odpowiedzi o~raportach i~liczeniu odwiedzin, z~datą i~wersją tego tekstu.",
        "Raporty o~błędach i~liczenie odwiedzin działają tylko w~grze opublikowanej w~sieci i~tylko po twoim „tak” na każdą z~tych rzeczy. Podstawą jest ta zgoda (art. 6 ust. 1 lit. a~RODO). Nie musisz jej dawać: bez niej gra działa tak samo. Jeśli masz mniej niż 16 lat, decyduje rodzic albo opiekun.",
        "Raport o~błędzie pomaga znaleźć i~naprawić błąd. Zawiera błąd i~miejsce w~kodzie, w~którym wystąpił, wersję gry, nazwę i~wersję przeglądarki i~systemu, otwarty ekran oraz czas. Nie zawiera zapisów gry, ustawień, imion, powtórek ani plików, ciasteczek ani zapisu tego, co robisz. Gra nie dodaje do niego adresu IP i~prosi Sentry, żeby nie brało go z~połączenia; jak każdy serwer Sentry widzi jednak adres, z~którego przychodzi raport.",
        "Raporty dostaje Sentry: Functional Software, Inc., 45 Fremont Street, San Francisco, USA, i~przetwarza je na zlecenie administratora. Są przechowywane w~Unii Europejskiej (Frankfurt, Niemcy) przez 30 dni. Sentry i~jego podwykonawcy mogą je też przetwarzać w~USA; opierają się wtedy na Ramach Prywatności Danych UE-USA, a~gdy te nie działają, na standardowych klauzulach umownych Komisji Europejskiej. Umowa powierzenia: https://sentry.io/legal/dpa/",
        "Odwiedziny liczy Cloudflare Web Analytics, żeby było wiadomo, ile osób gra. Przy każdym wczytaniu gry skrypt Cloudflare odczytuje w~przeglądarce adres strony i~strony, z~której przyszło wejście (bez tego, co po znaku zapytania), czasy wczytywania oraz nazwę i~wersję przeglądarki i~systemu, a~potem wysyła je do firmy Cloudflare, Inc. w~USA; Cloudflare ustala kraj na podstawie adresu IP. Skrypt nie zapisuje niczego na urządzeniu, a~Cloudflare deklaruje, że nie śledzi odwiedzających między stronami. Pełne dane są przechowywane 7 dni, a~ich próbka do sześciu miesięcy. Cloudflare może je przetwarzać poza Europejskim Obszarem Gospodarczym, na podstawie Ram Prywatności Danych albo standardowych klauzul umownych: https://www.cloudflare.com/cloudflare-customer-dpa/",
        "Zgodę cofniesz w~każdej chwili w~ustawieniach. Raporty przestają być wysyłane od razu, a~odwiedziny liczone od następnego wczytania gry; to, co wysłano wcześniej, pozostaje zgodne z~prawem. Możesz żądać dostępu do swoich danych, ich sprostowania, usunięcia, ograniczenia przetwarzania albo kopii, którą przeniesiesz gdzie indziej. Raport nikogo nie wymienia z~nazwy, więc żeby znaleźć twój, wystarczy podać, kiedy mniej więcej wystąpił błąd i~na czym polegał. Możesz złożyć skargę do Prezesa Urzędu Ochrony Danych Osobowych, ul. Stanisława Moniuszki 1A, 00-014 Warszawa (uodo.gov.pl). Gra nie podejmuje o~tobie automatycznych decyzji i~nie tworzy profilu.",
        "Pokój przechowuje na serwerze twoje imię, skoki z~wynikami oraz skróty kryptograficzne kodu utworzonego na urządzeniu i~adresu sieciowego. Pamięta też, kogo zbanowano albo wyciszono. Wszystko to znika, gdy pokój się kończy, najpóźniej około 30 minut po ostatniej aktywności. Imiona, wyniki i~czat widzą wszyscy w~pokoju. Lista pokoi pokazuje każdemu nazwę pokoju, prowadzącego, skocznię i~liczbę graczy; ukrytego pokoju na niej nie ma. Czat nie jest zapisywany: zostaje w~pamięci serwera tylko tak długo, jak trwa pokój. Gdy zgłaszasz wiadomość, otwiera się twój program do poczty i~e-mail wysyłasz samodzielnie. Adres sieciowy służy do ograniczania liczby zapytań i~do niewpuszczania zbanowanych. Sam adres nie jest zapisywany, a~jego skrót do dziennego limitu znika po końcu dnia (UTC).",
        "Wyzwanie dnia przechowuje na serwerze imię do tabeli, skok z~jego wynikiem, godziny jego rozpoczęcia i~wysłania oraz kod utworzony na urządzeniu jeszcze 30 dni po dniu skoku; wcześniej usuniesz je przyciskiem „Usuń moje wyniki” na ekranie wyzwania. Imię i~wynik widzą w~tabeli wszyscy, przy powtórzonym imieniu także trzy znaki utworzone z~kodu, a~po skończonym dniu każdy może obejrzeć skok. Do końca dnia serwer pamięta też, ile prób masz za sobą. Adres sieciowy służy tylko do ograniczania liczby zapytań i~nie jest zapisywany. Serwer nie pyta o~e-mail ani hasło.",
      ],
    },
  },

  install: {
    title: "Gra jako aplikacja",
    intro: "Telemark można dodać do ekranu głównego telefonu albo zainstalować na komputerze.",
    steps: [
      {
        title: "iPhone i iPad",
        text: "Otwórz grę w Safari, dotknij przycisku Udostępnij (kwadrat ze strzałką w górę), wybierz „Do ekranu początkowego” i potwierdź „Dodaj”.",
      },
      {
        title: "Android",
        text: "Otwórz w Chrome menu (trzy kropki) i wybierz „Dodaj do ekranu głównego” albo „Zainstaluj aplikację”.",
      },
      {
        title: "Komputer: Chrome",
        text: "Kliknij ikonę „Zainstaluj” w pasku adresu albo otwórz menu przeglądarki, wybierz „Przesyłaj, zapisuj i udostępniaj”, a potem „Zainstaluj stronę jako aplikację…”.",
      },
      {
        title: "Komputer: Edge",
        text: "Otwórz „Ustawienia i nie tylko”, wybierz „Więcej narzędzi”, potem „Aplikacje” i „Zainstaluj tę witrynę jako aplikację”.",
      },
      {
        title: "Komputer: Brave",
        text: "Kliknij ikonę instalacji w pasku adresu.",
      },
      {
        title: "Komputer: Firefox (Windows: od wersji 143, wydanie ze sklepu Microsoft od 150)",
        text: "Kliknij ikonę aplikacji internetowych w pasku adresu i dodaj grę do paska zadań.",
      },
      {
        title: "Komputer: Safari (Mac, od macOS 14)",
        text: "Wybierz w menu „Plik”, a potem „Dodaj do Docka”.",
      },
      {
        title: "Komputer: inne przeglądarki",
        text: "Nie każda przeglądarka na komputerze instaluje strony: na przykład Opera tego nie umożliwia. Gra działa też w zwykłej karcie, bez instalowania.",
      },
      {
        title: "Po instalacji",
        text: "Gra uruchamia się z własnej ikony, bez paska adresu, i działa bez internetu. Za pierwszym razem potrzebuje połączenia, żeby pobrać się w całości.",
      },
    ],
    storageTitle: "Miejsce na urządzeniu",
    storageUsed: (size: string) =>
      `Gra razem z rekordami, powtórkami i wczytanymi plikami zajmuje teraz około ${size} (według przeglądarki).`,
    storageUnknown: "Ta przeglądarka nie podaje, ile miejsca zajmuje gra.",
    /** Read while the browser counts; usually gone before it is seen. */
    storageChecking: "Sprawdzam…",
    removalTitle: "Usunięcie gry",
    removal: [
      {
        title: "iPhone i iPad",
        text: "Przytrzymaj ikonę gry na ekranie początkowym i usuń ją.",
      },
      {
        title: "Android",
        text: "Przytrzymaj ikonę gry i odinstaluj ją.",
      },
      {
        title: "Komputer: Chrome",
        text: "Otwórz menu w oknie gry, wybierz „Odinstaluj Telemark”, a potem „Usuń”.",
      },
      {
        title: "Komputer: Edge",
        text: "Otwórz adres edge://apps, wybierz przy grze „Szczegóły”, a potem „Odinstaluj”.",
      },
      {
        title: "Komputer: Brave",
        text: "Otwórz menu w oknie gry i odinstaluj aplikację albo otwórz adres brave://apps i odinstaluj grę stamtąd.",
      },
      {
        title: "Komputer: Firefox",
        text: "W ostatnim otwartym oknie gry kliknij w pasku adresu ikonę aplikacji internetowych: gra wróci do zwykłej karty Firefoksa i zniknie z paska zadań.",
      },
      {
        title: "Komputer: Mac",
        text: "Usuń Telemark z folderu Aplikacje w katalogu domowym (w Finderze: „Idź”, „Folder domowy”).",
      },
      {
        title: "Rekordy i powtórki",
        text: "Po usunięciu aplikacji rekordy, powtórki i wczytane pliki DSJ2 mogą zostać. Znikną, gdy usuniesz dane tej strony w ustawieniach przeglądarki.",
      },
    ],
  },

  howTo: {
    title: "Jak skakać",
    try: "Spróbuj",
    /** The label of the list to choose the way of steering from. */
    steering: "Sterowanie",
    steeringName: {
      mouse: "mysz i klawiatura",
      touch: "pola L i P",
      screen: "cały ekran",
      tilt: "przechylanie telefonu",
    },
    /** The moments of a jump, in the order they come, and what belongs to the screen around it. */
    stepTitles: ["Start", "Wybicie", "Lot", "Telemark", "Lądowanie na dwie nogi", "Następny skok", "Menu"],
    /** One text per step title, per way of steering. */
    steps: {
      mouse: mouseSteps(true),
      touch: [
        "Gdy wiatr ci odpowiada, dotykasz pola L i skoczek rusza. Na start jest 16 sekund.",
        "Tuż przed progiem dotykasz pól L i P naraz i odrywasz palce po wybiciu. Jedno pole wybija słabiej.",
        "Przesuwasz palec w górę i w dół po polu L, a skoczek się pochyla. Palec może tam leżeć przez cały lot; możesz go też oderwać i przyłożyć ponownie.",
        `${TELEMARK} Tuż nad ziemią dotykasz pola P, najlepiej około 0,4 sekundy przed lądowaniem. Drugie dotknięcie P zaraz po pierwszym daje wąski telemark; im dłuższa przerwa, tym szerszy.`,
        "Gdy dotkniesz pól L i P naraz, skoczek ląduje na dwie nogi. Tak ląduje się pewniej przy bardzo długim skoku, ale noty za styl są niższe.",
        "Gdy pojawią się noty, dotykasz pola L i przechodzisz do następnego skoku.",
        "Przycisk pauzy w rogu ekranu otwiera menu z ustawieniami i tą instrukcją; gra wtedy stoi.",
      ],
      tilt: [
        "Gdy wiatr ci odpowiada, dotykasz ekranu i skoczek rusza. Na start jest 16 sekund.",
        "Tuż przed progiem dotykasz ekranu dwoma kciukami naraz i odrywasz je po wybiciu. Jeden kciuk wybija słabiej.",
        "Telefon obracasz do siebie i od siebie, a skoczek pochyla się o tyle, o ile telefon obrócisz. Gdy trzymasz telefon nieruchomo, skoczek zostaje tak pochylony.",
        `${TELEMARK} Tuż nad ziemią dotykasz ekranu jednym kciukiem, najlepiej około 0,4 sekundy przed lądowaniem. Drugi kciuk przyłożony zaraz po pierwszym daje wąski telemark; im dłuższa przerwa, tym szerszy.`,
        "Gdy przyłożysz dwa kciuki naraz, skoczek ląduje na dwie nogi. Tak ląduje się pewniej przy bardzo długim skoku, ale noty za styl są niższe.",
        "Gdy pojawią się noty, dotykasz ekranu i przechodzisz do następnego skoku.",
        "Przycisk pauzy w rogu ekranu otwiera menu z ustawieniami i tą instrukcją; gra wtedy stoi.",
      ],
    },
    /** The mouse steering as it reads once the letter shortcuts are off. */
    mouseWithoutLetters: mouseSteps(false),
    /** The steps in which a finger on the whole screen differs from the tilted phone. */
    wholeScreen: {
      flight:
        "Przesuwasz kciuk w górę i w dół w dowolnym miejscu ekranu, a skoczek się pochyla. Kciuk może tam leżeć przez cały lot; możesz go też oderwać i przyłożyć ponownie. Jeden kciuk w locie tylko pochyla.",
      telemark: `${TELEMARK} Trzymasz jeden kciuk na ekranie i tuż nad ziemią dotykasz ekranu drugim kciukiem, najlepiej około 0,4 sekundy przed lądowaniem. Drugie dotknięcie tym kciukiem zaraz po pierwszym daje wąski telemark; im dłuższa przerwa, tym szerszy.`,
    },
    /** The rules of competitions, under the steps of a jump. */
    competition: [
      {
        title: "Konkurs",
        text: "Dwie serie. W drugiej skacze się w odwrotnej kolejności wyników pierwszej, więc prowadzący skacze ostatni.",
      },
      {
        title: "Puchar Świata",
        text: "Kilka konkursów na zaznaczonych skoczniach. Miejsce w konkursie daje punkty Pucharu: 100, 80, 60, 50, 45, 40 i tak dalej, aż do 15 punktów za 16. miejsce. Pierwszy konkurs ma losową kolejność startu, następne odwrotną do klasyfikacji Pucharu: lider startuje ostatni i skacze w żółtym plastronie.",
      },
      {
        title: "Puchar Drużynowy",
        text: "Kilka konkursów drużynowych na zaznaczonych skoczniach. Miejsce drużyny daje punkty Pucharu: 200, 160, 120 i 100. Na pierwszej skoczni kolejność drużyn jest losowa, na następnych odwrotna do klasyfikacji Pucharu, a skoczkowie drużyny prowadzącej skaczą w żółtych plastronach.",
      },
      {
        title: "Drużyny",
        text: "W zawodach drużynowych każdą z czterech drużyn można nazwać, nadać imiona jej czterem skoczkom i wybrać barwy stroju: każdą z pięciu części stroju z dwunastu odcieni, z podglądem skoczka. Nazwa może mieć najwyżej 16 znaków, które rysuje gra; znaki spoza tej listy są pomijane, a pusta nazwa wraca do domyślnej. Zawody rozpoczęte zachowują nazwy i wybrane barwy z chwili startu; drużyna gracza bez własnych barw skacze w stroju gracza.",
      },
      {
        title: "Równe punkty w Pucharze",
        text: "Wyżej jest zawodnik albo drużyna z większą liczbą zwycięstw, potem drugich miejsc i kolejnych; przy pełnej równości decyduje losowanie, jak w zasadach FIS. W trakcie Pucharu równi punktami dzielą miejsce, w klasyfikacji końcowej każdy ma własne.",
      },
      {
        title: "Lądowanie rywali",
        text: "W ustawieniach zawodów: przy ustawieniu „jak w DSJ2” rywale szykują się do lądowania wcześnie, jak w oryginale, i przez to częściej upadają. Przy „ulepszonym” lądują później, jak dobry gracz: rzadziej upadają i skaczą trochę dalej.",
      },
    ],
  },

  offline: {
    readiness: {
      preparing: "Przygotowuję grę do działania bez internetu.",
      ready: "Gotowe do gry bez internetu.",
      unavailable: "Gra bez internetu nie jest jeszcze gotowa.",
    },
    /** Why it is not ready, as far as the page can tell. */
    cause: {
      "registration-refused":
        "Przeglądarka nie pozwoliła zapisać gry (może to okno prywatne albo takie ustawienie przeglądarki).",
      "install-failed": "Nie udało się zapisać plików gry. Może nie ma połączenia albo brakuje miejsca na dysku.",
      "no-answer": "Przeglądarka nie odpowiedziała na czas, czy gra jest zapisana.",
      incomplete:
        "Części plików gry brakuje w pamięci przeglądarki (może brakuje miejsca na dysku albo dane strony wyczyszczono).",
    },
    /** The check again the player asks for, and what it found. */
    retry: {
      button: "Spróbuj ponownie",
      checking: "Sprawdzam…",
      /** The note above says the game is ready; this only answers the press. */
      ready: "Udało się.",
      unavailable: "Nadal nie jest gotowa.",
    },
    /** Installs the game again when the stored copy cannot be mended otherwise; the page loads again. */
    reinstall: {
      button: "Zainstaluj grę od nowa",
      explanation: "Strona przeładuje się. Zapis, rekordy, powtórki i pliki DSJ2 zostaną.",
      reinstalling: "Instaluję grę od nowa…",
      failed: "Nie udało się zainstalować gry od nowa: możesz spróbować jeszcze raz.",
    },
    /** The error behind it, shown only with the diagnostics on. */
    detail: (detail: string) => `Szczegóły: ${detail}`,
    /** A newer release is stored: what the player does to get it, with its version when the worker told it. */
    updateWaiting: (version: string | null) =>
      `${version === null ? "Jest nowa wersja gry." : `Jest nowa wersja gry: ${version}.`} Za|in|sta|lu|je się, gdy za|mkniesz grę cał|ko|wi|cie (wszyst|kie okna, a~na te|le|fo|nie tak|że apli|ka|cję w~prze|łącz|ni|ku apli|ka|cji) i~uru|cho|misz ją po|now|nie.`,
    /** The short form beside the button that installs it, in the menu or in the update dialog. */
    updateFound: (version: string | null) =>
      version === null ? "Jest nowa wersja gry." : `Jest nowa wersja gry: ${version}.`,
    /** The way to get it without the button, under it. */
    slowWay: "Mo|żesz też za|mknąć wszyst|kie okna gry i~uru|cho|mić ją po|now|nie.",
    /** The release has taken over from another window; this one still runs the version it started with. */
    updatedElsewhere:
      "Gra zaktu|a|li|zo|wa|ła się w~in|nym ok|nie: w~tym ok|nie no|wa wer|sja bę|dzie po prze|ła|do|wa|niu.",
    reload: "Przeładuj",
    /** Installs the waiting release in this window at once; the page loads again. Then what happens. */
    installNow: "Zainstaluj teraz",
    installing: "In|sta|lu|ję…",
    installFailed: "Nie uda|ło się za|in|sta|lo|wać: mo|żesz spró|bo|wać jesz|cze raz.",
    /** The version in the header, the check for a new release and what it found. */
    check: {
      normalLabel: (version: string) => `Sprawdź aktualizacje: wersja ${version}`,
      currentText: (version: string) => `${version}, najnowsza`,
      currentLabel: (version: string) => `Sprawdź ponownie: wersja ${version} jest najnowsza`,
      waitingText: (version: string | null) => (version === null ? "nowa wersja" : `nowa ${version}`),
      waitingLabel: (version: string | null) =>
        version === null ? "Otwórz: dostępna nowa wersja gry" : `Otwórz: dostępna nowa wersja ${version}`,
      checking: "Sprawdzam…",
      found: "Jest nowa wersja gry. Pobieram ją.",
      downloadFailed: "Nie udało się pobrać nowej wersji: możesz spróbować później.",
      saving: "Gra jeszcze się zapisuje.",
      unreachable: "Brak połączenia: nie da się teraz sprawdzić.",
      unsaved: "Gra nie jest jeszcze zapisana: najpierw „Spróbuj ponownie”.",
      unavailable: "Ta przeglądarka nie pozwala sprawdzić.",
    },
    /** The dialog of a waiting release. */
    updateDialog: {
      title: "Nowa wersja",
      body: (current: string) => `Masz ${current}. Gra wczyta się od nowa. Zapisy, rekordy i powtórki zostaną.`,
      installButton: "Zaktualizuj",
      whatsNew: "Co nowego",
      later: "Później",
      close: "Zamknij",
    },
  },

  jumpScreen: {
    pause: "Pauza i ustawienia",
    pauseTitle: "Pauza",
    /** The name of the open menu as a dialog. */
    menuName: "Menu skoku",
    pauseKey: "esc: pauza",
    /** The name of the pause button where it shows `pauseKey`: it starts with what the button says. */
    pauseKeyName: "esc: pauza, pauza i ustawienia",
    /**
     * The name of the picture, with what the player has in hand: the mouse and keys, the zones or the tilt.
     * `contest`: in a competition the press after the jump goes on to the next jumper.
     */
    canvas: (hillLabel: string, controls: ControlScheme, contest = false, letters = true) => {
      const next = contest ? "dalej" : "jeszcze raz";
      const how = {
        mouse: `Lewy przycisk myszy${letters ? " albo Z" : ""}: start; oba przyciski${letters ? " albo Z i X" : ""}: wybicie; mysz albo strzałki: pochylenie; przycisk tuż nad ziemią: telemark; szybko drugi przycisk: wąski telemark; oba naraz: lądowanie na dwie nogi; po skoku lewy przycisk${contest || !letters ? "" : " albo R"}: ${next}${letters ? "; P: powtórka; S: zachowanie skoku" : ""}; w powtórce Spacja albo kliknięcie: pauza; Esc: menu z ustawieniami i instrukcją.`,
        touch: `Pole L: start i pochylenie przesuwaniem palca; pola L i P naraz: wybicie; pole P tuż nad ziemią: telemark; szybko drugie P: wąski telemark; pola L i P naraz: lądowanie na dwie nogi; po skoku pole L: ${next}; w powtórce dotknięcie obrazu: pauza; przycisk pauzy: menu z ustawieniami i instrukcją.`,
        screen: `Dotknięcie ekranu: start; dwa kciuki naraz: wybicie; przesuwanie kciuka: pochylenie; jeden kciuk na ekranie i drugi tuż nad ziemią: telemark; szybko drugie dotknięcie: wąski telemark; dwa kciuki naraz: lądowanie na dwie nogi; po skoku dotknięcie ekranu: ${next}; w powtórce dotknięcie obrazu: pauza; przycisk pauzy: menu z ustawieniami i instrukcją.`,
        tilt: `Dotknięcie ekranu: start; dwa kciuki naraz: wybicie; przechylanie telefonu: pochylenie; jeden kciuk tuż nad ziemią: telemark; szybko drugi kciuk: wąski telemark; dwa kciuki naraz: lądowanie na dwie nogi; po skoku dotknięcie ekranu: ${next}; w powtórce dotknięcie obrazu: pauza; przycisk pauzy: menu z ustawieniami i instrukcją.`,
      };
      return `Skok na skoczni ${hillLabel}. ${how[controls]}`;
    },
    resume: "Wróć do gry",
    continue: "Dalej",
    /** Over the screen while the jump waits: the mouse or the focus was taken in the middle of it. */
    held: (touch: boolean) => `Pauza. Po ${touch ? "dotknięciu" : "kliknięciu"} skaczesz dalej.`,
    resumeKey: " (Esc)",
    again: "Jeszcze raz",
    againKey: " (R)",
    /** The keys of watching and keeping the last jump, after the buttons where a keyboard is used. */
    watchKey: " (P)",
    keepKey: " (S)",
    changeHill: "Zmień skocznię",
    scenery: "Sceneria",
    exit: "Menu główne",
    /** Watching the last jump again. */
    replay: {
      watch: "Obejrzyj ostatni skok",
      speed: (speed: string) => `Tempo: ${speed}`,
      fromStart: "Od nowa",
      end: "Wróć do skakania",
      resume: "Wróć do powtórki",
      other: "Wróć do powtórek",
      jumpHere: "Skacz na tej skoczni",
      keepLast: "Zachowaj ostatni skok",
      /** Under the two buttons, until the first jump of the visit is over. */
      notYet: "Obejrzysz i zachowasz skok, gdy skoczek zatrzyma się na wybiegu.",
      position: "Moment powtórki",
      positionValue: (now: string, total: string) => `${now} s z ${total} s`,
      positionAt: (seconds: string) => `${seconds} s`,
      keptLast: "Ostatni skok jest zachowany na ekranie „Powtórki”.",
      alreadyKept: "Ten skok jest już zachowany.",
    },
    /** Asked once where the browser gives the motion sensor only after a tap; tilting is the default. */
    tiltQuestion: "Pochylać skoczka, przechylając telefon? Przeglądarka zapyta o zgodę na czujnik ruchu.",
    tiltYes: "Tak, przechylaniem",
    tiltNo: "Nie, palcem",
    tiltNoSensor: "Telefon nie podaje przechyłu: tym razem pochylasz palcem.",
    /** A suggestion over the jump screen held upright; the game plays either way. */
    turnLandscape: "Gdy obrócisz telefon poziomo, będzie więcej miejsca na skok.",
    padKey: { left: "L", right: "P" },
    /** A touch zone's name ends with the text it shows, so speech input can say what is on screen (WCAG 2.5.3). */
    padName: (label: string, shown: readonly string[]) => `${label}. ${shown.join(", ")}`,
    leftPadHints: ["Pochyl", "przesuń palcem"],
    rightPadHints: ["Ląduj", "1: telemark, oba przyciski: 2 nogi"],
    gatePadHint: "po wybiciu",
    startPad: "Start",
    leftPadTilt: "Lewa połowa ekranu: pierwszy kciuk na ekranie to lewy przycisk, drugi to prawy",
    leftPad: "Lewy przycisk: start i wybicie; w locie przesuwanie w pionie pochyla skoczka",
    rightPadTilt: "Prawa połowa ekranu: pierwszy kciuk na ekranie to lewy przycisk, drugi to prawy",
    rightPad: "Prawy przycisk: wybicie razem z lewym; w locie telemark, a razem z lewym lądowanie na dwie nogi",
    resumeJump: "Wróć do skoku",
  },

  announcement,
  hud,

  /** The `?diag` overlay over the jump. */
  diagnostics: {
    rate: (framesPerS: string, versionLabel: string) => `${framesPerS} kl./s · ${versionLabel}`,
    interval: (spread: string) => `klatka ${spread} ms`,
    cost: (sim: string, draw: string) => `sym. ${sim} · rys. ${draw} ms`,
    losses: (dropped: string, long: number) => `zgubione kroki ${dropped} · długie klatki ${long}`,
  },
} as const;
