import type { ControlScheme } from "../../render/jump-view-model";
import type { Messages } from "../messages";
import { pluralIn } from "../plural";

const plural = pluralIn("sl");

const NBSP = String.fromCodePoint(0xa0);
const THIN_SPACE = String.fromCodePoint(0x2009);
const WORD_JOINER = String.fromCodePoint(0x2060);

const competitions = (count: number): string =>
  `${count} ${plural(count, { one: "tekma", two: "tekmi", few: "tekme", other: "tekem" })}`;
const winWord = (count: number): string => plural(count, { one: "zmaga", two: "zmagi", few: "zmage", other: "zmag" });
const pointWord = (count: number): string => plural(count, { one: "točka", two: "točki", few: "točke", other: "točk" });
/** Replays as the object of a verb: "izbrisati 1 posnetek, 2 posnetka, 3 posnetke, 5 posnetkov". */
const replayObject = (count: number): string =>
  plural(count, { one: "posnetek", two: "posnetka", few: "posnetke", other: "posnetkov" });
const replayName = (count: number): string =>
  plural(count, { one: "posnetek", two: "posnetka", few: "posnetki", other: "posnetkov" });
const recordWord = (count: number): string =>
  plural(count, { one: "rekorda", two: "rekordov", few: "rekordov", other: "rekordov" });
const dayCount = (count: number): string =>
  `${count}${NBSP}${plural(count, { one: "dan", two: "dneva", few: "dnevi", other: "dni" })}`;
const minuteCount = (count: number): string =>
  `${count}${NBSP}${plural(count, { one: "minuto", two: "minuti", few: "minute", other: "minut" })}`;

const TELEMARK = "Telemark je doskok z eno nogo pomaknjeno pred drugo.";

const mouseSteps = (letters: boolean): readonly string[] => [
  `Ko ti veter ustreza, klikneš z levim gumbom miške${letters ? " (ali pritisneš Z)" : ""} in skakalec se spusti. Za štart je na voljo 16 sekund.`,
  `Tik pred robom odskočne mize pritisneš oba gumba miške hkrati${letters ? " (ali Z in X)" : ""} in ju po odskoku spustiš. En sam gumb da šibkejši odskok.`,
  "Miško premikaš k sebi in od sebe, da nagibaš skakalca; enako delujeta puščici gor in dol.",
  `${TELEMARK} Tik nad tlemi pritisneš levi ali desni gumb, najbolje približno 0,4 sekunde pred doskokom. Če takoj za prvim pritisneš še drugi gumb, je telemark ozek; čim daljši je premor, tem širši je.`,
  "Če pritisneš oba gumba hkrati, skakalec doskoči sonožno. Pri zelo dolgem skoku je tak doskok varnejši, a so ocene za slog nižje.",
  `Ko se pojavijo ocene, klikneš z levim gumbom${letters ? " (ali pritisneš R)" : ""} in greš na naslednji skok. Ko se skakalec ustavi v izteku, ${letters ? "tipka P pokaže posnetek skoka, tipka S pa ga shrani" : "si skok ogledaš in ga shraniš v meniju"}. Med posnetkom ga preslednica ali klik na sliko ustavi in nadaljuje.`,
  "Esc odpre meni z nastavitvami in temi navodili; igra takrat stoji. Celozaslonski način vklopiš v meniju ali v brskalniku s tipko F11.",
];

export const messages: Messages = {
  appName: "Telemark",
  version: (version: string) => `različica ${version}`,
  back: "Nazaj",

  screenBar: {
    hillOfDay: "Skakalnica dneva",
    record: "Rekord",
    jumper: "Skakalec",
    save: "Shranjevanje",
    onThisDevice: "Na tej napravi",
    notStored: "Nič se ne shrani",
    used: "Zasedeno",
    usedOf: (used: string, budget: string) => `${used} od ${budget}`,
    newHill: "Nova skakalnica",
    atTime: (time: string) => `ob${NBSP}${time}`,
    next: "Naslednja",
    winner: "Zmagovalec",
    version: "Različica",
    event: (n: number, of: number) => `${n} od ${of}`,
    starts: (name: string) => `začne ${name}`,
    nextEvent: (hill: string, n: number, of: number) => `${hill}, ${n} od ${of}`,
    state: "Stanje",
    offline: "brez interneta",
    replays: "Posnetkov",
  },
  fileNotRead: "Izbrane datoteke ni bilo mogoče prebrati. Lahko jo izbereš še enkrat.",
  nameLettersMissing: "Takšnih črk ali znakov igra nima: ime lahko napišeš v latinici.",
  hillLabel: (name: string, kPointM: number) => `${name} K${kPointM}`,
  fallbackHill: (number: number) => `Skakalnica ${number}`,
  townHills: ["Zakopane 1", "Zakopane 2", "Karpacz", "Wisła", "Szczyrk"],
  ownHills: {
    "own-3": "Vadbena",
    "own-14": "Zajčja",
    "own-15": "Jasa",
    "own-16": "Resje",
    "own-17": "Mrazna",
    "own-18": "Sončna",
    "own-19": "Večerna",
    "own-20": "Ledena",
    "own-21": "Fenska",
    "own-22": "Sokolja",
    "own-23": "Orlova",
    "own-24": "Jelova",
    "own-25": "Greben",
    "own-26": "Pečina",
    "own-27": "Gams",
    "own-28": "Prelaz",
    "own-29": "Smrekova",
    "own-30": "Vrh",
    "own-31": "Plaz",
    "own-32": "Vihar",
    "own-33": "Ledenik",
    "own-34": "Grom",
    "own-35": "Velikan",
  },

  format: { decimalSeparator: ",", dateLocale: "sl-SI" },
  punctuation: { list: ", ", notes: "; ", sentenceEnd: ".", sentenceGap: " ", parts: " · " },
  fileNames: { replay: "posnetek", replays: "posnetki", contest: "tekmovanje" },
  page: {
    loading: "Telemark: igra se nalaga. Če to sporočilo ne izgine,",
    reload: "znova naloži stran",
    oldBrowser:
      "Ta brskalnik je za igro Telemark prestar. Igra deluje v brskalnikih Chrome in Edge od različice 109, Firefox od 113 in Safari od 16.4: posodobi brskalnik ali odpri igro v drugem.",
    noScript: "Telemark potrebuje JavaScript, v tem brskalniku pa je izklopljen.",
  },

  pageTitle: {
    hills: "Izbira skakalnice",
    outfit: "Dres",
    howTo: "Kako skakati",
    install: "Igra kot aplikacija",
    about: "O igri",
    settings: "Nastavitve",
    replays: "Posnetki",
    more: "Več",
    privacy: "Zasebnost",
    competitionSetup: "Tekmovanje",
    competition: (hillLabel: string) => `Tekmovanje: ${hillLabel}`,
    cupStandings: "Svetovni pokal: skupni seštevek",
    cupEnd: "Svetovni pokal: končni rezultati",
    teamCupStandings: "Ekipni pokal: skupni seštevek",
    teamCupEnd: "Ekipni pokal: končni rezultati",
    jump: (hillLabel: string) => `Skok: ${hillLabel}`,
    withApp: (screen: string, app: string) => `${screen} · ${app}`,
  },

  disqualificationReasons: {
    timeout: "potekel čas za štart",
    earlyTakeoff: "prezgodnji odskok",
  },

  menu: {
    homage: { before: "Po zgledu igre ", original: "Deluxe Ski Jump 2", after: " (Mediamond, Jussi Koskela)" },
    navigation: "Glavni meni",
    training: "Trening",
    challenge: "Izziv dneva",
    multiplayer: "Več igralcev",
    replays: "Posnetki",
    outfit: "Dres",
    settings: "Nastavitve",
    howTo: "Kako skakati",
    install: "Igra kot aplikacija",
    about: "O igri",
    more: "Več",
    loadFiles: "Naloži datoteke DSJ2",
    quit: "Zapri igro",
    quitRefused: (mac: boolean) =>
      `Igra sama ne more zapreti tega za|vih|ka. Zapreš ga s~križ|cem ali s~tipkami ${mac ? "Cmd+W" : "Ctrl+W"}, iz ce|lo|za|slon|ske|ga načina pa iz|sto|piš ${mac ? "s~tipkami Ctrl+Cmd+F" : "s~tipko F11"}.`,
    originalCount: (count: number) => `Skakalnice iz DSJ2: ${count}. `,
    filesRemembered: (withExe: boolean, withDat: boolean) =>
      `Datoteke (${[withExe && "Dsj.exe", withDat && "Dsj.dat"].filter(Boolean).join(", ")}) so shranjene v tem brskalniku.`,
    filesNotRemembered: "Ta brskalnik jih ne dovoli shraniti: po zaprtju strani jih bo treba izbrati znova.",
    filesForgotten: "Shranjene datoteke DSJ2 so odstranjene iz igre.",
    filesNotForgotten:
      "Brskalnik ni odstranil shranjenih datotek DSJ2. Po ponovnem nalaganju igre je mogoče poskusiti znova.",
    forgetFiles: "Odstrani shranjene datoteke DSJ2 iz igre",
    notPersistent: "Brskalnik ne dovoli shranjevanja podatkov: rekordi bodo po zaprtju strani izginili.",
    replaysNotStored: "Posnetkov ni bilo mogoče shraniti: novi lahko po zaprtju strani izginejo.",
  },

  rooms: {
    loader: {
      waiting: "Nalagam sobe…",
      failed: "Sob ni bilo mogoče naložiti. Ob povezavi lahko poskusiš znova.",
    },
  },

  more: {
    filesHelp:
      "Skakalnice iz DSJ2 so v datoteki Dsj.exe iz tvoje kopije igre. Datoteke ostanejo v brskalniku, nič se ne pošilja.",
    homage:
      "Telemark se zgleduje po igri Deluxe Ski Jump 2. Jussi Koskela je ustvaril igro, v kateri je za občutek leta dovolj nekaj gibov z miško.",
    dsj2: "DSJ2",
    dsj2Site: "mediamond.fi",
    dsj2Label: "Deluxe Ski Jump 2, stran Mediamond, odpre se v brskalniku",
    sourceCode: "Izvorna koda",
    sourceCodeHost: "GitHub",
    sourceCodeLabel: "Izvorna koda na GitHubu, odpre se v brskalniku",
  },

  competition: {
    kinds: { individual: "Posamično", team: "Ekipno" },
    teams: "Ekipe",
    teamName: (number: number) => `Ekipa ${number}`,
    lastTeam: "Na tekmovanju mora nastopati vsaj ena ekipa.",
    teamControl: "Celotna ekipa",
    teamControls: { player: "igralci", cpu: "računalnik", mixed: "mešano" },
    memberControls: { player: "igralec", cpu: "računalnik" },
    country: "Država",
    noCountry: "brez",
    controlLabel: (who: string) => `Upravljanje: ${who}`,
    memberNameLabel: (who: string) => `Ime skakalca: ${who}`,
    defaultColours: "Privzete barve",
    defaultColoursOf: (team: string) => `Privzete barve: ${team}`,
    swatchOf: (who: string, part: string, colour: string) => `${who}, ${part}: ${colour}`,
    previewOf: (who: string) => `Predogled skakalca v izbranem dresu: ${who}`,
    teamWatchCpu: "Glej skoke računalnika",
    teamSummary: (count) => competitions(count),
    secondRound: "Druga serija",
    secondRounds: {
      fis: "najprej zadnja ekipa (FIS)",
      original: "kot v prvi seriji (DSJ2)",
    },
    hills: "Skakalnice",
    ownHills: "Lastne",
    originalHills: "Iz DSJ2",
    selectAllHills: "Izberi vse",
    clearHills: "Počisti",
    noHill: "Za tekmovanje je potrebna vsaj ena skakalnica.",
    doubleCup: "Dvojni pokal",
    doubleCupNote: (on: boolean) =>
      on
        ? "Na vsaki izbrani skakalnici bosta dve tekmi: najprej po vrsti na vseh, nato še enkrat v istem vrstnem redu."
        : "Na vsaki izbrani skakalnici bo ena tekma. Z vklopom Dvojnega pokala bosta dve, v istem vrstnem redu skakalnic.",
    summary: (count) => competitions(count),
    classification: "Skupni seštevek",
    toCupEnd: "Končni rezultati",
    cupTitle: "Svetovni pokal",
    teamCupTitle: "Ekipni pokal",
    cupAfter: (n: number, of: number) => `Po ${n}. tekmi od ${of}`,
    eventCount: (count: number) => competitions(count),
    cupNext: "Naslednja tekma",
    cupPoints: "Točke",
    cupLastPoints: "Zadnja",
    cupGained: (points: number) => (points === 0 ? "0" : `+${points}`),
    leader: "v vodstvu",
    repeat: "Ponovi tekmovanje",
    cupTableName: "Skupni seštevek pokala",
    teamCupTableName: "Ekipni seštevek",
    skippedPlaces: "izpuščena mesta",
    yourRow: "tvoja vrstica",
    wholeTable: "Cela tabela",
    less: "Manj",
    wholeStandings: "Celoten seštevek",
    placeNamed: (place: number) => `Mesto ${place}.`,
    teamJumps: "Skoki ekipe",
    podium: "Zmagovalni oder",
    podiumEntry: (place: number, name: string, points: number, wins: number) =>
      `${place}. mesto: ${name}, ${points} ${pointWord(points)}, ${wins} ${winWord(wins)}`,
    podiumWins: (wins: number) => `${wins} zm.`,
    cupPointsText: (points: number) => `${points} t.`,
    players: "Igralci",
    playerName: (number: number) => `Igralec ${number}`,
    cpus: "Tekmeci",
    levels: ["najšibkejši", "šibek", "srednji", "dober", "super", "naključno"],
    levelLabel: (name: string) => `Raven: ${name}`,
    takesPart: (name: string) => `${name} nastopa`,
    watchCpu: "Glej skoke tekmecev",
    disqualificationRule: "Diskvalifikacija",
    disqualificationRules: {
      original: "kazenske točke (DSJ2)",
      fis: "0 točk za serijo (FIS)",
    },
    rivalLanding: "Doskok tekmecev",
    rivalLandings: {
      original: "kot v DSJ2",
      improved: "izboljšan",
    },
    start: "Začni",
    nobody: "Na tekmovanju mora nastopati vsaj en skakalec.",
    boardTitle: "Tekma",
    round: (round: number) => `${round}. serija`,
    teamRound: (round: number) => `serija ${round}`,
    afterRoundShort: (round: number) => `Po ${round}. seriji`,
    afterRound: (round: number) => `Rezultati po ${round}. seriji`,
    finalTitle: "Končna razvrstitev",
    next: (name: string) => `Naprej: skače ${name}`,
    nextRound: "Naslednja serija",
    menu: "Meni",
    leaveJump: "Zapusti tekmovanje",

    abandonQuestion: "Zapustiti tekmovanje?",
    abandonLeave: "Zapusti",
    abandonEnd: "Končaj tekmovanje",
    abandonBack: "Nazaj k tekmovanju",
    keptLine: (parts: readonly string[]) => parts.join(" · "),
    keptCompetition: (n: number, of: number) => `tekma ${n} od ${of}`,
    keptStandings: (n: number, of: number) => `seštevek po ${n}. tekmi od ${of}`,
    keptOver: "končni rezultati",
    keptFinal: "končna razvrstitev",
    keptTeams: "ekipno",
    keptUnreadable: "v tej različici igre ga ni mogoče prebrati",
    originalHillsByNumber: (numbers: readonly number[]) =>
      `${plural(numbers.length, { one: "skakalnica", two: "skakalnici", other: "skakalnice" })} iz DSJ2 št. ${numbers.join(", ")}`,
    missingHills: (hills: string, originalOnly: boolean) =>
      `Manjkajo skakalnice tega tekmovanja: ${hills}. ${
        originalOnly
          ? "Skakalnice iz DSJ2 se pojavijo, ko na zaslonu »Več« naložiš datoteke DSJ2; shranjeno tekmovanje počaka."
          : "Lastnih skakalnic s tega seznama v tej različici igre ni, zato tega tekmovanja tu ni mogoče dokončati."
      }`,
    replaceQuestion: (kept) => `Shranjeno tekmovanje: ${kept}. Novo ga bo zamenjalo.`,
    replaceYes: "Začni novo",
    replaceNo: "Nazaj k shranjenemu",
    saveToFile: "Shrani v datoteko",
    fileTitle: "Tekmovanje iz igre Telemark",
    fileSaved: {
      shared: "Datoteka tekmovanja je bila deljena.",
      downloaded: "Datoteka tekmovanja je pripravljena: brskalnik jo shrani ali vpraša, kam naj jo shrani.",
      cancelled: "",
    },
    loadFromFile: "Naloži iz datoteke",
    fileRefused: {
      notContest: "To ni datoteka tekmovanja iz Telemarka.",
      newer: "To datoteko je shranila novejša različica igre.",
      damaged: "Datoteka tekmovanja je poškodovana ali nepopolna.",
    },
    startList: "Štartna lista",
    duringRound: (round: number) => `Rezultati med ${round}. serijo`,
    columns: {
      place: "Mesto",
      placeShort: "M.",
      startNumber: "Štartna številka",
      startNumberShort: "Št.",
      name: "Skakalec",
      team: "Ekipa",
      jump: (round: number) => `Skok ${round}`,
      jumper: "Skakalec",
      loss: "Zaostanek",
      distance: "Razdalja",
      jumps: "Dolžine (m)",
      series: (round: number) => `Serija ${round}`,
      rounds: "Seriji 1 in 2",
      wins: "Zmage",
    },
    cupTieRule:
      "Pri enakem številu točk je višje skakalec z več zmagami, nato z več drugimi in nadaljnjimi mesti; pri popolni izenačenosti odloča žreb.",
    teamCupTieRule:
      "Pri enakem številu točk je višje ekipa z več zmagami, nato z več drugimi in nadaljnjimi mesti; pri popolni izenačenosti odloča žreb.",
    distance: (distance: string) => `${distance} m`,
    pointsUnit: "točke",
    fell: "padec",
    disqualifiedShort: "diskv.",
    disqualified: "diskvalifikacija",
    place: (place: number) => `${place}.`,
    startNumberSpoken: (n: number) => `štartna številka ${n}`,
    noJump: "-",
    nextJumper: "zdaj skače",
    nextJumperShort: "skače",
    hillRecord: (distance: string, holder: string | undefined) =>
      `Rekord: ${distance} m${holder === undefined ? "" : `, ${holder}`}`,
    noHillRecord: "Rekord: -",
    nextWithPlace: (name: string, place: number) => `Naprej: skače ${name} (${place}.)`,
    hudName: (name: string, round: number) => `${name.toUpperCase()} · ${round}. SER.`,
    skip: "Preskoči",
    skipKey: " (Enter)",
    soloSubtitle: "Novi svetovni pokal",
    teamSubtitle: "Novi ekipni pokal",
    soloNote: "Tekmovanje na vsaki izbrani skakalnici. Tekmece vodi računalnik.",
    teamNote: "Tekmovanje na vsaki izbrani skakalnici.",
    rules: "Pravila",
    remainingHills: "Druge skakalnice",
    remainingRivals: "Drugi tekmeci",
    rivalTitle: "Tekmec",
    teamTitle: "Ekipa",
    personName: "Ime",
    teamNameField: "Ime ekipe",
    done: "Končano",
    changeOutfit: "Zamenjaj obleko",
    resume: "Nadaljuj",
    newCompetition: "Novo tekmovanje",
    newCompetitionNote: "shranjeno izgine šele ob startu",
    replaceTitle: "Začeti novo tekmovanje?",
    replaceDelete: (saved) => `shranjeno tekmovanje (${saved}) bo izbrisano`,
    levelTitle: "Raven",
    members: "Skakalci",
    colours: "Barve",
    teamOpenNote: "Izbira ekipe odpre ime, skakalce in barve.",
    abandonLeaveNote: "tekmovanje se shrani",
    abandonEndNote: "shranjeno se izbriše",
  },

  size: {
    kb: (amount: string) => `${amount}${NBSP}KB`,
    mb: (amount: string) => `${amount}${NBSP}MB`,
  },

  nowPlaying: {
    training: (hillLabel: string) => `Trening: ${hillLabel}`,
    challenge: (hillLabel: string) => `Izziv dneva: ${hillLabel}`,
  },

  challenge: {
    title: "Izziv dneva",
    intro: "Ena skakalnica in isti veter za vse. V tabelo šteje najboljši poskus, poskus pa šteje šele po odskoku.",
    today: "Danes",
    dayHeading: (day: string, hillLabel: string) => `${day}: ${hillLabel}`,
    calendar: "Koledar",
    firstDay: "Prvi",
    previousDay: "Prejšnji",
    nextDay: "Naslednji",
    dayPast: "Ta dan je že končan. Ogledaš si lahko tabelo in skoke.",
    noAttempts: "Današnji poskusi so porabljeni.",
    name: "Ime v tabeli",
    nameMissing: "Za skok je potrebno ime za tabelo.",
    badName: "To ime ne more v tabelo: potrebno je drugo.",
    changeName: "Spremeni ime",
    nameChanged: "Ime v tabeli je spremenjeno.",
    jump: "Skoči",
    asking: "Sprašujem strežnik…",
    loading: "Nalagam tabelo…",
    retry: "Poskusi znova",
    errors: {
      offline: "Ni povezave s strežnikom. Preostala igra deluje brez omrežja.",
      tooMany: "Preveč zahtev v kratkem času: čez trenutek lahko poskusiš znova.",

      failed: "Strežnik ni odgovoril pravilno. Čez trenutek lahko poskusiš znova.",
      otherRevision: "Ta različica igre je starejša od izziva. Izziv bo na voljo po posodobitvi igre.",
      dayFull: "Strežnik danes ne sprejema več novih poskusov.",
      dayOver: "Tisti dan se je končal: spodaj je nova skakalnica.",
    },
    tableName: "Tabela",
    placeName: (place: number, name: string) => `${place}. ${name}`,
    points: (points: string) => `${points}${NBSP}t.`,
    empty: "Tabela je še prazna.",
    watch: "Oglej si",
    watchJump: (name: string) => `Oglej si skok: ${name}`,
    keeps: (days: number) =>
      `Strežnik še ${dayCount(days)} po dnevu skoka hrani ime, skok z~rezultatom, čas njegovega začetka in pošiljanja ter kodo, ustvarjeno na tej napravi. Ime in rezultat v~tabeli vidijo vsi, pri ponovljenem imenu tudi tri znake, narejene iz kode, po koncu dneva pa si lahko vsak ogleda skok. Čez dan strežnik pri kodi šteje porabljene poskuse. Ne sprašuje po e-pošti ali geslu.`,
    forget: "Izbriši moje rezultate",
    confirmForget: "Res izbrisati tvoje rezultate?",
    confirmForgetNote: "Izbrisani bodo, ko še enkrat izbereš »Res izbrisati tvoje rezultate?«.",
    forgetting: "Brišem…",
    forgotten: "Rezultati so izbrisani. Danes porabljeni poskusi ostanejo porabljeni.",
    forgetFailed: "Vseh rezultatov ni bilo mogoče izbrisati: poskusiš lahko znova.",
    yourJump: (result: string) => `Tvoj skok: ${result}`,
    place: (place: number) => `Mesto v tabeli: ${place}.`,
    sending: "Pošiljam skok…",
    waiting: {
      kept: (minutes: number) =>
        `Skok čaka na pošiljanje. Strežnik ga sprejema ${minuteCount(minutes)} od začetka poskusa.`,
    },
    resend: "Pošlji znova",
    pendingFirst: "Najprej mora prispeti prejšnji skok.",
    lapsed:
      "Skok se ni začel: čakanje na klopi je trajalo tako dolgo, da ga strežnik ne bi več sprejel. Poskus ni porabljen.",
    dropped: {
      expired: (minutes: number) =>
        `Skoka ni bilo mogoče shraniti: od začetka poskusa je minilo več kot ${minuteCount(minutes)}.`,
      alreadySent: "Ta poskus že ima shranjen skok.",
      otherRevision: "Skoka ni bilo mogoče shraniti: izhaja iz druge različice igre kot trenutni izziv.",
      badName: "Skoka ni bilo mogoče shraniti: to ime ne more v tabelo.",
      other: "Strežnik skoka ni sprejel.",
    },
    backToChallenge: "Nazaj na izziv dneva",
    leave: {
      free: "Izhod pred odskokom ne porabi poskusa.",
      used: "Poskus je porabljen: če greš ven, bo ta skok izgubljen.",
      scored: "Rezultat skoka šteje.",
    },
    todayButton: "Danes",
    attemptOf: (number: number, all: number) => `poskus ${number} od ${all}`,
    bestJump: "Najboljši skok",
    attemptsTitle: "Poskusi",
    attemptColumn: "Poskus",
    attemptBest: (number: number) => `${number} naj\u00adboljši`,
    resultNote: (day: string, left: number) =>
      left === 0 ? `${day}, današnji poskusi so porabljeni` : `${day}, preostali poskusi: ${left}`,
    resultPlace: (place: number) => `${place}. mesto`,
    copyResult: "Kopiraj rezultat",
    resultCopied: "Rezultat je kopiran.",
    copyFailed: "Rezultata ni bilo mogoče kopirati: lahko poskusiš znova.",
    offlineTitle: "Ni povezave",
    offlineNote: "Preostanek igre deluje brez omrežja.",
    watchAfter: (minutes: number) => `Skoke tega dne si je mogoče ogledati ${minuteCount(minutes)} po koncu dneva.`,
    tableOfDay: "Tabela dneva",
    jumperColumn: "Skakalec",
    distanceColumn: "Razdalja",
    replay: "Posnetek",
    keptData: "Tvoji podatki",
    beganOn: (day: string) => `Izziv se je začel ${day}: prejšnjih dni ni.`,
    tableCount: (count: number) =>
      `Tabela, ${count} ${plural(count, { one: "skakalec", two: "skakalca", few: "skakalci", other: "skakalcev" })}`,
    myPlace: "Moje mesto",
    fromTop: "Od začetka",
  },

  replays: {
    title: "Posnetki",
    load: "Naloži posnetke",
    needsGame:
      "Po|snet|ki iz DSJ2 po|tre|bu|je|jo ska|kal|ni|ce iz DSJ2, te pa se po|ja|vi|jo, ko na zaslonu »Več« naložiš datoteke DSJ2.",
    notReplay: "To ni datoteka posnetka DSJ2 (.rpl).",
    damaged: "Datoteka posnetka je po|ško|do|va|na: kon|trol|na vsota se ne ujema.",
    badValues: "Posnetek ima na|pač|ne podatke in ga ni mogoče pred|va|ja|ti.",
    noHill: (hillNumber: number) => `Naloženi Dsj.exe nima ska|kal|ni|ce št. ${hillNumber}, s~katere je ta posnetek.`,
    groups: { record: "Rekordi skakalnic", kept: "Shranjeni", recent: "Zadnji skoki", loaded: "Naloženi" },
    empty: "Tu še ni ničesar",
    row: (distance: string, points: string, date: string, size: string) =>
      `${distance} · ${points}${NBSP}t. · ${date} · ${size}`,
    when: (day: string, time: string) => `${day}${NBSP}${time}`,
    distance: (metres: string, fell: boolean) => (fell ? `${metres}${NBSP}m (padec)` : `${metres}${NBSP}m`),
    watch: "Oglej si",
    keep: "Shrani",
    remove: "Izbriši",
    removeOldest: "Izbriši najstarejše",
    removeOldestCount: "Koliko najstarejših izbrisati (rekordi ostanejo)",
    removed: (count: number) => `Iz|bri|sa|ni posnetki: ${count}.`,
    keptFull: "Prostor za shranjene posnetke (100) je poln. Za nove je dovolj iz|bri|sa|ti starejše.",
    loadedFull: "Prostor za naložene posnetke (100) je poln. Za nove je dovolj iz|bri|sa|ti starejše.",
    alreadyKept: "Ta skok je že shranjen.",
    keptDone: "Shra|nje|no.",
    cleanedAway: "Ni shra|nje|no. Pravilo za bri|sa|nje posnetkov v~na|sta|vi|tvah bi ga takoj iz|bri|sa|lo.",
    olderRemoved: (count: number) =>
      `Pravilo za bri|sa|nje posnetkov v~na|sta|vi|tvah je iz|bri|sa|lo starejše posnetke: ${count}.`,
    notReady: "Posnetki se še nalagajo; čez trenutek lahko poskusiš znova.",
    select: (replay: string) => `Izberi: ${replay}`,
    rowAction: (action: string, replay: string) => `${action}: ${replay}`,
    foldedSelected: (count: number) => `Izbrani: ${count}`,
    selectAll: "Izberi vse",
    selectNone: "Počisti izbiro",
    exportSelected: "Izvozi",
    exportTitle: "Posnetki iz igre Telemark",
    exported: {
      shared: "Datoteka s~posnetki je bila deljena.",
      downloaded: "Datoteka s~posnetki je pri|prav|lje|na: br|skal|nik jo shrani ali vpraša, kam naj jo shrani.",
      cancelled: "",
    },
    imported: (added: number, already: number) =>
      already === 0 ? `Na|lo|že|ni posnetki: ${added}.` : `Na|lo|že|ni posnetki: ${added}; že shra|nje|ni: ${already}.`,
    importUnreadable: (count: number) => `Posnetki, ki jih ni bilo mogoče prebrati: ${count}.`,
    importSkipped: (count: number) => `Pre|sko|če|ne datoteke, ki niso posnetki: ${count}.`,
    importUnplaceable: (count: number, reasons: readonly string[]) =>
      `Nedodani posnetki iz DSJ2: ${count}. ${reasons.join(" ")}`,
    importCleanedAway: (count: number) =>
      `Pre|sko|če|ni, ker bi jih pravilo za bri|sa|nje posnetkov v~na|sta|vi|tvah takoj iz|bri|sa|lo: ${count}.`,
    importUntrue: (count: number) =>
      `Pre|sko|če|ni, ker se ne ujemajo z~re|zul|ta|tom, zapisanim v~datoteki: ${count}.`,
    notReplayFile: "To ni datoteka posnetka DSJ2 (.rpl) niti datoteka posnetkov te igre.",
    onlyForVisit: "Ta brskalnik ne dovoli trajnega shranjevanja posnetkov: po zaprtju strani bodo izginili.",
    budgetFull: "Posnetki zasedajo že ves pred|vi|de|ni prostor. Za nove je dovolj iz|bri|sa|ti starejše.",
    notTrue: "Ta posnetek se ne ujema s~to raz|li|či|co igre ali je po|ško|do|van, zato si ga ni mogoče ogledati.",
    hillMissing:
      "Ska|kal|ni|ce tega posnetka v~igri ni: ska|kal|ni|ce iz DSJ2 se po|ja|vi|jo, ko na zaslonu »Več« naložiš datoteke DSJ2.",
    hillRetired:
      "Ta skok je bil opravljen na prejšnji obliki te ska|kal|ni|ce, ki ni več v~igri, zato si posnetka ni mogoče ogledati. Lahko ga iz|bri|šeš.",
    retiredHill: (hillLabel: string) => `${hillLabel} (nekdanja oblika)`,
    rplExport: "Izvozi .rpl",
    rplTitle: "Posnetek za DSJ2",
    rplApproximate:
      "V~DSJ2 da ta skok enak re|zul|tat, gibi skakalca (na primer po padcu) pa so lahko nekoliko drugačni.",
    rplCheckingMany: (done: number, all: number) => `Pre|ver|jam skoke za datoteke DSJ2: ${done} od ${all}…`,
    rplExportedMany: (
      files: number,
      outcome: "shared" | "downloaded",
      counts: { approximate: number; unfit: number; ownHills: number },
    ) =>
      [
        `${outcome === "shared" ? "Datoteke .rpl, dane v~skupno rabo" : "Pri|prav|lje|ne datoteke .rpl"}: ${files}${files > 1 ? " (v~arhivu .zip)" : ""}.${outcome === "shared" ? "" : " Br|skal|nik jih shrani ali vpraša, kam naj jih shrani."}`,
        counts.approximate > 0
          ? `Z~majhno razliko v~gibih skakalca, z~enakim re|zul|ta|tom: ${counts.approximate}.`
          : "",
        counts.unfit > 0 ? `Teh ni bilo mogoče shraniti: ${counts.unfit}.` : "",
        counts.ownHills > 0 ? `Pre|sko|če|ni, ker so z~lastnih ska|kal|nic: ${counts.ownHills}.` : "",
        "V~DSJ2 jih odpreš, ko so v~mapi igre.",
      ]
        .filter((part) => part !== "")
        .join(" "),
    rplNoneFit: (unfit: number, ownHills: number) =>
      [
        "Nobenega od izbranih skokov ni mogoče shraniti kot .rpl.",
        unfit > 0 ? `Ne gredo v~datoteko DSJ2: ${unfit}.` : "",
        ownHills > 0 ? `Z~lastnih ska|kal|nic, ki jih DSJ2 ne pozna: ${ownHills}.` : "",
      ]
        .filter((part) => part !== "")
        .join(" "),
    keepForGood: "Shrani trajno",
    rplExported: {
      shared: "Datoteka .rpl je bila deljena. V~DSJ2 jo odpreš, ko je v~mapi igre.",
      downloaded:
        "Datoteka .rpl je pri|prav|lje|na: br|skal|nik jo shrani ali vpraša, kam naj jo shrani. V~DSJ2 jo odpreš, ko je v~mapi igre.",
      cancelled: "",
    },
    rplUnfit:
      "Tega skoka ni mogoče shraniti kot .rpl: v~datoteko DSJ2 ne gredo vsi pritiski, na katere se je skok odzval (na primer odskok samo z~desnim gumbom ali dva ločena pritiska pri od|sko|ku).",
    rplUnfitMotion:
      "Tega skoka ni mogoče shraniti kot .rpl. V~datoteko DSJ2 gre pri|bliž|no 15 s na|gi|ba|nja (z~miško, prstom ali nagibom), v~tem skoku pa je trajalo dlje, na primer po padcu.",
    rplUnfitDiffers: "Tega skoka ni mogoče shraniti kot .rpl: datoteka DSJ2 bi pred|va|ja|la drugačen skok.",
    emptyNote: "Rekord skakalnice se shrani sam. Drug skok lahko shraniš po doskoku.",
    tidy: "Pospravljanje",
    deleteTitle: (count: number, records: boolean) =>
      `Izbrisati ${count} ${replayObject(count)}${records ? ` ${recordWord(count)}` : ""}?`,
    deleteNote: "Posnetki teh skokov bodo izginili. Ni jih mogoče vrniti.",
    toDelete: "Za izbris",
    leave: "Pusti",
    oldestSummary: (count: number) => `${count} ${replayName(count)}, brez rekordov`,
    noSpaceTitle: "Ni več prostora",
    noSpaceNote: (used: string, budget: string) =>
      `Posnetki zasedajo ${used} od ${budget}. Ta skok ni shranjen. Izbriši starejše posnetke ali jih shrani v datoteko.`,
    dontSave: "Ne shrani",
    listTitle: "Seznam",
  },

  gameFiles: {
    datOnly: "Dsj.dat je naložen. Skakalnice so v Dsj.exe: dovolj je, da izbereš še to datoteko.",
    noExe: "Med izbranimi datotekami ni datoteke Dsj.exe.",
    loaded: (count: number) => `Naložene skakalnice: ${count}.`,
    loadedWithNames: (count: number) => `Naložene skakalnice: ${count}.`,
    loadedWithoutDat: (count: number) => `Naložene skakalnice: ${count}. Izbrani Dsj.dat ni bil uporabljen.`,
    unreadable: "Datotek ni bilo mogoče prebrati: to niso datoteke DSJ2 različice 2.10P ali pa so poškodovane.",
  },

  hills: {
    title: "Izberi skakalnico za trening",
    own: "Lastne skakalnice",
    original: "Skakalnice iz DSJ2",
    kPoint: (kPointM: number) => `K${kPointM}`,
    recordWord: "rekord",
    recordShort: "R.",
    watchRecord: "Posnetek",
    watchRecordLabel: (hillLabel: string) => `Posnetek rekorda: ${hillLabel}`,
    choose: "Izberi skakalnico",
    columnHill: "Skakalnica",
    kPointLabel: "Točka K",
    noRecord: "Še ni rekorda",
    recordReplay: "Posnetek rekorda",
    previous: "Prejšnja",
    next: "Naslednja",
    pages: "Strani skakalnic",
    selected: "Izbrana skakalnica",
  },

  flags: {
    unknownCountry: "Neznana država",
    // oxfmt-ignore
    countryName: {
      AT: "Avstrija", AU: "Avstralija", BE: "Belgija", BY: "Belorusija", CA: "Kanada", CH: "Švica", CN: "Kitajska",
      CZ: "Češka", DE: "Nemčija", DK: "Danska", EE: "Estonija", ENG: "Anglija", FI: "Finska", FR: "Francija",
      GB: "Velika Britanija", HU: "Madžarska", IE: "Irska", IS: "Islandija", IT: "Italija", JP: "Japonska",
      KR: "Koreja", KZ: "Kazahstan", LT: "Litva", LV: "Latvija", NL: "Nizozemska", NO: "Norveška", PL: "Poljska",
      RU: "Rusija", SE: "Švedska", SI: "Slovenija", SK: "Slovaška", UA: "Ukrajina", US: "ZDA",
    },
  },

  settings: {
    title: "Nastavitve",
    sections: {
      steering: "Upravljanje",
      picture: "Slika",
      sound: "Zvok",
      results: "Rezultati",
      replays: "Posnetki",
      game: "Igra",
    },
    labels: {
      sensitivity: "Občutljivost",
      hints: "Namigi",
      shortcuts: (keys: readonly string[]) => `Tipke ${keys.join(", ")}`,
      soundSet: "Nabor",
      precision: "Natančnost skoka",
      points: "Točke za daljavo",
      recent: "Zadnji skoki",
      maxAge: "Briši po",
      maxSize: "Omejitev prostora",
      visits: "Štej obiske",
      daysUnit: "dneh",
    },
    never: "nikoli",
    language: "Jezik",
    languageAuto: "iz brskalnika",
    languageFailed: "Tega jezika ni bilo mogoče prenesti. S povezavo pomaga ponovno nalaganje strani.",
    signFont: "Pisava znakov",
    signFontName: { pixel: "pikselna", system: "iz naprave" },
    leanTilt: "Nagibanje: telefon",
    leanFinger: "Nagibanje: prst",
    touchAreaZones: "Dotik: dve polji",
    touchAreaScreen: "Dotik: cel zaslon",
    sensitivityGroup: "Občutljivost upravljanja",
    sensitivityDown: "Manjša občutljivost",
    sensitivityUp: "Večja občutljivost",
    replays: {
      recent: (count: number) => (count === 0 ? "Shranjuj zadnje skoke: izkl." : `Shranjuj zadnje skoke: ${count}`),
      recordsStay:
        "Obe pravili brišeta shranjene in naložene posnetke ter zadnje skoke; starost se šteje od dneva skoka. Rekordov skakalnic ne brišeta.",
      sliderOn: "Drsnik posnetka: vkl.",
      sliderOff: "Drsnik posnetka: izkl.",
      sliderNote: "Z drsnikom pod sliko posnetka se premakneš na poljuben trenutek.",
      ghostOn: "Duh rekorda: vkl.",
      ghostOff: "Duh rekorda: izkl.",
      ghostNote:
        "Na treningu ob tvojem skakalcu skače polprosojen duh, ki ponavlja rekord skakalnice, shranjen na tej napravi.",
    },
    sensitivity: "Občutljivost ",
    scenery: "Čas dneva",
    sceneryName: { varied: "spremenljiv", day: "dan", dusk: "mrak", night: "noč" },
    weather: "Vreme",
    weatherName: {
      varied: "spremenljivo",
      clear: "brez padavin",
      snow: "sneg",
      fog: "megla",
      snowFog: "sneg in megla",
    },
    soundOn: "Zvok: vkl.",
    soundOff: "Zvok: izkl.",
    soundSetName: { own: "novi", original: "izvirni" },
    originalNeedsDat: (loadButton: string) =>
      `Izvirni zvoki so v datoteki Dsj.dat, ki jo naložiš na zaslonu »Več« (»${loadButton}«). Brez nje igrajo novi.`,
    originalDatIncomplete: "Naloženi Dsj.dat nima vseh izvirnih zvokov. Brez njih igrajo novi.",
    ownVolumeGroup: "Glasnost novih zvokov",
    originalVolumeGroup: "Glasnost izvirnih zvokov",
    volumeDown: "Tišje",
    volumeUp: "Glasneje",
    volume: (volume: number) => `Glasnost ${volume}%`,
    volumeTest: "Preizkusi glasnost",
    originalImprovedOn: "Izboljšave izvirnih zvokov: vkl.",
    originalImprovedOff: "Izboljšave izvirnih zvokov: izkl.",
    originalImprovedNote:
      "Sliši se utripanje zelene luči pri klopi, padci pa so glasnejši in slišni od trka ob tla. Šum vožnje in leta je čistejši. Ko so izboljšave izklopljene, igra zveni kot DSJ2.",
    hintsOn: "Namigi na skakalnici: vkl.",
    hintsOff: "Namigi na skakalnici: izkl.",
    shortcuts: (keys: readonly string[], on: boolean) =>
      `Tipke ${keys.slice(0, -1).join(", ")} in ${keys.at(-1) ?? ""} med skokom: ${on ? "vkl." : "izkl."}`,
    fullscreenOn: "Celozaslonski način: vkl.",
    fullscreenOff: "Celozaslonski način: izkl.",
    vibrationOn: "Vibriranje: vkl.",
    vibrationOff: "Vibriranje: izkl.",
    distancePrecisionName: { cm: "0,01 m", half: "0,5 m, kot v DSJ2" },
    halfMetresNote:
      "Primer: skok, dolg 100,37 m. Pri 0,01 m vrstica skoka in preglednica tekmovanja kažeta 100,37 m, pri 0,5 m pa 100,0 m. Rekordi in seznam posnetkov vedno navajajo centimetre.",
    pointsRuleName: { centimetre: "na 1 cm", dsj2: "na 0,5 m, kot v DSJ2" },
    pointsRuleNote:
      "Primer: skok, dolg 100,37 m, na skakalnici K90. Pri štetju na 1 cm dolžina prinese 80,74 točke, na 0,5 m, kot v DSJ2, pa 80,0 točke. Začeto tekmovanje se do konca šteje tako, kot se je začelo.",
    countVisitsOn: "Štej moje obiske: vkl.",
    countVisitsOff: "Štej moje obiske: izkl.",
    countVisitsNote: "Sprememba velja od naslednjega nalaganja igre. Podrobnosti: »Zasebnost« na zaslonu »Več«.",
    reportsOn: "Pošiljaj poročila o napakah: vkl.",
    reportsOff: "Pošiljaj poročila o napakah: izkl.",
    reportsNote:
      "Ko je vključeno, igra pošilja Sentryju kratka poročila o napakah. Sprememba velja takoj. Podrobnosti: »Zasebnost« na zaslonu »Več«.",
    tiltRefused: "Ni dovoljenja za senzor gibanja: skakalca nagibaš s prstom.",
    browserFullscreen: "Ta celozaslonski način je vklopil brskalnik. Izklopiš ga s tipko F11.",
  },

  outfit: {
    title: "Dres",
    colourOf: (part: string) => `Barva: ${part}`,
    savedNote: "Sprememba se shrani takoj.",
    part: { pants: "Hlače", sleeves: "Rokavi", gloves: "Rokavice", helmet: "Čelada", skis: "Smuči" },
    swatch: [
      "črna",
      "siva",
      "olivna",
      "oranžna",
      "rjava",
      "rdeča",
      "karminasta",
      "škrlatna",
      "vijolična",
      "modra",
      "morska",
      "zelena",
    ],
    preview: "Predogled skakalca v izbranem dresu",
  },

  consent: {
    label: "Tvoje odločitve o podatkih",
    summary: "Vsako od teh se zgodi šele, ko rečeš da. Če rečeš ne, igra deluje enako.",
    underAge: "Če še nimaš 16 let, odloča eden od staršev ali skrbnik.",
    details: "Kaj se pošlje, komu in za koliko časa",
    reports: {
      question: "Pošiljati poročila o~napakah?",
      summary: "Ko gre kaj narobe, podjetje Sentry dobi kratek opis napake, brez shranjenih iger, imen in datotek.",
    },
    visits: {
      question: "Šteti tvoje obiske?",
      summary:
        "Skript podjetja Cloudflare pošlje naslov strani, čase nalaganja ter ime brskalnika in sistema. Tako se vidi, koliko ljudi igra.",
    },
    yes: "Da",
    no: "Ne",
  },

  about: {
    title: "O igri",
    sections: [
      {
        title: "Kaj je Telemark",
        text: "Telemark je brskalniška igra smučarskih skokov. Fizika skoka zvesto posnema Deluxe Ski Jump 2 (različica 2.10P za DOS, 2001): nastala je z~analizo izvirne igre in je z~njo preverjena sličico za sličico. Grafika, vmesnik in zvok so narejeni na novo, v~duhu izvirnika.",
      },
      {
        title: "Zahvala",
        text: "Te igre brez Deluxe Ski Jumpa ne bi bilo. Jussi Koskela je ustvaril igro, v~kateri je dovolj nekaj gibov miške, da začutiš let, za vsak meter pa se je treba boriti. Na njegovih skakalnicah je zrasla generacija igralcev, tudi na Poljskem. Hvala.",
      },
      {
        title: "Deluxe Ski Jump 2",
        text: `Igra: Jussi Koskela (Mediamond). Fotografije: Kalevi Koskela. Poljski prevod različice 2.10P: Piotr »V-${WORD_JOINER}car« Wikarek.`,
      },
      {
        title: "Telemark",
        text: "Maciej Budzyński. Koda pod licenco GPL-3.0-or-later; pisavi Silkscreen in Fusion Pixel pod licenco SIL Open Font License 1.1.",
      },
      {
        title: "Neodvisen projekt",
        text: "Telemark je neodvisen projekt, ki ni povezan z~avtorji ali založniki igre Deluxe Ski Jump. Datoteke DSJ2 niso del Telemarka: skakalnice iz DSJ2 igra prebere iz igralčeve lastne kopije.",
      },
    ],
    privacy: {
      title: "Zasebnost",
      paragraphs: [
        "Za tu opisane podatke je odgovoren Maciej Budzyński (upravljavec). Z~vsakim vprašanjem ali zahtevo piši na visvaya@disroot.org.",
        "Nastavitve, rekordi, posnetki in datoteke DSJ2 ostanejo v~brskalniku in se nikamor ne pošiljajo. Tam se shranijo tudi tvoji odgovori o~poročilih o~napakah in štetju obiskov, z~datumom in različico tega besedila.",
        "Poročila o~napakah in štetje obiskov obstajajo samo v~igri, objavljeni na spletu, in samo potem, ko za vsako od njih rečeš da. Pravna podlaga je ta privolitev (člen 6(1)(a) Splošne uredbe o~varstvu podatkov). Ni ti je treba dati: brez nje igra deluje enako. Če še nimaš 16 let, odloča eden od staršev ali skrbnik.",
        "Poročilo o~napaki pomaga najti in odpraviti napako. Vsebuje napako in mesto v~kodi, kjer se je zgodila, različico igre, ime in različico brskalnika in sistema, odprti zaslon in čas. Ne vsebuje shranjenih iger, nastavitev, imen, posnetkov ali datotek, nobenih piškotkov in nobenega zapisa tega, kar počneš. Igra vanj ne doda naslova IP in Sentry prosi, naj ga ne vzame iz povezave; kot vsak strežnik pa Sentry vidi, s~katerega naslova poročilo prihaja.",
        "Poročila prejme Sentry: Functional Software, Inc., 45 Fremont Street, San Francisco, ZDA, ki jih obdeluje po naročilu upravljavca. Hranijo se v~Evropski uniji (Frankfurt, Nemčija) 30 dni. Sentry in njegovi podobdelovalci jih lahko obdelujejo tudi v~ZDA; pri tem se opirajo na okvir za varstvo zasebnosti podatkov EU-ZDA, kjer ta ne velja, pa na standardne pogodbene klavzule Evropske komisije. Pogodba o~obdelavi podatkov: https://sentry.io/legal/dpa/",
        "Obiske šteje Cloudflare Web Analytics, da se vidi, koliko ljudi igra. Ob vsakem nalaganju igre skript podjetja Cloudflare v~brskalniku prebere naslov strani in strani, s~katere si prišel (brez dela za vprašajem), čase nalaganja ter ime in različico brskalnika in sistema ter jih pošlje podjetju Cloudflare, Inc. v~ZDA; Cloudflare državo določi po naslovu IP. Skript na napravi ne shrani ničesar, Cloudflare pa navaja, da obiskovalcev ne spremlja med spletnimi mesti. Vsi podatki se hranijo 7 dni, njihov vzorec pa do šest mesecev. Cloudflare jih lahko obdeluje zunaj Evropskega gospodarskega prostora na podlagi okvira za varstvo zasebnosti podatkov ali standardnih pogodbenih klavzul: https://www.cloudflare.com/cloudflare-customer-dpa/",
        "Privolitev lahko kadar koli prekličeš v~nastavitvah. Poročila se nehajo pošiljati takoj, obiski pa se ne štejejo od naslednjega nalaganja igre; kar je bilo poslano prej, ostane zakonito. Zahtevaš lahko dostop do svojih podatkov, njihov popravek ali izbris, omejitev obdelave ali kopijo za prenos drugam. Poročilo nikogar ne imenuje, zato za iskanje svojega povej, kdaj približno se je napaka zgodila in kakšna je bila. Pritožiš se lahko predsedniku poljskega urada za varstvo osebnih podatkov: Prezes Urzędu Ochrony Danych Osobowych, ul. Stanisława Moniuszki 1A, 00-014 Warszawa (uodo.gov.pl). O~tebi se nič ne odloča samodejno in profiliranja ni.",
        "Izziv dneva hrani na strežniku ime v~tabeli, skok z~rezultatom, čas njegovega začetka in pošiljanja ter kodo, ustvarjeno na napravi, še 30 dni po dnevu skoka; z~»Izbriši moje rezultate« na zaslonu izziva jih odstraniš prej. Ime in rezultat v~tabeli vidijo vsi, pri ponovljenem imenu tudi tri znake, narejene iz kode, po koncu dneva pa si lahko vsak ogleda skok. Čez dan strežnik pri kodi šteje porabljene poskuse. Omrežni naslov služi le omejevanju števila zahtev in se ne shrani. Strežnik ne sprašuje po e-pošti ali geslu.",
      ],
    },
  },

  install: {
    title: "Igra kot aplikacija",
    intro: "Telemark lahko dodaš na začetni zaslon telefona ali namestiš v računalnik.",
    steps: [
      {
        title: "iPhone in iPad",
        text: "Odpri igro v Safariju, tapni gumb za deljenje (kvadrat s puščico navzgor), izberi možnost za dodajanje na začetni zaslon in potrdi.",
      },
      {
        title: "Android",
        text: "V Chromu odpri meni (tri pike), izberi možnost za dodajanje na začetni zaslon ali namestitev in potrdi z »Namesti«.",
      },
      {
        title: "Računalnik: Chrome",
        text: "Klikni ikono za namestitev v naslovni vrstici ali odpri meni brskalnika, izberi »Predvajanje, shranjevanje in deljenje« in nato »Namesti stran kot aplikacijo …«.",
      },
      {
        title: "Računalnik: Edge",
        text: "Odpri »Nastavitve in še več«, izberi »Več orodij«, nato »Aplikacije« in možnost za namestitev tega spletnega mesta kot aplikacije.",
      },
      {
        title: "Računalnik: Brave",
        text: "Klikni ikono za namestitev v naslovni vrstici.",
      },
      {
        title: "Računalnik: Firefox (Windows: od različice 143, izdaja iz trgovine Microsoft Store od 150)",
        text: "Klikni ikono spletnih aplikacij v naslovni vrstici in dodaj igro v opravilno vrstico.",
      },
      {
        title: "Računalnik: Safari (Mac, od macOS 14)",
        text: "V meniju za datoteke izberi možnost za dodajanje v Dock.",
      },
      {
        title: "Računalnik: drugi brskalniki",
        text: "Vsi računalniški brskalniki ne omogočajo namestitve strani: Opera je na primer ne omogoča. Igra deluje tudi v navadnem zavihku, brez namestitve.",
      },
      {
        title: "Po namestitvi",
        text: "Igra se zažene s svojo ikono, brez naslovne vrstice, in deluje brez interneta. Prvič potrebuje povezavo, da se prenese v celoti.",
      },
    ],
    storageTitle: "Prostor na napravi",
    storageUsed: (size: string) =>
      `Igra skupaj z rekordi, posnetki in naloženimi datotekami zdaj zaseda približno ${size} (po podatkih brskalnika).`,
    storageUnknown: "Ta brskalnik ne sporoča, koliko prostora zaseda igra.",
    storageChecking: "Preverjam…",
    removalTitle: "Odstranitev igre",
    removal: [
      {
        title: "iPhone in iPad",
        text: "Pridrži ikono igre na začetnem zaslonu in jo izbriši.",
      },
      {
        title: "Android",
        text: "Pridrži ikono igre in jo odstrani.",
      },
      {
        title: "Računalnik: Chrome",
        text: "Odpri meni v oknu igre, izberi »Odmesti Telemark« in nato »Odstrani«.",
      },
      {
        title: "Računalnik: Edge",
        text: "Odpri naslov edge://apps, pri igri izberi »Podrobnosti« in nato »Odstrani«.",
      },
      {
        title: "Računalnik: Brave",
        text: "Odpri meni v oknu igre in odstrani aplikacijo ali odpri naslov brave://apps in igro odstrani tam.",
      },
      {
        title: "Računalnik: Firefox",
        text: "V zadnjem odprtem oknu igre klikni ikono spletnih aplikacij v naslovni vrstici: igra se vrne v navaden zavihek Firefoxa in izgine iz opravilne vrstice.",
      },
      {
        title: "Računalnik: Mac",
        text: "Izbriši Telemark iz mape z aplikacijami v domači mapi (v Finderju jo odpreš v meniju za premikanje).",
      },
      {
        title: "Rekordi in posnetki",
        text: "Po odstranitvi aplikacije lahko rekordi, posnetki in naložene datoteke DSJ2 ostanejo. Izginejo, ko v nastavitvah brskalnika izbrišeš podatke te strani.",
      },
    ],
  },

  howTo: {
    title: "Kako skakati",
    try: "Poskusi",
    steering: "Upravljanje",
    steeringName: {
      mouse: "miška in tipkovnica",
      touch: "polji L in D",
      screen: "cel zaslon",
      tilt: "nagibanje telefona",
    },
    stepTitles: ["Štart", "Odskok", "Let", "Telemark", "Sonožni doskok", "Naslednji skok", "Meni"],
    steps: {
      mouse: mouseSteps(true),
      touch: [
        "Ko ti veter ustreza, tapneš polje L in skakalec se spusti. Za štart je na voljo 16 sekund.",
        "Tik pred robom odskočne mize tapneš polji L in D hkrati in po odskoku dvigneš prsta. Eno samo polje da šibkejši odskok.",
        "S prstom drsiš po polju L gor in dol in skakalec se nagiba. Prst lahko tam ostane ves let; lahko ga tudi dvigneš in znova položiš.",
        `${TELEMARK} Tik nad tlemi tapneš polje D, najbolje približno 0,4 sekunde pred doskokom. Če takoj za prvim dotikom še enkrat tapneš D, je telemark ozek; čim daljši je premor, tem širši je.`,
        "Če tapneš polji L in D hkrati, skakalec doskoči sonožno. Pri zelo dolgem skoku je tak doskok varnejši, a so ocene za slog nižje.",
        "Ko se pojavijo ocene, tapneš polje L in greš na naslednji skok.",
        "Gumb za pavzo v kotu zaslona odpre meni z nastavitvami in temi navodili; igra takrat stoji.",
      ],
      tilt: [
        "Ko ti veter ustreza, tapneš zaslon in skakalec se spusti. Za štart je na voljo 16 sekund.",
        "Tik pred robom odskočne mize tapneš zaslon z dvema palcema hkrati in ju po odskoku dvigneš. En palec da šibkejši odskok.",
        "Telefon obračaš k sebi in od sebe, skakalec pa se nagne toliko, kolikor obrneš telefon. Če telefon držiš pri miru, skakalec ostane tako nagnjen.",
        `${TELEMARK} Tik nad tlemi tapneš zaslon z enim palcem, najbolje približno 0,4 sekunde pred doskokom. Če takoj za prvim položiš še drugi palec, je telemark ozek; čim daljši je premor, tem širši je.`,
        "Če položiš oba palca hkrati, skakalec doskoči sonožno. Pri zelo dolgem skoku je tak doskok varnejši, a so ocene za slog nižje.",
        "Ko se pojavijo ocene, tapneš zaslon in greš na naslednji skok.",
        "Gumb za pavzo v kotu zaslona odpre meni z nastavitvami in temi navodili; igra takrat stoji.",
      ],
    },
    mouseWithoutLetters: mouseSteps(false),
    wholeScreen: {
      flight:
        "S palcem drsiš gor in dol kjer koli po zaslonu in skakalec se nagiba. Palec lahko tam ostane ves let; lahko ga tudi dvigneš in znova položiš. En sam palec v letu samo nagiba.",
      telemark: `${TELEMARK} En palec držiš na zaslonu in tik nad tlemi tapneš zaslon z drugim palcem, najbolje približno 0,4 sekunde pred doskokom. Če takoj za prvim dotikom s tem palcem tapneš še enkrat, je telemark ozek; čim daljši je premor, tem širši je.`,
    },
    competition: [
      {
        title: "Tekma",
        text: "Dve seriji. V drugi se skače v obratnem vrstnem redu rezultatov prve, zato vodilni skače zadnji.",
      },
      {
        title: "Svetovni pokal",
        text: "Več tekem na izbranih skakalnicah. Uvrstitev na tekmi prinese pokalne točke: 100, 80, 60, 50, 45, 40 in tako naprej, do 15 točk za 16. mesto. Na prvi tekmi je štartni vrstni red naključen, na naslednjih obraten od skupnega seštevka: vodilni štarta zadnji in skače v rumeni majici.",
      },
      {
        title: "Ekipni pokal",
        text: "Več ekipnih tekem na izbranih skakalnicah. Uvrstitev ekipe prinese pokalne točke: 200, 160, 120 in 100. Na prvi skakalnici je vrstni red ekip naključen, na naslednjih obraten od skupnega seštevka, skakalci vodilne ekipe pa skačejo v rumenih majicah.",
      },
      {
        title: "Ekipe",
        text: "Na ekipnem tekmovanju lahko vsako od štirih ekip poimenuješ, daš imena njenim štirim skakalcem in izbereš barve dresa: vsakega od petih delov dresa v enem od dvanajstih odtenkov, s predogledom skakalca. Ime ima lahko največ 16 znakov, ki jih igra izriše; drugi znaki se izpustijo, prazno ime pa se vrne na privzeto. Začeto tekmovanje ohrani imena in barve, izbrane ob začetku; ekipa igralca brez lastnih barv skače v igralčevem dresu.",
      },
      {
        title: "Enake točke v pokalu",
        text: "Višje je skakalec ali ekipa z več zmagami, nato z več drugimi in nadaljnjimi mesti; pri popolni izenačenosti odloča žreb, kot po pravilih FIS. Med pokalom si izenačeni po točkah delijo mesto, v končni razvrstitvi ima vsak svoje.",
      },
      {
        title: "Doskok tekmecev",
        text: "V nastavitvah tekmovanja: pri nastavitvi »kot v DSJ2« se tekmeci na doskok pripravijo zgodaj, kot v izvirniku, zato pogosteje padejo. Pri nastavitvi »izboljšan« doskočijo pozneje, kot dober igralec: redkeje padejo in skačejo nekoliko dlje.",
      },
    ],
  },

  offline: {
    readiness: {
      preparing: "Pripravljam igro za delovanje brez interneta.",
      ready: "Pripravljeno za igranje brez interneta.",
      unavailable: "Igra brez interneta še ni pripravljena.",
    },
    cause: {
      "registration-refused":
        "Brskalnik ni dovolil shraniti igre (morda je to zasebno okno ali takšna nastavitev brskalnika).",
      "install-failed": "Datotek igre ni bilo mogoče shraniti. Morda ni povezave ali pa primanjkuje prostora na disku.",
      "no-answer": "Brskalnik ni pravočasno odgovoril, ali je igra shranjena.",
      incomplete:
        "V pomnilniku brskalnika manjka nekaj datotek igre (morda primanjkuje prostora na disku ali pa so bili podatki strani izbrisani).",
    },
    retry: {
      button: "Poskusi znova",
      checking: "Preverjam…",
      ready: "Uspelo je.",
      unavailable: "Še vedno ni pripravljena.",
    },
    reinstall: {
      button: "Znova namesti igro",
      explanation: "Stran se znova naloži. Shranjeni podatki, rekordi, posnetki in datoteke DSJ2 ostanejo.",
      reinstalling: "Znova nameščam igro…",
      failed: "Igre ni bilo mogoče znova namestiti: lahko poskusiš še enkrat.",
    },
    detail: (detail: string) => `Podrobnosti: ${detail}`,
    updateWaiting: (version: string | null) =>
      `${version === null ? "Na voljo je nova različica igre." : `Na voljo je nova različica igre: ${version}.`} Na|me|sti|la se bo, ko igro po|pol|no|ma zapreš (vsa okna, na telefonu pa tudi apli|ka|ci|jo v~pre|klop|ni|ku aplikacij) in jo znova zaženeš.`,
    updateFound: (version: string | null) =>
      version === null ? "Na voljo je nova različica igre." : `Na voljo je nova različica igre: ${version}.`,
    slowWay: "Lahko pa tudi zapreš vsa okna igre in jo znova zaženeš.",
    updatedElsewhere: "Igra se je po|so|do|bi|la v~drugem oknu: v~tem oknu bo nova različica po po|nov|nem nalaganju.",
    reload: "Znova naloži",
    installNow: "Namesti zdaj",
    installing: "Na|me|ščam…",
    installFailed: "Na|me|sti|tev ni uspela: lahko poskusiš še enkrat.",
    check: {
      normalLabel: (version: string) => `Preveri posodobitve: različica ${version}`,
      currentText: (version: string) => `${version}, najnovejša`,
      currentLabel: (version: string) => `Preveri znova: različica ${version} je najnovejša`,
      waitingText: (version: string | null) => (version === null ? "nova različica" : `nova ${version}`),
      waitingLabel: (version: string | null) =>
        version === null ? "Odpri: na voljo je nova različica igre" : `Odpri: na voljo je nova različica ${version}`,
      checking: "Preverjam…",
      found: "Na voljo je nova različica igre. Prenašam jo.",
      downloadFailed: "Nove različice ni bilo mogoče prenesti: lahko poskusiš pozneje.",
      saving: "Igra se še shranjuje.",
      unreachable: "Ni povezave: zdaj ni mogoče preveriti.",
      unsaved: "Igra še ni shranjena: najprej »Poskusi znova«.",
      unavailable: "Ta brskalnik ne dovoli preverjanja.",
    },
    updateDialog: {
      title: "Nova različica",
      body: (current: string) =>
        `Imaš ${current}. Igra se bo znova naložila. Shranki, rekordi in posnetki bodo ostali.`,
      installButton: "Posodobi",
      whatsNew: "Kaj je novega",
      later: "Pozneje",
      close: "Zapri",
    },
  },

  jumpScreen: {
    pause: "Pavza in nastavitve",
    pauseTitle: "Pavza",
    menuName: "Meni skoka",
    pauseKey: "esc: pavza",
    pauseKeyName: "esc: pavza, pavza in nastavitve",
    canvas: (hillLabel: string, controls: ControlScheme, contest = false, letters = true) => {
      const next = contest ? "naprej" : "še enkrat";
      const how = {
        mouse: `Levi gumb miške${letters ? " ali Z" : ""}: štart; oba gumba${letters ? " ali Z in X" : ""}: odskok; miška ali puščici: nagib; gumb tik nad tlemi: telemark; hitro še drugi gumb: ozek telemark; oba hkrati: sonožni doskok; po skoku levi gumb${contest || !letters ? "" : " ali R"}: ${next}${letters ? "; P: posnetek; S: shranjevanje skoka" : ""}; med posnetkom preslednica ali klik: pavza; Esc: meni z nastavitvami in navodili.`,
        touch: `Polje L: štart in nagib z drsenjem prsta; polji L in D hkrati: odskok; polje D tik nad tlemi: telemark; hitro še enkrat D: ozek telemark; polji L in D hkrati: sonožni doskok; po skoku polje L: ${next}; med posnetkom dotik slike: pavza; gumb za pavzo: meni z nastavitvami in navodili.`,
        screen: `Dotik zaslona: štart; dva palca hkrati: odskok; drsenje s palcem: nagib; en palec na zaslonu in drugi tik nad tlemi: telemark; hitro še en dotik: ozek telemark; dva palca hkrati: sonožni doskok; po skoku dotik zaslona: ${next}; med posnetkom dotik slike: pavza; gumb za pavzo: meni z nastavitvami in navodili.`,
        tilt: `Dotik zaslona: štart; dva palca hkrati: odskok; nagibanje telefona: nagib; en palec tik nad tlemi: telemark; hitro še drugi palec: ozek telemark; dva palca hkrati: sonožni doskok; po skoku dotik zaslona: ${next}; med posnetkom dotik slike: pavza; gumb za pavzo: meni z nastavitvami in navodili.`,
      };
      return `Skok na skakalnici ${hillLabel}. ${how[controls]}`;
    },
    resume: "Vrni se v igro",
    continue: "Naprej",
    held: (touch: boolean) => `Pavza. Po ${touch ? "dotiku" : "kliku"} skačeš naprej.`,
    resumeKey: " (Esc)",
    again: "Še enkrat",
    againKey: " (R)",
    watchKey: " (P)",
    keepKey: " (S)",
    changeHill: "Zamenjaj skakalnico",
    scenery: "Kulisje",
    exit: "Glavni meni",
    replay: {
      watch: "Oglej si zadnji skok",
      speed: (speed: string) => `Hitrost: ${speed}`,
      fromStart: "Od začetka",
      end: "Vrni se k skakanju",
      resume: "Vrni se k posnetku",
      other: "Vrni se k posnetkom",
      jumpHere: "Skači na tej skakalnici",
      keepLast: "Shrani zadnji skok",
      notYet: "Skok si ogledaš in ga shraniš, ko se skakalec ustavi v izteku.",
      position: "Trenutek posnetka",
      positionValue: (now: string, total: string) => `${now} s od ${total} s`,
      positionAt: (seconds) => `${seconds} s`,
      keptLast: "Zadnji skok je shranjen na zaslonu »Posnetki«.",
      alreadyKept: "Ta skok je že shranjen.",
    },
    tiltQuestion: "Naj se skakalec nagiba z nagibanjem telefona? Brskalnik bo prosil za dostop do senzorja gibanja.",
    tiltYes: "Da, z nagibanjem",
    tiltNo: "Ne, s prstom",
    tiltNoSensor: "Telefon ne sporoča nagiba: tokrat nagibaš s prstom.",
    turnLandscape: "Če telefon obrneš vodoravno, bo za skok več prostora.",
    padKey: { left: "L", right: "D" },
    padName: (label: string, shown: readonly string[]) => `${label}. ${shown.join(", ")}`,
    leftPadHints: ["Nagib", "potegni s prstom"],
    rightPadHints: ["Pristani", "1: telemark, oba gumba: 2 nogi"],
    gatePadHint: "po odskoku",
    startPad: "Štart",
    leftPadTilt: "Leva polovica zaslona: prvi palec na zaslonu je levi gumb, drugi je desni",
    leftPad: "Levi gumb: štart in odskok; med letom drsenje gor in dol nagiba skakalca",
    rightPadTilt: "Desna polovica zaslona: prvi palec na zaslonu je levi gumb, drugi je desni",
    rightPad: "Desni gumb: odskok skupaj z levim; med letom telemark, skupaj z levim pa sonožni doskok",
    resumeJump: "Nazaj k skoku",
  },

  announcement: {
    jumpStarted: "Skok se je začel.",
    replayStarted: "Posnetek skoka. Klik ali dotik slike: pavza, Esc: meni.",
    replayOver: {
      own: "Konec posnetka. Klik ali dotik slike: nov skok.",
      original: "Konec posnetka. Klik ali dotik slike: meni.",
    },
    replayReady: {
      mouse: "Skok si ogledaš s tipko P in ga shraniš s tipko S.",
      touch: "Skok si ogledaš in ga shraniš v meniju.",
      tilt: "Skok si ogledaš in ga shraniš v meniju.",
    },
    nextJump: {
      mouse: "Levi gumb ali R: še enkrat.",
      mouseWithoutLetters: "Levi gumb: še enkrat.",
      touch: "Polje L: še enkrat.",
      tilt: "Dotik zaslona: še enkrat.",
    },
    contestNext: {
      mouse: "Levi gumb: naprej.",
      touch: "Polje L: naprej.",
      tilt: "Dotik zaslona: naprej.",
    },
    contestOver: "Klik ali dotik slike: naprej.",
    record: "Nov rekord na tej napravi.",
    disqualified: (reason: string) => `Diskvalifikacija: ${reason}`,
    distance: (distance: string) => `${distance} metra`,
    landing: (distance: string) => `Doskok: ${distance}`,
    fall: (distance: string) => `Padec: ${distance}`,
    notes: (notes: string) => `Ocene: ${notes}.`,
    points: (points: string) => `Rezultat: ${points} točke.`,
  },

  hud: {
    playerName: "IGRALEC 1",
    newRecord: "NOV REKORD NA TEJ NAPRAVI!",
    recordOld: (distance, author) =>
      author !== undefined && author !== "" ? `STARI: ${distance} m, ${author}` : `STARI: ${distance} m`,
    recordSave: {
      saving: "SHRANJUJEM...",
      saved: "SHRANJEN",
      visit: "IZGINE, KO ZAPREŠ STRAN",
      failed: "NI GA BILO MOGOČE SHRANITI",
    },
    startIn: (seconds) => `Štart čez ${seconds} s`,
    neededToLead: (points: string, distance: string) => `DO VODSTVA: ${points} ｐｔ (= ${distance} ｍ)`,
    contestFirst: (distance, points) => `Skok 1: ${distance}, ${points}`,
    contestSum: (points) => `Skupaj ${points} t.`,
    contestPlace: (place, jumps) => `${place}. mesto po ${jumps} ${jumps === 1 ? "skoku" : "skokih"}`,
    contestTotal: (points: string, place: number) => `${points} (${place})`,
    disqualified: (reason: string) => `DISKV. ${reason}`,
    distance: (distance: string) => `${distance}${THIN_SPACE}ｍ`,
    speed: (speed: string) => `${speed}${THIN_SPACE}ｋｍ／ｈ`,
    points: (points: string) => `${points}${THIN_SPACE}ｐｔ`,
    replay: (speed: string) => `POSNETEK ${speed}`,
    replayPaused: (speed: string) => `POSNETEK ${speed}: PAVZA`,
    phase: {
      crash: "PADEC",
      gate: "KLOP",
      inrun: "ZALET",
      takeoff: "ODSKOK",
      flight: "LET",
      landing: "DOSKOK",
      outrun: "IZTEK",
    },
    prompts: {
      mouse: {
        replay: "KLIKNI: PAVZA   ESC: MENI",
        replayMenu: "KLIKNI: MENI",
        nextJump: "KLIKNI: ŠE ENKRAT   ESC: MENI",
        onward: "KLIKNI: NAPREJ   ESC: MENI",
        start: "LEVI GUMB: ŠTART",
        takeoff: "OBA GUMBA NA ROBU MIZE",
        lean: "MIŠKA: NAGIB",
        telemark: "GUMB TIK NAD TLEMI: TELEMARK",
        width: "HITRO DRUGI GUMB: OZEK TELEMARK",
        twoFeet: "OBA HKRATI: SONOŽNI DOSKOK",
      },
      touch: {
        replay: "TAPNI SLIKO: PAVZA",
        replayMenu: "TAPNI SLIKO: MENI",
        nextJump: "L: ŠE ENKRAT",
        onward: "L: NAPREJ",
        start: "Lahko začneš",
        takeoff: "L+D NA ROBU MIZE: ODSKOK",
        lean: "DRSI PO POLJU L: NAGIB",
        telemark: "D TIK NAD TLEMI: TELEMARK",
        width: "HITRO ŠE D: OZEK TELEMARK",
        twoFeet: "L+D: SONOŽNI DOSKOK",
      },
      screen: {
        lean: "DRSI S PALCEM: NAGIB",
        telemark: "DRUGI PALEC NAD TLEMI: TELEMARK",
        width: "HITRO ŠE ENKRAT: OZEK TELEMARK",
      },
      tilt: {
        replay: "TAPNI SLIKO: PAVZA",
        replayMenu: "TAPNI SLIKO: MENI",
        nextJump: "TAPNI ZASLON: ŠE ENKRAT",
        onward: "TAPNI ZASLON: NAPREJ",
        start: "Lahko začneš",
        takeoff: "DVA PALCA NA ROBU: ODSKOK",
        lean: "NAGIBAJ TELEFON: NAGIB",
        telemark: "PALEC TIK NAD TLEMI: TELEMARK",
        width: "HITRO DRUGI: OZEK TELEMARK",
        twoFeet: "DVA PALCA HKRATI: SONOŽNO",
      },
    },
  },

  diagnostics: {
    rate: (framesPerS: string, versionLabel: string) => `${framesPerS} sl./s · ${versionLabel}`,
    interval: (spread: string) => `sličica ${spread} ms`,
    cost: (sim: string, draw: string) => `sim. ${sim} · ris. ${draw} ms`,
    losses: (dropped: string, long: number) => `izgubljeni koraki ${dropped} · dolge sličice ${long}`,
  },
};
