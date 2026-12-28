import type { ControlScheme } from "../../render/jump-view-model";
import type { Messages } from "../messages";
import { pluralIn } from "../plural";

const plural = pluralIn("sk");

const competitions = (count: number): string =>
  `${count} ${plural(count, { one: "súťaž", few: "súťaže", other: "súťaží" })}`;
const winWord = (count: number): string => plural(count, { one: "víťazstvo", few: "víťazstvá", other: "víťazstiev" });
/** Replays as the object of a verb: "vymazať 1 záznam, 2 záznamy, 5 záznamov". */
const replayWord = (count: number): string => plural(count, { one: "záznam", few: "záznamy", other: "záznamov" });

const TELEMARK = "Telemark je dopad s jednou nohou vysunutou pred druhou.";

const mouseSteps = (letters: boolean): readonly string[] => [
  `Keď ti vietor vyhovuje, klikneš ľavým tlačidlom myši${letters ? " (alebo stlačíš Z)" : ""} a skokan sa rozíde. Na štart je 16 sekúnd.`,
  `Tesne pred hranou stola stlačíš obe tlačidlá myši naraz${letters ? " (alebo Z a X)" : ""} a po odraze ich pustíš. S jedným tlačidlom je odraz slabší.`,
  "Myš posúvaš k sebe a od seba a tým nakláňaš skokana; to isté robia šípky hore a dole.",
  `${TELEMARK} Tesne nad zemou stlačíš ľavé alebo pravé tlačidlo, najlepšie asi 0,4 sekundy pred dopadom. Druhé tlačidlo stlačené hneď po prvom dáva úzky telemark; čím dlhšia prestávka, tým širší.`,
  "Keď stlačíš obe tlačidlá naraz, skokan dopadne na obe nohy. Pri veľmi dlhom skoku je to istejší dopad, ale známky za štýl sú nižšie.",
  `Keď sa objavia známky, klikneš ľavým tlačidlom${letters ? " (alebo stlačíš R)" : ""} a ideš na ďalší skok. Keď skokan zastane v dojazde, ${letters ? "kláves P ukáže záznam skoku a S ho uloží" : "skok si môžeš pozrieť a uložiť v menu"}. V zázname ho medzerník alebo kliknutie na obraz zastaví a znova spustí.`,
  "Esc otvára menu s nastaveniami a týmto návodom; hra vtedy stojí. Celú obrazovku zapneš v menu alebo klávesom F11 v prehliadači.",
];

const CONFIRM_REMOVE = "Naozaj vymazať?";

export const messages: Messages = {
  appName: "Telemark",
  version: (version: string) => `verzia ${version}`,
  back: "Späť",

  screenBar: {
    hillOfDay: "Skokanský mostík dňa",
    record: "Najlepší skok",
    jumper: "Skokan",
    save: "Uloženie",
    onThisDevice: "Na tomto zariadení",
    notStored: "Nič sa neukladá",
    used: "Obsadené",
    usedOf: (used: string, budget: string) => `${used} z ${budget}`,
    newHill: "Nový mostík",
    atMidnight: "o poludní",
    next: "Ďalší",
    winner: "Víťaz",
    version: "Verzia",
    event: (n: number, of: number) => `${n} z ${of}`,
    starts: (name: string) => `začína ${name}`,
    nextEvent: (hill: string, n: number, of: number) => `${hill}, ${n} z ${of}`,
  },
  fileNotRead: "Vybraný súbor sa nepodarilo prečítať. Môžeš ho vybrať znova.",
  nameLettersMissing: "Také písmená ani znaky hra nemá: môžeš písať latinkou.",
  hillLabel: (name: string, kPointM: number) => `${name} K${kPointM}`,
  fallbackHill: (number: number) => `Mostík ${number}`,
  townHills: ["Zakopane 1", "Zakopane 2", "Karpacz", "Wisła", "Szczyrk"],
  ownHills: {
    "own-3": "Cvičný",
    "own-14": "Zajačí",
    "own-15": "Poľana",
    "own-16": "Vresový",
    "own-17": "Mrazivý",
    "own-18": "Slnečný",
    "own-19": "Večerný",
    "own-20": "Ľadový",
    "own-21": "Fénový",
    "own-22": "Sokolí",
    "own-23": "Orlí",
    "own-24": "Jedľový",
    "own-25": "Hrebeň",
    "own-26": "Turňa",
    "own-27": "Kamzík",
    "own-28": "Priesmyk",
    "own-29": "Smrekový",
    "own-30": "Štít",
    "own-31": "Lavína",
    "own-32": "Víchrica",
    "own-33": "Ľadovec",
    "own-34": "Hrom",
    "own-35": "Obor",
  },

  format: { decimalSeparator: ",", dateLocale: "sk-SK" },
  punctuation: { list: ", ", notes: "; ", sentenceEnd: ".", sentenceGap: " ", parts: " · " },
  fileNames: { replay: "zaznam", replays: "zaznamy", contest: "preteky" },
  page: {
    loading: "Telemark: hra sa načítava. Ak tento nápis nezmizne,",
    reload: "načítaj stránku znova",
    oldBrowser:
      "Tento prehliadač je pre hru Telemark príliš starý. Hra funguje v Chrome a Edge od verzie 109, vo Firefoxe od verzie 113 a v Safari od verzie 16.4: aktualizuj prehliadač alebo otvor hru v inom.",
    noScript: "Telemark potrebuje JavaScript a v tomto prehliadači je vypnutý.",
  },

  pageTitle: {
    hills: "Výber mostíka",
    outfit: "Oblečenie",
    howTo: "Ako skákať",
    install: "Hra ako aplikácia",
    about: "O hre",
    settings: "Nastavenia",
    replays: "Záznamy",
    more: "Viac",
    privacy: "Súkromie",
    competitionSetup: "Preteky",
    competition: (hillLabel: string) => `Preteky: ${hillLabel}`,
    cupStandings: "Svetový pohár: poradie",
    cupEnd: "Svetový pohár: konečné výsledky",
    teamCupStandings: "Pohár družstiev: poradie",
    teamCupEnd: "Pohár družstiev: konečné výsledky",
    jump: (hillLabel: string) => `Skok: ${hillLabel}`,
    withApp: (screen: string, app: string) => `${screen} · ${app}`,
  },

  disqualificationReasons: {
    timeout: "uplynul čas na štart",
    earlyTakeoff: "predčasný odraz",
  },

  menu: {
    homage: { before: "Podľa hry ", original: "Deluxe Ski Jump 2", after: " (Mediamond, Jussi Koskela)" },
    navigation: "Hlavné menu",
    training: "Tréning",
    challenge: "Výzva dňa",
    replays: "Záznamy",
    outfit: "Oblečenie",
    settings: "Nastavenia",
    howTo: "Ako skákať",
    install: "Hra ako aplikácia",
    about: "O hre",
    more: "Viac",
    loadFiles: "Načítať súbory DSJ2",
    quit: "Ukončiť hru",
    quitRefused: (mac: boolean) =>
      `Hra ne|mô|že sa|ma za|tvo|riť tú|to kar|tu. Za|tvo|ríš ju krí|ži|kom ale|bo klá|ve|sa|mi ${mac ? "Cmd+W" : "Ctrl+W"} a~z~re|ži|mu ce|lej ob|ra|zov|ky odí|deš ${mac ? "klá|ve|sa|mi Ctrl+Cmd+F" : "klá|ve|som F11"}.`,
    originalCount: (count: number) => `Mostíky z DSJ2: ${count}. `,
    filesRemembered: (withExe: boolean, withDat: boolean) =>
      `Súbory (${[withExe && "Dsj.exe", withDat && "Dsj.dat"].filter(Boolean).join(", ")}) sú zapamätané v tomto prehliadači.`,
    filesNotRemembered: "Tento prehliadač ich nedovolí zapamätať: po zatvorení stránky ich bude treba vybrať znova.",
    filesForgotten: "Zapamätané súbory DSJ2 sú z hry odstránené.",
    filesNotForgotten:
      "Prehliadač neodstránil zapamätané súbory DSJ2. Po opätovnom načítaní hry sa to dá skúsiť znova.",
    forgetFiles: "Odstrániť z hry zapamätané súbory DSJ2",
    notPersistent: "Prehliadač nedovolí ukladať údaje: po zatvorení stránky rekordy zmiznú.",
    replaysNotStored: "Záznamy sa nepodarilo uložiť: nové môžu po zatvorení stránky zmiznúť.",
  },

  more: {
    filesHelp:
      "Mostíky z DSJ2 sú v súbore Dsj.exe z tvojej kópie hry. Súbory zostávajú v prehliadači, nič sa neodosiela.",
    homage:
      "Telemark sa inšpiruje hrou Deluxe Ski Jump 2. Jussi Koskela vytvoril hru, v ktorej na pocit letu stačí niekoľko pohybov myšou.",
    dsj2: "DSJ2",
    dsj2Site: "mediamond.fi",
    dsj2Label: "Deluxe Ski Jump 2, stránka Mediamond, otvorí sa v prehliadači",
    sourceCode: "Zdrojový kód",
    sourceCodeHost: "GitHub",
    sourceCodeLabel: "Zdrojový kód na GitHube, otvorí sa v prehliadači",
  },

  competition: {
    setupTitle: "Preteky",
    kind: "Druh pretekov",
    kinds: { individual: "Jednotlivci", team: "Družstvá" },
    teams: "Družstvá",
    teamName: (number: number) => `Družstvo ${number}`,
    lastTeam: "V pretekoch musí štartovať aspoň jedno družstvo.",
    teamControl: "Celé družstvo",
    teamControls: { player: "hráči", cpu: "počítač", mixed: "zmiešané" },
    memberControls: { player: "hráč", cpu: "počítač" },
    country: "Krajina",
    noCountry: "žiadna",
    controlLabel: (who: string) => `Ovládanie: ${who}`,
    setMembers: "Nastaviť pretekárov",
    setMembersOf: (team: string) => `Nastaviť pretekárov: ${team}`,
    teamNameLabel: (team: string) => `Názov družstva: ${team}`,
    memberNameLabel: (who: string) => `Meno pretekára: ${who}`,
    editJumper: "Úprava pretekára",
    editJumperOf: (who: string) => `Úprava pretekára: ${who}`,
    editTeam: "Úprava družstva",
    editColours: "Úprava farieb družstva",
    editColoursOf: (team: string) => `Úprava farieb družstva: ${team}`,
    defaultColours: "Predvolené farby",
    defaultColoursOf: (team: string) => `Predvolené farby: ${team}`,
    teamColours: (team: string) => `Farby družstva: ${team}`,
    swatchOf: (who: string, part: string, colour: string) => `${who}, ${part}: ${colour}`,
    previewOf: (who: string) => `Náhľad skokana vo vybranom oblečení: ${who}`,
    teamWatchCpu: "Sledovať skoky počítača",
    teamSummary: (count: number) => (count === 1 ? "1 súťaž družstiev" : `Pohár družstiev: ${competitions(count)}`),
    secondRound: "Poradie v druhom kole",
    secondRounds: {
      fis: "od posledného (FIS)",
      original: "ako v prvom kole (DSJ2)",
    },
    hills: "Mostíky",
    ownHills: "Vlastné",
    originalHills: "Z DSJ2",
    selectAllHills: "Označiť všetky",
    clearHills: "Zrušiť výber",
    noHill: "Na preteky treba aspoň jeden mostík.",
    doubleCup: "Dvojitý pohár",
    doubleCupNote: (on: boolean) =>
      on
        ? "Na každom označenom mostíku budú dve súťaže: najprv postupne na všetkých, potom ešte raz v rovnakom poradí."
        : "Na každom označenom mostíku bude jedna súťaž. Po zapnutí Dvojitého pohára budú dve, v rovnakom poradí mostíkov.",
    summary: (count: number) => (count === 1 ? "1 súťaž" : `Svetový pohár: ${competitions(count)}`),
    competitionOf: (n: number, of: number) => `Súťaž ${n} z ${of}`,
    toCupStandings: "Ďalej: poradie pohára",
    toCupEnd: "Konečné výsledky",
    cupTitle: "Svetový pohár",
    teamCupTitle: "Pohár družstiev",
    cupAfter: (n: number, of: number) => `Poradie po ${n} z ${of} súťaží`,
    cupEndSubtitle: (count: number) => `Konečné výsledky · ${competitions(count)}`,
    cupNext: (hillLabel: string, n: number, of: number) => `Ďalej: ${hillLabel} (súťaž\u00a0${n}\u00a0z\u00a0${of})`,
    cupPoints: "Body",
    cupLastPoints: "Posl.",
    cupGained: (points: number) => `+${points}`,
    leader: "líder",
    repeat: "Zopakovať preteky",
    podium: "Pódium",
    podiumEntry: (place: number, name: string, points: number, wins: number) =>
      `${place}. miesto: ${name}, ${points} b., ${wins} ${winWord(wins)}`,
    podiumWins: (wins: number) => `${wins} víť.`,
    cupPointsText: (points: number) => `${points} b.`,
    players: "Hráči",
    playerName: (number: number) => `Hráč ${number}`,
    cpus: "Počítačoví súperi",
    levels: ["najslabší", "slabý", "priemerný", "dobrý", "super", "náhodne"],
    levelLabel: (name: string) => `Úroveň: ${name}`,
    takesPart: (name: string) => `${name} štartuje`,
    watchCpu: "Sledovať skoky súperov",
    disqualificationRule: "Diskvalifikácia",
    disqualificationRules: {
      original: "trestné body (DSJ2)",
      fis: "0 bodov za kolo (FIS)",
    },
    rivalLanding: "Dopad počítačových súperov",
    rivalLandings: {
      original: "ako v DSJ2",
      improved: "vylepšený",
    },
    start: "Začať preteky",
    nobody: "V pretekoch musí štartovať aspoň jeden pretekár.",
    boardTitle: "Súťaž",
    round: (round: number) => `${round}. kolo`,
    afterRound: (round: number) => `Výsledky po ${round}. kole`,
    finalTitle: "Konečné poradie",
    next: (name: string) => `Ďalej: skáče ${name}`,
    nextRound: (round: number) => `Začať ${round}. kolo`,
    menu: "Menu",
    abandon: "Prerušiť preteky",
    leaveJump: "Opustiť súťaž",

    abandonQuestion: "Odísť z pretekov?",
    abandonLeave: "Odísť do menu (preteky sa uložia)",
    abandonEnd: "Ukončiť preteky (uložený stav sa vymaže)",
    abandonBack: "Vrátiť sa",
    keptLine: (parts: readonly string[]) => parts.join(" · "),
    keptCompetition: (n: number, of: number) => `súťaž ${n} z ${of}`,
    keptStandings: (n: number, of: number) => `poradie po ${n} z ${of}`,
    keptOver: "konečné výsledky",
    keptFinal: "konečné poradie",
    keptTeams: "družstvá",
    keptUnreadable: "táto verzia hry ich nedokáže prečítať",
    originalHillsByNumber: (numbers: readonly number[]) =>
      numbers.length === 1 ? `mostík z DSJ2 č. ${numbers.join("")}` : `mostíky z DSJ2 č. ${numbers.join(", ")}`,
    missingHills: (hills: string, originalOnly: boolean) =>
      `Chýbajú mostíky týchto pretekov: ${hills}. ${
        originalOnly
          ? "Mostíky z DSJ2 sa objavia po načítaní súborov DSJ2 v hlavnom menu; uložené preteky počkajú."
          : "Vlastné mostíky z tohto zoznamu v tejto verzii hry nie sú, takže tieto preteky sa tu nedajú dokončiť."
      }`,
    replaceQuestion: (kept: string) => `Máš uložené preteky (${kept}). Začať nové? Nové nahradia uložené.`,
    replaceYes: "Áno, začať nové",
    replaceNo: "Nie, vrátiť sa",
    saveToFile: "Uložiť preteky do súboru",
    fileTitle: "Preteky z hry Telemark",
    fileSaved: {
      shared: "Súbor s pretekmi je zdieľaný.",
      downloaded: "Súbor s pretekmi je pripravený: prehliadač ho uloží alebo sa opýta, kam ho uložiť.",
      cancelled: "",
    },
    loadFromFile: "Načítať preteky zo súboru",
    fileRefused: {
      notContest: "Toto nie je súbor s pretekmi hry Telemark.",
      newer: "Tento súbor uložila novšia verzia hry.",
      damaged: "Súbor s pretekmi je poškodený alebo neúplný.",
    },
    startList: "Štartová listina",
    duringRound: (round: number) => `Priebežné výsledky ${round}. kola`,
    columns: {
      place: "Miesto",
      placeShort: "M.",
      startNumber: "Štartové číslo",
      startNumberShort: "Č.",
      name: "Pretekár",
      team: "Družstvo",
      jump: (round: number) => `${round}. kolo`,
      total: "Spolu",
      wins: "Víťazstvá",
    },
    cupTieRule:
      "Pri rovnosti bodov je vyššie pretekár s väčším počtom víťazstiev, potom druhých miest a ďalších; pri úplnej zhode rozhoduje žreb.",
    teamCupTieRule:
      "Pri rovnosti bodov je vyššie družstvo s väčším počtom víťazstiev, potom druhých miest a ďalších; pri úplnej zhode rozhoduje žreb.",
    cupTieNarrow: "Víťazstvá vidno v tabuľke na širšej obrazovke, napríklad po otočení telefónu.",
    distance: (distance: string) => `${distance} m`,
    pointsUnit: "b.",
    pointsUnitShort: "b",
    fell: "pád",
    disqualifiedShort: "diskv.",
    disqualified: "diskvalifikácia",
    place: (place: number) => `${place}.`,
    startNumberSpoken: (n: number) => `štartové číslo ${n}`,
    noJump: "-",
    nextJumper: "teraz skáče",
    nextJumperShort: "skáče",
    hillRecord: (distance: string, holder: string | undefined) =>
      `Rekord na tomto zariadení: ${distance} m${holder === undefined ? "" : ` · ${holder}`}`,
    noHillRecord: "Rekord na tomto zariadení: -",
    nextWithPlace: (name: string, place: number) => `Ďalej: skáče ${name} (${place}.)`,
    hudName: (name: string, round: number) => `${name.toUpperCase()} · ${round}. KOLO`,
    skip: "Preskočiť",
    skipKey: " (Enter)",
  },

  size: {
    kb: (amount: string) => `${amount}\u00a0KB`,
    mb: (amount: string) => `${amount}\u00a0MB`,
  },

  nowPlaying: {
    training: (hillLabel: string) => `Tréning: ${hillLabel}`,
    challenge: (hillLabel: string) => `Výzva dňa: ${hillLabel}`,
  },

  challenge: {
    title: "Výzva dňa",
    intro: (attempts: number) =>
      `Jeden mostík a~rovnaký vietor pre všetkých. Denne máš ${attempts} pokusy a~do tabuľky sa počíta najlepší. Pokus sa počíta až po odraze.`,
    today: "Dnes",
    dayHeading: (day: string, hillLabel: string) => `${day}: ${hillLabel}`,
    calendar: "Kalendár",
    firstDay: "Prvý deň",
    previousDay: "Predchádzajúci deň",
    nextDay: "Nasledujúci deň",
    nextHill: (time: string) => `Nový mostík o\u00a0${time}.`,
    dayPast: "Tento deň sa už skončil. Môžeš si pozrieť tabuľku a\u00a0skoky.",
    attemptsLeft: (count: number) => `Zostávajúce pokusy: ${count}`,
    noAttempts: "Dnešné pokusy sú už vyčerpané.",
    name: "Meno v tabuľke",
    nameMissing: "Na skok treba meno do tabuľky.",
    badName: "Toto meno do tabuľky nemôže: treba iné.",
    changeName: "Zmeniť meno",
    nameChanged: "Meno v tabuľke je zmenené.",
    jump: "Skočiť",
    asking: "Pýtam sa servera…",
    loading: "Načítavam tabuľku…",
    retry: "Skúsiť znova",
    errors: {
      offline: "Chýba spojenie so serverom. Zvyšok hry funguje bez siete.",
      tooMany: "Priveľa požiadaviek v krátkom čase: o chvíľu to môžeš skúsiť znova.",

      failed: "Nepodarilo sa ho uložiť",
      otherRevision: "Táto verzia hry je staršia ako výzva. Výzva sa sprístupní po aktualizácii hry.",
      dayFull: "Server dnes už neprijíma nové pokusy.",
      dayOver: "Ten deň sa skončil: nižšie je nový mostík.",
    },
    tableName: "Tabuľka",
    placeName: (place: number, name: string) => `${place}. ${name}`,
    ownName: (name: string) => `${name} (ty)`,
    points: (points: string) => `${points}\u00a0b.`,
    empty: "Tabuľka je zatiaľ prázdna.",
    watch: "Pozrieť",
    watchJump: (name: string) => `Pozrieť skok: ${name}`,
    watchLater: (minutes: number) => `Skoky z tohto dňa si možno pozrieť ${minutes}\u00a0minút po jeho skončení.`,
    keeps: (days: number) =>
      `Server uchováva meno, skok s~jeho výsledkom, čas jeho začiatku a~odoslania a~kód vytvorený na tomto zariadení ešte ${days}\u00a0dní po dni skoku. Meno a~výsledok v~tabuľke vidia všetci, pri opakovanom mene aj tri znaky vytvorené z~kódu, a~po skončení dňa si skok môže ktokoľvek prehrať. Počas dňa server pri kóde počíta využité pokusy. Nepýta e-mail ani heslo.`,
    forget: "Vymazať moje výsledky",
    confirmForget: "Naozaj vymazať tvoje výsledky?",
    confirmForgetNote: "Vymažú sa, keď ešte raz vyberieš „Naozaj vymazať tvoje výsledky?“.",
    forgetting: "Vymazávam…",
    forgotten: "Výsledky sú vymazané. Dnes využité pokusy zostávajú využité.",
    forgetFailed: "Nepodarilo sa vymazať všetky výsledky: môžeš to skúsiť znova.",
    yourJump: (result: string) => `Tvoj skok: ${result}`,
    place: (place: number) => `Miesto v tabuľke: ${place}.`,
    sending: "Posielam skok…",
    waiting: {
      kept: (minutes: number) =>
        `Skok čaká na odoslanie. Server ho prijme do ${minutes}\u00a0minút od začiatku pokusu.`,
    },
    resend: "Odoslať znova",
    pendingFirst: "Najprv musí doraziť predchádzajúci skok.",
    lapsed: "Skok sa nezačal: čakanie na lavičke trvalo tak dlho, že by ho server už neprijal. Pokus nie je využitý.",
    dropped: {
      expired: (minutes: number) => `Skok sa nepodarilo uložiť: od začiatku pokusu uplynulo viac ako ${minutes} minút.`,
      alreadySent: "Tento pokus už má uložený skok.",
      otherRevision: "Skok sa nepodarilo uložiť: pochádza z inej verzie hry ako terajšia výzva.",
      badName: "Skok sa nepodarilo uložiť: toto meno do tabuľky nemôže.",
      other: "Server skok neprijal.",
    },
    backToChallenge: "Späť na výzvu dňa",
    leave: {
      free: "Odchod pred odrazom nestojí pokus.",
      used: "Pokus je už využitý: po odchode sa tento skok stratí.",
      scored: "Výsledok skoku sa počíta.",
    },
  },

  replays: {
    title: "Záznamy",
    intro:
      "Tu sú záznamy rekordov mostíkov, uložené a posledné skoky a načítané záznamy: súbory .rpl z DSJ2 a súbory záznamov tejto hry. Rekord mostíka sa ukladá sám; iný skok uložíš v menu skoku alebo záznamu: „Uložiť posledný skok“.",
    load: "Načítať záznamy (*.rpl, súbor záznamov *.json alebo archív *.zip)",
    needsGame:
      "Zá|zna|my z~DSJ2 po|tre|bu|jú mos|tí|ky z~DSJ2 a~tie sa ob|ja|via po na|čí|ta|ní sú|bo|rov DSJ2 v~hlav|nom me|nu.",
    notReplay: "To|to nie je sú|bor so zá|zna|mom DSJ2 (.rpl).",
    damaged: "Sú|bor so zá|zna|mom je po|ško|de|ný: kon|trol|ný sú|čet ne|se|dí.",
    badValues: "Zá|znam má ne|správ|ne úda|je a~ne|dá sa pre|hrať.",
    noHill: (hillNumber: number) =>
      `Na|čí|ta|ný Dsj.exe ne|má mos|tík č. ${hillNumber}, z~kto|ré|ho je ten|to zá|znam.`,
    groups: { record: "Rekordy mostíkov", kept: "Uložené", recent: "Posledné skoky", loaded: "Načítané" },
    empty: "Zatiaľ tu nie sú žiadne uložené záznamy.",
    row: (distance: string, points: string, date: string, size: string) =>
      `${distance} · ${points}\u00a0b. · ${date} · ${size}`,
    when: (day: string, time: string) => `${day}\u00a0${time}`,
    distance: (metres: string, fell: boolean) => (fell ? `${metres}\u00a0m (pád)` : `${metres}\u00a0m`),
    watch: "Pozrieť",
    keep: "Uložiť",
    remove: "Vymazať",
    confirmRemove: CONFIRM_REMOVE,
    confirmRemoveRow: (replay: string) => `Naozaj vymazať záznam ${replay}?`,
    usage: (count: number, used: string, budget: string) => `Počet záznamov: ${count}; obsadené ${used} z ${budget}.`,
    removeOldest: "Vymazať najstaršie",
    removeOldestCount: "Koľko najstarších vymazať (rekordy zostanú)",
    removed: (count: number) => `Po|čet vy|ma|za|ných zá|zna|mov: ${count}.`,
    keptFull: "Mies|to na ulo|že|né zá|zna|my (100) sa mi|nu|lo. Na ulo|že|nie no|vých sta|čí vy|ma|zať star|šie.",
    loadedFull:
      "Mies|to na na|čí|ta|né zá|zna|my (100) sa mi|nu|lo. Na na|čí|ta|nie no|vých sta|čí vy|ma|zať star|šie.",
    alreadyKept: "Tento skok je už uložený.",
    keptDone: "Ulo|že|né.",
    cleanedAway: "Ne|ulo|že|né. Pra|vid|lo ma|za|nia zá|zna|mov z~na|sta|ve|ní by ho hneď vy|ma|za|lo.",
    olderRemoved: (count: number) =>
      `Pra|vid|lo ma|za|nia zá|zna|mov z~na|sta|ve|ní vy|ma|za|lo star|šie zá|zna|my: ${count}.`,
    notReady: "Záznamy sa ešte načítavajú; o\u00a0chvíľu to môžeš skúsiť znova.",
    removeArmed: `Vy|ma|žeš, keď ešte raz zvo|líš „${CONFIRM_REMOVE.replace(" ", "~")}“.`,
    select: (replay: string) => `Označiť: ${replay}`,
    rowAction: (action: string, replay: string) => `${action}: ${replay}`,
    foldedSelected: (count: number) => `Označené: ${count}`,
    selectAll: "Označiť všetky",
    selectNone: "Odznačiť všetky",
    exportSelected: (count: number) => `Exportovať označené (${count})`,
    removeSelected: (count: number) => `Vymazať označené (${count})`,
    confirmRemoveSelected: (count: number) => `Naozaj vymazať ${count} ${replayWord(count)}?`,
    exportTitle: "Záznamy z hry Telemark",
    exported: {
      shared: "Sú|bor so zá|zna|ma|mi je zdie|ľa|ný.",
      downloaded: "Sú|bor so zá|zna|ma|mi je pri|pra|ve|ný: pre|hlia|dač ho ulo|ží ale|bo sa opý|ta, kam ho ulo|žiť.",
      cancelled: "",
    },
    imported: (added: number, already: number) =>
      already === 0
        ? `Po|čet na|čí|ta|ných zá|zna|mov: ${added}.`
        : `Po|čet na|čí|ta|ných zá|zna|mov: ${added}; už ulo|že|ných: ${already}.`,
    importUnreadable: (count: number) => `Po|čet ne|pre|čí|ta|ných zá|zna|mov: ${count}.`,
    importSkipped: (count: number) => `Vy|ne|cha|né sú|bo|ry, kto|ré nie sú zá|zna|my: ${count}.`,
    importUnplaceable: (count: number, reasons: readonly string[]) =>
      `Ne|pri|da|né zá|zna|my z~DSJ2: ${count}. ${reasons.join(" ")}`,
    importCleanedAway: (count: number) =>
      `Vy|ne|cha|né, le|bo pra|vid|lo ma|za|nia zá|zna|mov z~na|sta|ve|ní by ich hneď vy|ma|za|lo: ${count}.`,
    importUntrue: (count: number) =>
      `Vy|ne|cha|né, le|bo ne|zod|po|ve|da|jú vý|sled|ku ulo|že|né|mu v~sú|bo|re: ${count}.`,
    notReplayFile: "To|to nie je sú|bor so zá|zna|mom DSJ2 (.rpl) ani sú|bor zá|zna|mov tej|to hry.",
    onlyForVisit: "Tento prehliadač nedovolí uložiť záznamy natrvalo: po zatvorení stránky zmiznú.",
    budgetFull: "Zá|zna|my už za|be|ra|jú ce|lé vy|hra|de|né mies|to. Na ulo|že|nie no|vých sta|čí vy|ma|zať star|šie.",
    notTrue: "Ten|to zá|znam ne|se|dí s~tou|to ver|ziou hry ale|bo je po|ško|de|ný, tak|že sa ne|dá po|zrieť.",
    hillMissing:
      "Mos|tík z~toh|to zá|zna|mu v~hre nie je: mos|tí|ky z~DSJ2 sa ob|ja|via po na|čí|ta|ní sú|bo|rov DSJ2 v~hlav|nom me|nu.",
    hillRetired:
      "Ten|to skok je z~pred|chá|dza|jú|ce|ho tva|ru mos|tí|ka, kto|rý už v~hre nie je, tak|že zá|znam sa ne|dá po|zrieť. Mô|žeš ho vy|ma|zať.",
    retiredHill: (hillLabel: string) => `${hillLabel} (starý tvar)`,
    rplExport: "Exportovať .rpl",
    rplExportLabel: (replay: string) => `Exportovať do súboru DSJ2 (.rpl): ${replay}`,
    rplTitle: "Záznam pre DSJ2",
    rplApproximate:
      "V~DSJ2 dá ten|to skok rov|na|ký vý|sle|dok, ale po|hy|by sko|ka|na (na|prí|klad po pá|de) mô|žu vy|ze|rať tro|chu inak.",
    rplExportSelected: (count: number) => `Exportovať označené do .rpl (${count})`,
    rplCheckingMany: (done: number, all: number) => `Kon|tro|lu|jem sko|ky pre sú|bo|ry DSJ2: ${done} z~${all}…`,
    rplExportedMany: (
      files: number,
      outcome: "shared" | "downloaded",
      counts: { approximate: number; unfit: number; ownHills: number },
    ) =>
      [
        `${outcome === "shared" ? "Po|čet zdie|ľa|ných sú|bo|rov .rpl" : "Pri|pra|ve|né sú|bo|ry .rpl"}: ${files}${files > 1 ? " (v~ar|chí|ve .zip)" : ""}.${outcome === "shared" ? "" : " Pre|hlia|dač ich ulo|ží ale|bo sa opý|ta, kam ich ulo|žiť."}`,
        counts.approximate > 0
          ? `S~ma|lým roz|die|lom v~po|hy|boch sko|ka|na, pri rov|na|kom vý|sled|ku: ${counts.approximate}.`
          : "",
        counts.unfit > 0 ? `Ne|da|lo sa za|pí|sať: ${counts.unfit}.` : "",
        counts.ownHills > 0 ? `Vy|ne|cha|né, le|bo sú z~vlast|ných mos|tí|kov: ${counts.ownHills}.` : "",
        "V~DSJ2 ich ot|vo|ríš, keď bu|dú v~prie|čin|ku hry.",
      ]
        .filter((part) => part !== "")
        .join(" "),
    rplNoneFit: (unfit: number, ownHills: number) =>
      [
        "Ani je|den z~ozna|če|ných sko|kov sa ne|dá za|pí|sať ako .rpl.",
        unfit > 0 ? `Ne|zmes|tia sa do sú|bo|ru DSJ2: ${unfit}.` : "",
        ownHills > 0 ? `Z~vlast|ných mos|tí|kov, kto|ré DSJ2 ne|poz|ná: ${ownHills}.` : "",
      ]
        .filter((part) => part !== "")
        .join(" "),
    keepForGood: "Uložiť natrvalo",
    rplExported: {
      shared: "Sú|bor .rpl je zdie|ľa|ný. V~DSJ2 ho ot|vo|ríš, keď bu|de v~prie|čin|ku hry.",
      downloaded:
        "Sú|bor .rpl je pri|pra|ve|ný: pre|hlia|dač ho ulo|ží ale|bo sa opý|ta, kam ho ulo|žiť. V~DSJ2 ho ot|vo|ríš, keď bu|de v~prie|čin|ku hry.",
      cancelled: "",
    },
    rplUnfit:
      "Ten|to skok sa ne|dá za|pí|sať ako .rpl: do sú|bo|ru DSJ2 sa ne|zmes|tia všet|ky stla|če|nia, na kto|ré sko|kan re|a|go|val (na|prí|klad od|raz sa|mot|ným pra|vým tla|čid|lom ale|bo dve sa|mos|tat|né stla|če|nia pri od|ra|ze).",
    rplUnfitMotion:
      "Ten|to skok sa ne|dá za|pí|sať ako .rpl. Do sú|bo|ru DSJ2 sa zmes|tí asi 15~s na|klá|ňa|nia (my|šou, pr|stom ale|bo ná|klo|nom) a~v~tom|to sko|ku tr|va|lo dlh|šie, na|prí|klad po pá|de.",
    rplUnfitDiffers: "Ten|to skok sa ne|dá za|pí|sať ako .rpl: sú|bor DSJ2 by pre|hral iný skok.",
  },

  gameFiles: {
    datOnly: "Dsj.dat je načítaný. Mostíky sú v Dsj.exe: stačí vybrať ešte tento súbor.",
    noExe: "Medzi vybranými súbormi nie je Dsj.exe.",
    loaded: (count: number) => `Počet načítaných mostíkov: ${count}.`,
    loadedWithNames: (count: number) => `Počet načítaných mostíkov: ${count}.`,
    loadedWithoutDat: (count: number) => `Počet načítaných mostíkov: ${count}. Vybraný Dsj.dat sa nepoužil.`,
    unreadable: "Súbory sa nepodarilo prečítať: nie sú to súbory DSJ2 verzie 2.10P alebo sú poškodené.",
  },

  hills: {
    title: "Vybrať mostík na tréning",
    own: "Vlastné mostíky",
    original: "Mostíky z DSJ2",
    kPoint: (kPointM: number) => `K${kPointM}`,
    recordWord: "rekord",
    recordShort: "R.",
    watchRecord: "Záznam",
    watchRecordLabel: (hillLabel: string) => `Záznam rekordu: ${hillLabel}`,
  },

  flags: {
    unknownCountry: "Neznáma krajina",
    // oxfmt-ignore
    countryName: {
      AT: "Rakúsko", AU: "Austrália", BE: "Belgicko", BY: "Bielorusko", CA: "Kanada", CH: "Švajčiarsko", CN: "Čína",
      CZ: "Česko", DE: "Nemecko", DK: "Dánsko", EE: "Estónsko", ENG: "Anglicko", FI: "Fínsko", FR: "Francúzsko",
      GB: "Veľká Británia", HU: "Maďarsko", IE: "Írsko", IS: "Island", IT: "Taliansko", JP: "Japonsko", KR: "Kórea",
      KZ: "Kazachstan", LT: "Litva", LV: "Lotyšsko", NL: "Nizozemsko", NO: "Nórsko", PL: "Poľsko", RU: "Rusko",
      SE: "Švédsko", SI: "Slovinsko", SK: "Slovensko", UA: "Ukrajina", US: "USA",
    },
  },

  settings: {
    title: "Nastavenia",
    language: "Jazyk",
    languageAuto: "podľa prehliadača",
    languageFailed: "Tento jazyk sa nepodarilo stiahnuť. S\u00a0pripojením pomôže načítať stránku znova.",
    signFont: "Písmo znakov",
    signFontName: { pixel: "pixelové", system: "zo zariadenia" },
    leanTilt: "Nakláňanie: telefónom",
    leanFinger: "Nakláňanie: prstom",
    touchAreaZones: "Dotyk: dve polia",
    touchAreaScreen: "Dotyk: celý displej",
    sensitivityGroup: "Citlivosť ovládania",
    sensitivityDown: "Menšia citlivosť",
    sensitivityUp: "Väčšia citlivosť",
    replays: {
      group: "Nastavenia záznamov",
      recent: (count: number) => (count === 0 ? "Ukladať posledné skoky: vyp." : `Ukladať posledné skoky: ${count}`),
      maxAge: "Mazať záznamy staršie ako (dni)",
      maxSize: "Mazať najstaršie, keď záznamy zaberajú viac ako (MB)",
      recordsStay:
        "Obe pravidlá mažú uložené a načítané záznamy aj posledné skoky; vek sa počíta odo dňa skoku. Rekordy mostíkov nemažú.",
      sliderOn: "Posuvník záznamu: zap.",
      sliderOff: "Posuvník záznamu: vyp.",
      sliderNote: "Posuvníkom pod obrazom záznamu sa dá presunúť na ľubovoľný okamih.",
      ghostOn: "Duch rekordu: zap.",
      ghostOff: "Duch rekordu: vyp.",
      ghostNote:
        "V tréningu skáče vedľa tvojho skokana priesvitný duch, ktorý opakuje rekord mostíka uložený na tomto zariadení.",
    },
    sensitivity: "Citlivosť: ",
    scenery: "Denná doba",
    sceneryName: { varied: "premenlivá", day: "deň", dusk: "súmrak", night: "noc" },
    weather: "Počasie",
    weatherName: {
      varied: "premenlivé",
      clear: "bez zrážok",
      snow: "sneženie",
      fog: "hmla",
      snowFog: "sneženie a hmla",
    },
    soundOn: "Zvuk: zap.",
    soundOff: "Zvuk: vyp.",
    soundSet: "Zvuky",
    soundSetName: { own: "nové", original: "pôvodné" },
    originalNeedsDat: (loadButton: string) =>
      `Pôvodné zvuky sú v súbore Dsj.dat, ktorý načítaš v hlavnom menu („${loadButton}“). Bez neho hrajú nové.`,
    originalDatIncomplete: "Načítaný Dsj.dat nemá všetky pôvodné zvuky. Bez nich hrajú nové.",
    ownVolumeGroup: "Hlasitosť nových zvukov",
    originalVolumeGroup: "Hlasitosť pôvodných zvukov",
    volumeDown: "Tichšie",
    volumeUp: "Hlasnejšie",
    volume: (volume: number) => `Hlasitosť: ${volume}%`,
    volumeTest: "Vyskúšať hlasitosť",
    originalImprovedOn: "Vylepšenia pôvodných zvukov: zap.",
    originalImprovedOff: "Vylepšenia pôvodných zvukov: vyp.",
    originalImprovedNote:
      "Počuť blikanie zeleného svetla na lavičke a pády sú hlasnejšie a počuť ich od nárazu na zem. Šum jazdy a letu je čistejší. Po vypnutí hra znie ako DSJ2.",
    hintsOn: "Nápovedy na mostíku: zap.",
    hintsOff: "Nápovedy na mostíku: vyp.",
    shortcuts: (keys: readonly string[], on: boolean) =>
      `Klávesy ${keys.slice(0, -1).join(", ")} a ${keys.at(-1) ?? ""} pri skoku: ${on ? "zap." : "vyp."}`,
    fullscreenOn: "Celá obrazovka: zap.",
    fullscreenOff: "Celá obrazovka: vyp.",
    vibrationOn: "Vibrácie: zap.",
    vibrationOff: "Vibrácie: vyp.",
    distancePrecision: "Presnosť dĺžky skoku",
    distancePrecisionName: { cm: "0,01 m", half: "0,5 m, ako v DSJ2" },
    halfMetresNote:
      "Príklad: skok dlhý 100,37 m. Pri 0,01 m ukazujú lišta skoku a tabuľka pretekov 100,37 m, pri 0,5 m ukazujú 100,0 m. Rekordy a zoznam záznamov vždy uvádzajú centimetre.",
    pointsRule: "Počítanie bodov",
    pointsRuleName: { centimetre: "po 1 cm", dsj2: "po 0,5 m, ako v DSJ2" },
    pointsRuleNote:
      "Príklad: skok dlhý 100,37 m na mostíku K90. Po 1 cm je za dĺžku 80,74 bodu, po 0,5 m, ako v DSJ2, 80,0 bodu. Rozbehnuté preteky sa dopočítajú tak, ako sa začali.",
    countVisitsOn: "Počítať moje návštevy: zap.",
    countVisitsOff: "Počítať moje návštevy: vyp.",
    countVisitsNote: "Zmena platí od ďalšieho načítania hry. Podrobnosti: „O hre“, časť „Súkromie“.",
    reportsOn: "Posielať hlásenia chýb: zap.",
    reportsOff: "Posielať hlásenia chýb: vyp.",
    reportsNote:
      "Keď je zapnuté, hra posiela Sentry krátke hlásenia o chybách. Zmena platí hneď. Podrobnosti: „O hre“, časť „Súkromie“.",
    tiltRefused: "Chýba súhlas s použitím senzora pohybu: skokana nakláňaš prstom.",
    browserFullscreen: "Režim celej obrazovky zapol prehliadač. Vypneš ho klávesom F11.",
  },

  outfit: {
    title: "Výstroj",
    colourOf: (part: string) => `Farba: ${part}`,
    savedNote: "Zmena sa uloží hneď.",
    part: { pants: "Nohavice", sleeves: "Rukávy", gloves: "Rukavice", helmet: "Prilba", skis: "Lyže" },
    swatch: [
      "čierna",
      "sivá",
      "olivová",
      "oranžová",
      "hnedá",
      "červená",
      "karmínová",
      "purpurová",
      "fialová",
      "modrá",
      "morská",
      "zelená",
    ],
    preview: "Náhľad skokana vo vybranom oblečení",
  },

  consent: {
    label: "Tvoje voľby o údajoch",
    summary: "Každá z~týchto vecí sa deje len po tvojom áno. Po nie funguje hra rovnako.",
    underAge: "Ak máš menej ako 16 rokov, rozhoduje rodič alebo opatrovník.",
    details: "Čo sa posiela, komu a~na ako dlho",
    reports: {
      question: "Posielať hlásenia chýb?",
      summary: "Keď sa niečo pokazí, firma Sentry dostane krátky opis chyby, bez uložených hier, mien a~súborov.",
    },
    visits: {
      question: "Počítať tvoje návštevy?",
      summary:
        "Skript od Cloudflare pošle adresu stránky, časy načítania a~názov prehliadača a~systému. Ukazuje to, koľko ľudí hrá.",
    },
    yes: "Áno",
    no: "Nie",
  },

  about: {
    title: "O hre",
    sections: [
      {
        title: "Čo je Telemark",
        text: "Telemark je hra v~skokoch na lyžiach do prehliadača. Fyzika skoku verne napodobňuje Deluxe Ski Jump~2 (verzia 2.10P pre DOS, 2001): vznikla na základe rozboru pôvodnej hry a~overuje sa oproti nej snímka po snímke. Grafika, rozhranie a~zvuk vznikli nanovo, v~duchu originálu.",
      },
      {
        title: "Poďakovanie",
        text: "Táto hra by bez Deluxe Ski Jump nevznikla. Jussi Koskela vytvoril hru, v~ktorej stačí niekoľko pohybov myšou na pocit letu a~o~každý meter treba bojovať. Na jeho mostíkoch vyrástla generácia hráčov, aj v~Poľsku. Ďakujeme.",
      },
      {
        title: "Deluxe Ski Jump 2",
        text: "Hra: Jussi Koskela (Mediamond). Fotografie: Kalevi Koskela. Poľský preklad verzie 2.10P: Piotr „V-\u2060car“ Wikarek.",
      },
      {
        title: "Telemark",
        text: "Maciej Budzyński. Kód pod licenciou GPL-3.0-or-later; písma Silkscreen a Fusion Pixel pod licenciou SIL Open Font License 1.1.",
      },
      {
        title: "Nezávislý projekt",
        text: "Telemark je nezávislý projekt, ktorý nie je spojený s~autormi ani vydavateľmi Deluxe Ski Jump. Súbory DSJ2 nie sú súčasťou hry Telemark: mostíky z~DSJ2 hra číta z~vlastnej kópie hráča.",
      },
    ],
    privacy: {
      title: "Súkromie",
      paragraphs: [
        "Za tu opísané údaje zodpovedá Maciej Budzyński (prevádzkovateľ). S~každou otázkou alebo žiadosťou píš na visvaya@disroot.org.",
        "Nastavenia, rekordy, záznamy a~súbory DSJ2 zostávajú v~prehliadači a~nikam sa neposielajú. Tam sa ukladajú aj tvoje odpovede o~hláseniach chýb a~počítaní návštev, s~dátumom a~verziou tohto textu.",
        "Hlásenia chýb a~počítanie návštev fungujú len v~hre zverejnenej na webe a~len potom, čo pri každom z~nich povieš áno. Právnym základom je tento súhlas (čl. 6 ods. 1 písm. a) GDPR). Nemusíš ho dať: bez neho funguje hra rovnako. Ak máš menej ako 16 rokov, rozhoduje rodič alebo opatrovník.",
        "Hlásenie chyby pomáha chybu nájsť a~opraviť. Obsahuje chybu a~miesto v~kóde, kde nastala, verziu hry, názov a~verziu prehliadača a~systému, otvorenú obrazovku a~čas. Neobsahuje uložené hry, nastavenia, mená, záznamy ani súbory, žiadne cookies a~žiadny záznam toho, čo robíš. Hra doň nedáva adresu IP a~žiada Sentry, aby ju nebralo zo spojenia; ako každý server však Sentry vidí, z~akej adresy hlásenie prichádza.",
        "Hlásenia dostáva Sentry: Functional Software, Inc., 45 Fremont Street, San Francisco, USA, ktoré ich spracúva pre prevádzkovateľa. Uchovávajú sa v~Európskej únii (Frankfurt, Nemecko) 30 dní. Sentry a~jeho ďalší sprostredkovatelia ich môžu spracúvať aj v~USA; opierajú sa pritom o~rámec na ochranu osobných údajov medzi EÚ a~USA, a~kde neplatí, o~štandardné zmluvné doložky Európskej komisie. Zmluva o~spracúvaní údajov: https://sentry.io/legal/dpa/",
        "Návštevy počíta Cloudflare Web Analytics, aby bolo vidieť, koľko ľudí hrá. Pri každom načítaní hry skript od Cloudflare prečíta v~prehliadači adresu stránky a~stránky, z~ktorej prichádzaš (bez časti za otáznikom), časy načítania a~názov a~verziu prehliadača a~systému a~pošle ich firme Cloudflare, Inc. v~USA; Cloudflare určí krajinu podľa adresy IP. Skript na zariadení nič neukladá a~Cloudflare uvádza, že návštevníkov medzi webmi nesleduje. Úplné údaje sa uchovávajú 7 dní a~ich vzorka až šesť mesiacov. Cloudflare ich môže spracúvať mimo Európskeho hospodárskeho priestoru na základe rámca na ochranu údajov alebo štandardných zmluvných doložiek: https://www.cloudflare.com/cloudflare-customer-dpa/",
        "Áno môžeš kedykoľvek vziať späť v~nastaveniach. Hlásenia sa prestanú posielať hneď, návštevy sa prestanú počítať od ďalšieho načítania hry; čo sa odoslalo predtým, zostáva zákonné. Môžeš žiadať o~prístup k~svojim údajom, ich opravu alebo vymazanie, obmedzenie spracúvania alebo kópiu na prenesenie inam. Hlásenie nikoho nemenuje, takže aby sa našlo to tvoje, napíš, kedy približne chyba nastala a~aká bola. Sťažnosť môžeš podať predsedovi poľského úradu na ochranu osobných údajov: Prezes Urzędu Ochrony Danych Osobowych, ul. Stanisława Moniuszki 1A, 00-014 Warszawa (uodo.gov.pl). O~tebe sa nič nerozhoduje automaticky a~neprebieha žiadne profilovanie.",
        "Výzva dňa uchováva na serveri meno v~tabuľke, skok s~jeho výsledkom, čas jeho začiatku a~odoslania a~kód vytvorený v~zariadení ešte 30 dní po dni skoku; tlačidlom „Vymazať moje výsledky“ na obrazovke výzvy ich odstrániš skôr. Meno a~výsledok v~tabuľke vidia všetci, pri opakovanom mene aj tri znaky vytvorené z~kódu, a~po skončení dňa si skok môže ktokoľvek prehrať. Počas dňa server pri kóde počíta využité pokusy. Sieťová adresa slúži iba na obmedzenie počtu požiadaviek a~neukladá sa. Server nepýta e-mail ani heslo.",
      ],
    },
  },

  install: {
    title: "Hra ako aplikácia",
    intro: "Telemark sa dá pridať na plochu telefónu alebo nainštalovať do počítača.",
    steps: [
      {
        title: "iPhone a iPad",
        text: "Otvor hru v Safari, ťukni na tlačidlo Zdieľať (štvorec so šípkou nahor), vyber „Pridať na plochu“ a potvrď „Pridať“.",
      },
      {
        title: "Android",
        text: "Otvor v Chrome menu (tri bodky) a vyber „Pridať na plochu“ alebo „Inštalovať aplikáciu“.",
      },
      {
        title: "Počítač: Chrome",
        text: "Klikni na ikonu inštalácie v paneli s adresou alebo otvor menu prehliadača a vyber inštaláciu stránky ako aplikácie.",
      },
      {
        title: "Počítač: Edge",
        text: "Otvor menu prehliadača (tri bodky), nájdi časť s aplikáciami a vyber inštaláciu tejto stránky ako aplikácie.",
      },
      {
        title: "Počítač: Brave",
        text: "Klikni na ikonu inštalácie v paneli s adresou.",
      },
      {
        title: "Počítač: Firefox (Windows: od verzie 143, vydanie z obchodu Microsoft od 150)",
        text: "Klikni na ikonu webových aplikácií v paneli s adresou a pridaj hru na panel úloh.",
      },
      {
        title: "Počítač: Safari (Mac, od macOS 14)",
        text: "Vyber v menu „Súbor“ a potom „Pridať do Docku“.",
      },
      {
        title: "Počítač: iné prehliadače",
        text: "Nie každý prehliadač v počítači inštaluje stránky: napríklad Opera to neumožňuje. Hra funguje aj v obyčajnej karte, bez inštalácie.",
      },
      {
        title: "Po inštalácii",
        text: "Hra sa spúšťa z vlastnej ikony, bez panela s adresou, a funguje bez internetu. Prvýkrát potrebuje pripojenie, aby sa celá stiahla.",
      },
    ],
    storageTitle: "Miesto v zariadení",
    storageUsed: (size: string) =>
      `Hra spolu s rekordmi, záznamami a načítanými súbormi teraz zaberá asi ${size} (podľa prehliadača).`,
    storageUnknown: "Tento prehliadač neuvádza, koľko miesta hra zaberá.",
    storageChecking: "Zisťujem…",
    removalTitle: "Odstránenie hry",
    removal: [
      {
        title: "iPhone a iPad",
        text: "Podrž ikonu hry na ploche a odstráň ju.",
      },
      {
        title: "Android",
        text: "Podrž ikonu hry a odinštaluj ju.",
      },
      {
        title: "Počítač: Chrome",
        text: "Otvor menu v okne hry, vyber odinštalovanie aplikácie Telemark a potvrď ho.",
      },
      {
        title: "Počítač: Edge",
        text: "Otvor adresu edge://apps, nájdi hru, otvor jej podrobnosti a odinštaluj ju.",
      },
      {
        title: "Počítač: Brave",
        text: "Otvor menu v okne hry a odinštaluj aplikáciu, alebo otvor adresu brave://apps a odinštaluj hru tam.",
      },
      {
        title: "Počítač: Firefox",
        text: "V poslednom otvorenom okne hry klikni v paneli s adresou na ikonu webových aplikácií: hra sa vráti do obyčajnej karty Firefoxu a zmizne z panela úloh.",
      },
      {
        title: "Počítač: Mac",
        text: "Odstráň Telemark z priečinka Aplikácie v domovskom priečinku (nájdeš ho vo Finderi).",
      },
      {
        title: "Rekordy a záznamy",
        text: "Po odstránení aplikácie môžu rekordy, záznamy a načítané súbory DSJ2 zostať. Zmiznú, keď v nastaveniach prehliadača vymažeš údaje tejto stránky.",
      },
    ],
  },

  howTo: {
    title: "Ako skákať",
    try: "Vyskúšať",
    steering: "Ovládanie",
    steeringName: {
      mouse: "myš a klávesnica",
      touch: "polia Ľ a P",
      screen: "celý displej",
      tilt: "nakláňanie telefónu",
    },
    stepTitles: ["Štart", "Odraz", "Let", "Telemark", "Dopad na obe nohy", "Ďalší skok", "Menu"],
    steps: {
      mouse: mouseSteps(true),
      touch: [
        "Keď ti vietor vyhovuje, ťukneš na pole Ľ a skokan sa rozíde. Na štart je 16 sekúnd.",
        "Tesne pred hranou stola ťukneš na polia Ľ a P naraz a po odraze prsty zdvihneš. S jedným poľom je odraz slabší.",
        "Posúvaš prst hore a dole po poli Ľ a skokan sa nakláňa. Prst tam môže zostať počas celého letu; môžeš ho aj zdvihnúť a priložiť znova.",
        `${TELEMARK} Tesne nad zemou ťukneš na pole P, najlepšie asi 0,4 sekundy pred dopadom. Druhé ťuknutie na P hneď po prvom dáva úzky telemark; čím dlhšia prestávka, tým širší.`,
        "Keď ťukneš na polia Ľ a P naraz, skokan dopadne na obe nohy. Pri veľmi dlhom skoku je to istejší dopad, ale známky za štýl sú nižšie.",
        "Keď sa objavia známky, ťukneš na pole Ľ a ideš na ďalší skok.",
        "Tlačidlo pauzy v rohu obrazovky otvára menu s nastaveniami a týmto návodom; hra vtedy stojí.",
      ],
      tilt: [
        "Keď ti vietor vyhovuje, ťukneš na displej a skokan sa rozíde. Na štart je 16 sekúnd.",
        "Tesne pred hranou stola ťukneš na displej dvoma palcami naraz a po odraze ich zdvihneš. S jedným palcom je odraz slabší.",
        "Telefón otáčaš k sebe a od seba a skokan sa nakloní o toľko, o koľko otočíš telefón. Keď telefón držíš nehybne, skokan zostane takto naklonený.",
        `${TELEMARK} Tesne nad zemou ťukneš na displej jedným palcom, najlepšie asi 0,4 sekundy pred dopadom. Druhý palec priložený hneď po prvom dáva úzky telemark; čím dlhšia prestávka, tým širší.`,
        "Keď priložíš dva palce naraz, skokan dopadne na obe nohy. Pri veľmi dlhom skoku je to istejší dopad, ale známky za štýl sú nižšie.",
        "Keď sa objavia známky, ťukneš na displej a ideš na ďalší skok.",
        "Tlačidlo pauzy v rohu obrazovky otvára menu s nastaveniami a týmto návodom; hra vtedy stojí.",
      ],
    },
    mouseWithoutLetters: mouseSteps(false),
    wholeScreen: {
      flight:
        "Posúvaš palec hore a dole kdekoľvek po displeji a skokan sa nakláňa. Palec tam môže zostať počas celého letu; môžeš ho aj zdvihnúť a priložiť znova. Jeden palec počas letu iba nakláňa.",
      telemark: `${TELEMARK} Jeden palec držíš na displeji a tesne nad zemou ťukneš na displej druhým palcom, najlepšie asi 0,4 sekundy pred dopadom. Druhé ťuknutie týmto palcom hneď po prvom dáva úzky telemark; čím dlhšia prestávka, tým širší.`,
    },
    competitionTitle: "Preteky",
    competition: [
      {
        title: "Súťaž",
        text: "Dve kolá. V druhom sa skáče v opačnom poradí, než sú výsledky prvého, takže vedúci pretekár skáče posledný.",
      },
      {
        title: "Svetový pohár",
        text: "Niekoľko súťaží na označených mostíkoch. Miesto v súťaži dáva body do pohára: 100, 80, 60, 50, 45, 40 a tak ďalej, až po 15 bodov za 16. miesto. Prvá súťaž má vyžrebované štartové poradie, ďalšie majú poradie opačné ako priebežné poradie pohára: líder štartuje posledný a skáče v žltom drese.",
      },
      {
        title: "Pohár družstiev",
        text: "Niekoľko súťaží družstiev na označených mostíkoch. Miesto družstva dáva body do pohára: 200, 160, 120 a 100. Na prvom mostíku je poradie družstiev vyžrebované, na ďalších je opačné ako priebežné poradie pohára a skokani vedúceho družstva skáču v žltých dresoch.",
      },
      {
        title: "Družstvá",
        text: "V pretekoch družstiev môžeš každé zo štyroch družstiev pomenovať, dať mená jeho štyrom skokanom a vybrať farby oblečenia: každú z piatich častí z dvanástich odtieňov, s náhľadom skokana. Názov môže mať najviac 16 znakov, ktoré hra vie vykresliť; iné znaky sa vynechajú a namiesto prázdneho názvu sa vráti predvolený. Začaté preteky si nechávajú názvy a farby z chvíle štartu; družstvo hráča bez vlastných farieb skáče v oblečení hráča.",
      },
      {
        title: "Rovnosť bodov v pohári",
        text: "Vyššie je pretekár alebo družstvo s väčším počtom víťazstiev, potom druhých miest a ďalších; pri úplnej zhode rozhoduje žreb, ako v pravidlách FIS. Počas pohára sa pretekári s rovnakými bodmi delia o miesto, v konečnom poradí má každý vlastné.",
      },
      {
        title: "Dopad súperov",
        text: "V nastaveniach pretekov: pri voľbe „ako v DSJ2“ sa súperi chystajú na dopad skoro, ako v origináli, a preto padajú častejšie. Pri voľbe „vylepšený“ dopadajú neskôr, ako dobrý hráč: padajú zriedkavejšie a skáču o niečo ďalej.",
      },
    ],
  },

  offline: {
    readiness: {
      preparing: "Pripravujem hru na hranie bez internetu.",
      ready: "Pripravené na hranie bez internetu.",
      unavailable: "Hranie bez internetu ešte nie je pripravené.",
    },
    cause: {
      "registration-refused":
        "Prehliadač nedovolil hru uložiť (možno je to súkromné okno alebo také nastavenie prehliadača).",
      "install-failed": "Súbory hry sa nepodarilo uložiť. Možno chýba pripojenie alebo miesto na disku.",
      "no-answer": "Prehliadač včas neodpovedal, či je hra uložená.",
      incomplete:
        "Časť súborov hry v pamäti prehliadača chýba (možno nie je dosť miesta na disku alebo boli údaje stránky vymazané).",
    },
    retry: {
      button: "Skúsiť znova",
      checking: "Kontrolujem…",
      ready: "Podarilo sa.",
      unavailable: "Stále nie je pripravené.",
    },
    reinstall: {
      button: "Nainštalovať hru nanovo",
      explanation: "Stránka sa načíta znova. Uložený stav, rekordy, záznamy a súbory DSJ2 zostanú.",
      reinstalling: "Inštalujem hru nanovo…",
      failed: "Hru sa nepodarilo nainštalovať nanovo: môžeš to skúsiť ešte raz.",
    },
    detail: (detail: string) => `Podrobnosti: ${detail}`,
    updateWaiting: (version: string | null) =>
      `${version === null ? "Je tu no|vá ver|zia hry." : `Je tu no|vá ver|zia hry: ${version}.`} Na|in|šta|lu|je sa, keď hru úpl|ne za|tvo|ríš (všet|ky ok|ná a~v~te|le|fó|ne aj apli|ká|ciu v~pre|pí|na|či apli|ká|cií) a~spus|tíš ju zno|va.`,
    updateFound: (version: string | null) =>
      version === null ? "Je tu no|vá ver|zia hry." : `Je tu no|vá ver|zia hry: ${version}.`,
    slowWay: "Mô|žeš tiež za|tvo|riť všet|ky ok|ná hry a~spus|tiť ju zno|va.",
    updatedElsewhere: "Hra sa ak|tu|a|li|zo|va|la v~inom ok|ne: v~tom|to ok|ne bu|de no|vá ver|zia po ob|no|ve|ní.",
    reload: "Obnoviť",
    installNow: "Nainštalovať teraz",
    installing: "In|šta|lu|jem…",
    installFailed: "In|šta|lá|cia sa ne|po|da|ri|la: mô|žeš to skú|siť ešte raz.",
    check: {
      normalLabel: (version: string) => `Skontrolovať aktualizácie: verzia ${version}`,
      currentText: (version: string) => `${version}, najnovšia`,
      currentLabel: (version: string) => `Skontrolovať znova: verzia ${version} je najnovšia`,
      waitingText: (version: string | null) => (version === null ? "nová verzia" : `nová ${version}`),
      waitingLabel: (version: string | null) =>
        version === null ? "Otvoriť: je dostupná nová verzia hry" : `Otvoriť: je dostupná nová verzia ${version}`,
      checking: "Kontrolujem…",
      found: "Je tu nová verzia hry. Sťahujem ju.",
      downloadFailed: "Novú verziu sa nepodarilo stiahnuť: môžeš to skúsiť neskôr.",
      saving: "Hra sa ešte ukladá.",
      unreachable: "Bez pripojenia: teraz sa to nedá overiť.",
      unsaved: "Hra ešte nie je uložená: najprv „Skúsiť znova“.",
      unavailable: "Tento prehliadač to nedovolí overiť.",
    },
    updateDialog: {
      title: "Nová verzia",
      body: (current: string) => `Máš ${current}. Hra sa znova načíta. Uložené hry, rekordy a záznamy zostanú.`,
      installButton: "Aktualizovať",
      whatsNew: "Čo je nové",
      later: "Neskôr",
      close: "Zavrieť",
    },
  },

  jumpScreen: {
    pause: "Pauza a nastavenia",
    pauseTitle: "Pauza",
    menuName: "Menu skoku",
    pauseKey: "esc: pauza",
    pauseKeyName: "esc: pauza, pauza a nastavenia",
    canvas: (hillLabel: string, controls: ControlScheme, contest = false, letters = true) => {
      const next = contest ? "ďalej" : "ešte raz";
      const how = {
        mouse: `Ľavé tlačidlo myši${letters ? " alebo Z" : ""}: štart; obe tlačidlá${letters ? " alebo Z a X" : ""}: odraz; myš alebo šípky: náklon; tlačidlo tesne nad zemou: telemark; rýchlo druhé tlačidlo: úzky telemark; obe naraz: dopad na obe nohy; po skoku ľavé tlačidlo${contest || !letters ? "" : " alebo R"}: ${next}${letters ? "; P: záznam; S: uloženie skoku" : ""}; v zázname medzerník alebo kliknutie: pauza; Esc: menu s nastaveniami a návodom.`,
        touch: `Pole Ľ: štart a náklon posúvaním prsta; polia Ľ a P naraz: odraz; pole P tesne nad zemou: telemark; rýchlo druhé P: úzky telemark; polia Ľ a P naraz: dopad na obe nohy; po skoku pole Ľ: ${next}; v zázname ťuknutie na obraz: pauza; tlačidlo pauzy: menu s nastaveniami a návodom.`,
        screen: `Ťuknutie na displej: štart; dva palce naraz: odraz; posúvanie palca: náklon; jeden palec na displeji a druhý tesne nad zemou: telemark; rýchlo druhé ťuknutie: úzky telemark; dva palce naraz: dopad na obe nohy; po skoku ťuknutie na displej: ${next}; v zázname ťuknutie na obraz: pauza; tlačidlo pauzy: menu s nastaveniami a návodom.`,
        tilt: `Ťuknutie na displej: štart; dva palce naraz: odraz; nakláňanie telefónu: náklon; jeden palec tesne nad zemou: telemark; rýchlo druhý palec: úzky telemark; dva palce naraz: dopad na obe nohy; po skoku ťuknutie na displej: ${next}; v zázname ťuknutie na obraz: pauza; tlačidlo pauzy: menu s nastaveniami a návodom.`,
      };
      return `Skok na mostíku ${hillLabel}. ${how[controls]}`;
    },
    resume: "Vrátiť sa do hry",
    continue: "Ďalej",
    held: (touch: boolean) => `Pauza. Po ${touch ? "ťuknutí" : "kliknutí"} skáčeš ďalej.`,
    resumeKey: " (Esc)",
    again: "Ešte raz",
    againKey: " (R)",
    watchKey: " (P)",
    keepKey: " (S)",
    changeHill: "Zmeniť mostík",
    scenery: "Prostredie",
    exit: "Hlavné menu",
    replay: {
      watch: "Pozrieť posledný skok",
      speed: (speed: string) => `Tempo: ${speed}`,
      fromStart: "Od začiatku",
      end: "Vrátiť sa ku skákaniu",
      resume: "Vrátiť sa k záznamu",
      other: "Vrátiť sa k záznamom",
      jumpHere: "Skákať na tomto mostíku",
      keepLast: "Uložiť posledný skok",
      notYet: "Skok si pozrieš a uložíš, keď skokan zastane v dojazde.",
      position: "Okamih záznamu",
      positionValue: (now: string, total: string) => `${now} s z ${total} s`,
      positionShort: (now: string, total: string) => `${now} / ${total}\u00a0s`,
      positionAt: (seconds) => `${seconds} s`,
      keptLast: "Posledný skok je uložený na obrazovke „Záznamy“.",
      alreadyKept: "Tento skok je už uložený.",
    },
    tiltQuestion: "Nakláňať skokana nakláňaním telefónu? Prehliadač požiada o prístup k senzoru pohybu.",
    tiltYes: "Áno, telefónom",
    tiltNo: "Nie, prstom",
    tiltNoSensor: "Telefón neudáva náklon: tentoraz nakláňaš prstom.",
    turnLandscape: "Keď otočíš telefón na šírku, bude na skok viac miesta.",
    padKey: { left: "Ľ", right: "P" },
    padName: (label: string, shown: readonly string[]) => `${label}. ${shown.join(", ")}`,
    leftPadHints: ["Nakloň", "posuň prstom"],
    rightPadHints: ["Dosadni", "1 prst: telemark, 2: na obe nohy"],
    leftPadTilt: "Ľavá polovica displeja: prvý palec na displeji je ľavé tlačidlo, druhý je pravé",
    leftPad: "Ľavé tlačidlo: štart a odraz; počas letu posúvanie hore a dole nakláňa skokana",
    rightPadTilt: "Pravá polovica displeja: prvý palec na displeji je ľavé tlačidlo, druhý je pravé",
    rightPad: "Pravé tlačidlo: odraz spolu s ľavým; počas letu telemark a spolu s ľavým dopad na obe nohy",
  },

  announcement: {
    jumpStarted: "Skok sa začal.",
    replayStarted: "Záznam skoku. Kliknutie alebo ťuknutie na obraz: pauza, Esc: menu.",
    replayOver: {
      own: "Koniec záznamu. Kliknutie alebo ťuknutie na obraz: nový skok.",
      original: "Koniec záznamu. Kliknutie alebo ťuknutie na obraz: menu.",
    },
    replayReady: {
      mouse: "Skok si pozrieš klávesom P a uložíš klávesom S.",
      touch: "Skok si pozrieš a uložíš v menu.",
      tilt: "Skok si pozrieš a uložíš v menu.",
    },
    nextJump: {
      mouse: "Ľavé tlačidlo alebo R: ešte raz.",
      mouseWithoutLetters: "Ľavé tlačidlo: ešte raz.",
      touch: "Pole Ľ: ešte raz.",
      tilt: "Ťuknutie na displej: ešte raz.",
    },
    contestNext: {
      mouse: "Ľavé tlačidlo: ďalej.",
      touch: "Pole Ľ: ďalej.",
      tilt: "Ťuknutie na displej: ďalej.",
    },
    contestOver: "Kliknutie alebo ťuknutie na obraz: ďalej.",
    record: "Nový rekord na tomto zariadení.",
    disqualified: (reason: string) => `Diskvalifikácia: ${reason}`,
    distance: (distance: string) => `${distance} metra`,
    landing: (distance: string) => `Dopad: ${distance}`,
    fall: (distance: string) => `Pád: ${distance}`,
    notes: (notes: string) => `Známky: ${notes}.`,
    points: (points: string) => `Výsledok: ${points} bodu.`,
  },

  hud: {
    playerName: "HRÁČ 1",
    newRecord: "NOVÝ REKORD NA TOMTO ZARIADENÍ!",
    recordNew: (distance: string) => `NOVÝ: ${distance} ｍ`,
    recordOld: (distance, author) =>
      author !== undefined && author !== "" ? `STARÝ: ${distance} m, ${author}` : `STARÝ: ${distance} m`,
    recordSave: {
      saving: "UKLADÁM...",
      saved: "ULOŽENÝ",
      visit: "ZMIZNE PO ZATVORENÍ STRÁNKY",
      failed: "NEPODARILO SA HO ULOŽIŤ",
    },
    startIn: (seconds) => `Štart o ${seconds} s`,
    neededToLead: (points: string, distance: string) => `NA VEDENIE: ${points} ｐｔ (= ${distance} ｍ)`,
    contestFirst: (distance, points) => `Skok 1: ${distance}, ${points}`,
    contestSum: (points) => `Spolu ${points} b.`,
    contestPlace: (place, jumps) => `${place}. miesto po ${jumps} ${jumps === 1 ? "skoku" : "skokoch"}`,
    contestTotal: (points: string, place: number) => `${points} (${place})`,
    disqualified: (reason: string) => `DISKV. ${reason}`,
    distance: (distance: string) => `${distance}\u2009ｍ`,
    speed: (speed: string) => `${speed}\u2009ｋｍ／ｈ`,
    points: (points: string) => `${points}\u2009ｐｔ`,
    replay: (speed: string) => `ZÁZNAM ${speed}`,
    replayPaused: (speed: string) => `ZÁZNAM ${speed}: PAUZA`,
    phase: {
      crash: "PÁD",
      gate: "LAVIČKA",
      inrun: "NÁJAZD",
      takeoff: "ODRAZ",
      flight: "LET",
      landing: "DOPAD",
      outrun: "DOJAZD",
    },
    prompts: {
      mouse: {
        replay: "KLIKNI: PAUZA   ESC: MENU",
        replayMenu: "KLIKNI: MENU",
        nextJump: "KLIKNI: EŠTE RAZ   ESC: MENU",
        onward: "KLIKNI: ĎALEJ   ESC: MENU",
        replayReady: "P: POZRI · S: ULOŽ",
        start: "ĽAVÉ TLAČIDLO: ŠTART",
        takeoff: "OBE TLAČIDLÁ NA HRANE STOLA",
        lean: "MYŠ: NÁKLON",
        telemark: "TLAČIDLO TESNE NAD ZEMOU: TELEMARK",
        width: "RÝCHLO DRUHÉ TLAČIDLO: ÚZKY TELEMARK",
        twoFeet: "OBE NARAZ: NA OBE NOHY",
      },
      touch: {
        replay: "ŤUKNI NA OBRAZ: PAUZA",
        replayMenu: "ŤUKNI NA OBRAZ: MENU",
        nextJump: "Ľ: EŠTE RAZ",
        onward: "Ľ: ĎALEJ",
        replayReady: "V MENU: POZRI ALEBO ULOŽ SKOK",
        start: "Môžeš štartovať",
        takeoff: "Ľ+P NA HRANE: ODRAZ",
        lean: "ŤAHAJ V POLI Ľ: NÁKLON",
        telemark: "P TESNE NAD ZEMOU: TELEMARK",
        width: "RÝCHLO ZNOVA P: ÚZKY TELEMARK",
        twoFeet: "Ľ+P: NA OBE NOHY",
      },
      screen: {
        lean: "POSÚVAJ PALEC: NÁKLON",
        telemark: "DRUHÝ PALEC NAD ZEMOU: TELEMARK",
        width: "RÝCHLO ZNOVA: ÚZKY TELEMARK",
      },
      tilt: {
        replay: "ŤUKNI NA OBRAZ: PAUZA",
        replayMenu: "ŤUKNI NA OBRAZ: MENU",
        nextJump: "ŤUKNI NA DISPLEJ: EŠTE RAZ",
        onward: "ŤUKNI NA DISPLEJ: ĎALEJ",
        replayReady: "V MENU: POZRI ALEBO ULOŽ SKOK",
        start: "Môžeš štartovať",
        takeoff: "DVA PALCE NA HRANE: ODRAZ",
        lean: "NAKLÁŇAJ TELEFÓN: NÁKLON",
        telemark: "PALEC TESNE NAD ZEMOU: TELEMARK",
        width: "RÝCHLO DRUHÝ: ÚZKY TELEMARK",
        twoFeet: "DVA PALCE NARAZ: NA OBE NOHY",
      },
    },
  },

  diagnostics: {
    rate: (framesPerS: string, versionLabel: string) => `${framesPerS} sn./s · ${versionLabel}`,
    interval: (spread: string) => `snímka ${spread} ms`,
    cost: (sim: string, draw: string) => `simul. ${sim} · vykr. ${draw} ms`,
    losses: (dropped: string, long: number) => `stratené kroky ${dropped} · dlhé snímky ${long}`,
  },
};
