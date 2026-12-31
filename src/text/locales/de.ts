import type { ControlScheme } from "../../render/jump-view-model";
import type { Messages } from "../messages";
import { pluralIn } from "../plural";

const plural = pluralIn("de");
const competitions = (count: number): string => `${count} Springen`;
const wins = (count: number): string => `${count} ${plural(count, { one: "Sieg", other: "Siege" })}`;
const points = (count: number): string => plural(count, { one: "Punkt", other: "Punkte" });
const replayWord = (count: number): string => plural(count, { one: "Wiederholung", other: "Wiederholungen" });
const recordWord = (count: number): string => plural(count, { one: "des Rekords", other: "der Rekorde" });
const dayCount = (count: number): string => `${count}\u00a0${plural(count, { one: "Tag", other: "Tage" })}`;
const minuteCount = (count: number): string => `${count}\u00a0${plural(count, { one: "Minute", other: "Minuten" })}`;

const TELEMARK = "Telemark ist die Landung, bei der ein Fuß vor dem anderen steht.";

const mouseSteps = (letters: boolean): readonly string[] => [
  `Wenn dir der Wind passt, klickst du mit der linken Maustaste${letters ? " (oder drückst Z)" : ""}, und der Springer fährt los. Für den Start bleiben 16 Sekunden.`,
  `Kurz vor der Tischkante drückst du beide Maustasten zugleich${letters ? " (oder Z und X)" : ""} und lässt sie nach dem Absprung los. Mit nur einer Taste wird der Absprung schwächer.`,
  "Du bewegst die Maus zu dir und von dir weg, um die Vorlage des Springers zu ändern; dasselbe geht mit den Pfeiltasten nach oben und unten.",
  `${TELEMARK} Kurz über dem Boden drückst du die linke oder rechte Taste, am besten etwa 0,4 Sekunden vor der Landung. Folgt die zweite Taste sofort auf die erste, wird der Telemark schmal; je länger die Pause, desto breiter.`,
  "Wenn du beide Tasten zugleich drückst, landet der Springer auf beiden Beinen. Bei sehr weiten Sprüngen ist das sicherer, aber die Haltungsnoten sind niedriger.",
  `Wenn die Noten erscheinen, klickst du mit der linken Taste${letters ? " (oder drückst R)" : ""} und kommst zum nächsten Sprung. Wenn der Springer im Auslauf stehen bleibt, ${letters ? "zeigt die Taste P die Wiederholung, und S speichert sie" : "kannst du den Sprung im Menü ansehen und speichern"}. In der Wiederholung hält die Leertaste oder ein Klick ins Bild sie an und setzt sie fort.`,
  "Esc öffnet das Menü mit den Einstellungen und dieser Anleitung; das Spiel steht dann still. Den Vollbildmodus schaltest du im Menü oder mit F11 im Browser ein.",
];

export const messages: Messages = {
  appName: "Telemark",
  version: (version: string) => `Version ${version}`,
  back: "Zurück",

  screenBar: {
    hillOfDay: "Schanze des Tages",
    record: "Bestweite",
    jumper: "Springer",
    save: "Speichern",
    onThisDevice: "Auf diesem Gerät",
    notStored: "Nichts wird gespeichert",
    used: "Belegt",
    usedOf: (used: string, budget: string) => `${used} von ${budget}`,
    newHill: "Neue Schanze",
    atTime: (time: string) => `um\u00a0${time}\u00a0Uhr`,
    next: "Nächster",
    winner: "Sieger",
    version: "Spielversion",
    event: (n: number, of: number) => `${n} von ${of}`,
    starts: (name: string) => `startet ${name}`,
    nextEvent: (hill: string, n: number, of: number) => `${hill}, ${n} von ${of}`,
    state: "Status",
    offline: "ohne Internet",
    replays: "Wieder\u00adholun\u00adgen",
  },
  fileNotRead: "Die gewählte Datei ließ sich nicht lesen. Du kannst sie noch einmal wählen.",
  nameLettersMissing:
    "Solche Buchstaben oder Zeichen hat das Spiel nicht: Du kannst den Namen in lateinischer Schrift schreiben.",
  hillLabel: (name: string, kPointM: number) => `${name} K${kPointM}`,
  fallbackHill: (number: number) => `Schanze ${number}`,
  townHills: ["Zakopane 1", "Zakopane 2", "Karpacz", "Wisła", "Szczyrk"],
  ownHills: {
    "own-3": "Übung",
    "own-14": "Hasenberg",
    "own-15": "Lichtung",
    "own-16": "Heide",
    "own-17": "Frost",
    "own-18": "Sonnenhang",
    "own-19": "Abendrot",
    "own-20": "Eishang",
    "own-21": "Föhn",
    "own-22": "Falke",
    "own-23": "Adler",
    "own-24": "Tanne",
    "own-25": "Grat",
    "own-26": "Felsturm",
    "own-27": "Gämse",
    "own-28": "Joch",
    "own-29": "Fichte",
    "own-30": "Gipfel",
    "own-31": "Lawine",
    "own-32": "Sturm",
    "own-33": "Gletscher",
    "own-34": "Donner",
    "own-35": "Riese",
  },

  format: { decimalSeparator: ",", dateLocale: "de-DE" },
  punctuation: { list: ", ", notes: "; ", sentenceEnd: ".", sentenceGap: " ", parts: " · " },
  fileNames: { replay: "wiederholung", replays: "wiederholungen", contest: "wettkampf" },
  page: {
    loading: "Telemark: Das Spiel wird geladen. Falls diese Meldung nicht verschwindet,",
    reload: "lade die Seite neu",
    oldBrowser:
      "Dieser Browser ist zu alt für Telemark. Das Spiel läuft in Chrome und Edge ab Version 109, in Firefox ab Version 113 und in Safari ab Version 16.4: Aktualisiere den Browser oder öffne das Spiel in einem anderen.",
    noScript: "Telemark braucht JavaScript, und in diesem Browser ist es ausgeschaltet.",
  },

  pageTitle: {
    hills: "Schanzenwahl",
    outfit: "Outfit",
    howTo: "So wird gesprungen",
    install: "Spiel als App",
    about: "Über das Spiel",
    settings: "Ein\u00adstel\u00adlungen",
    replays: "Wieder\u00adholun\u00adgen",
    more: "Mehr",
    privacy: "Datenschutz",
    competitionSetup: "Wettkampf",
    competition: (hillLabel: string) => `Wettkampf: ${hillLabel}`,
    cupStandings: "Weltcup: Gesamtwertung",
    cupEnd: "Weltcup: Endstand",
    teamCupStandings: "Teamcup: Gesamtwertung",
    teamCupEnd: "Teamcup: Endstand",
    jump: (hillLabel: string) => `Sprung: ${hillLabel}`,
    withApp: (screen: string, app: string) => `${screen} · ${app}`,
  },

  disqualificationReasons: {
    timeout: "Startzeit vorbei",
    earlyTakeoff: "Absprung zu früh",
  },

  menu: {
    homage: { before: "Angelehnt an ", original: "Deluxe Ski Jump 2", after: " (Mediamond, Jussi Koskela)" },
    navigation: "Hauptmenü",
    training: "Training",
    challenge: "Tägliche Heraus\u00adforde\u00adrung",
    multiplayer: "Mehrspieler",
    replays: "Wieder\u00adholun\u00adgen",
    outfit: "Outfit",
    settings: "Ein\u00adstel\u00adlungen",
    howTo: "So wird gesprungen",
    install: "Spiel als App",
    about: "Über das Spiel",
    more: "Mehr",
    loadFiles: "DSJ2-Dateien laden",
    quit: "Spiel beenden",
    quitRefused: (mac: boolean) =>
      `Das Spiel kann die|sen Tab nicht selbst schlie|ßen. Du schließt ihn mit dem Kreuz oder mit ${mac ? "Cmd+W" : "Strg+W"}, und den Voll|bild|mo|dus ver|lässt du mit ${mac ? "Ctrl+Cmd+F" : "F11"}.`,
    originalCount: (count: number) => `Schanzen aus DSJ2: ${count}. `,
    filesRemembered: (withExe: boolean, withDat: boolean) =>
      `Dateien (${[withExe && "Dsj.exe", withDat && "Dsj.dat"].filter(Boolean).join(", ")}) in diesem Browser gemerkt.`,
    filesNotRemembered:
      "Dieser Browser kann sie sich nicht merken: Nach dem Schließen der Seite musst du sie erneut wählen.",
    filesForgotten: "Die gemerkten DSJ2-Dateien wurden aus dem Spiel entfernt.",
    filesNotForgotten:
      "Der Browser hat die gemerkten DSJ2-Dateien nicht entfernt. Nach erneutem Laden des Spiels kann man es noch einmal versuchen.",
    forgetFiles: "Gemerkte DSJ2-Dateien aus dem Spiel entfernen",
    notPersistent: "Der Browser lässt kein Speichern zu: Rekorde verschwinden beim Schließen der Seite.",
    replaysNotStored:
      "Die Wiederholungen ließen sich nicht speichern: Neue können beim Schließen der Seite verschwinden.",
  },

  rooms: {
    loader: {
      waiting: "Räume werden geladen…",
      failed: "Die Räume konnten nicht geladen werden. Mit einer Verbindung kannst du es noch einmal versuchen.",
    },
  },

  more: {
    filesHelp:
      "Die Schanzen aus DSJ2 stecken in der Datei Dsj.exe aus deiner Kopie des Spiels. Die Dateien bleiben im Browser, nichts wird verschickt.",
    homage:
      "Telemark folgt Deluxe Ski Jump 2. Jussi Koskela schuf ein Spiel, in dem wenige Mausbewegungen genügen, um den Flug zu spüren.",
    dsj2: "DSJ2",
    dsj2Site: "mediamond.fi",
    dsj2Label: "Deluxe Ski Jump 2, Mediamond-Website, wird im Browser geöffnet",
    sourceCode: "Quellcode",
    sourceCodeHost: "GitHub",
    sourceCodeLabel: "Quellcode auf GitHub, wird im Browser geöffnet",
  },

  turns: {
    subtitle: "Wer springt?",
    note: "Abwechselnd, auf einem Gerät",
    pickNote: "Die Auswahl bestimmt, wer springt. Ein Name öffnet den Anzug des Springers.",
    rounds: "Durchgänge",
    noRivals: "keine",
    start: "Los geht es",
    playerCount: (count: number) => `${count} ${plural(count, { one: "Spieler", other: "Spieler" })}`,
    needTwo: "Zum Spielen sind mindestens zwei Spieler nötig.",
    jumpOf: (n: number, of: number) => `Sprung ${n} von ${of}`,
    nowJumps: "Jetzt springt",
    leads: "Führt",
    leaderScore: "Punkte der Führung",
    toLead: "Bis zur Führung",
    handOverPhone: "Telefon weitergeben",
    handOverSeat: "Platz weitergeben",
    jump: "Springen",
    table: "Tabelle",
    finalNote: "Endergebnis nach 2 Durchgängen",
    rematch: "Revanche",
    changePlayers: "Zusammensetzung ändern",
    longest: "Weitester Sprung",
    noJumps: "Keine Sprünge",
    loading: "Wird geladen…",
    loadError:
      "Das Spiel konnte nicht geladen werden. Mit einer Internetverbindung kannst du es noch einmal versuchen.",
  },
  competition: {
    kinds: { individual: "Einzel", team: "Team" },
    teams: "Teams",
    teamName: (number: number) => `Team ${number}`,
    lastTeam: "Im Wettkampf muss mindestens ein Team starten.",
    teamControl: "Ganzes Team",
    teamControls: { player: "Spieler", cpu: "Computer", mixed: "gemischt" },
    memberControls: { player: "Spieler", cpu: "Computer" },
    country: "Land",
    noCountry: "keins",
    controlLabel: (who: string) => `Steuerung: ${who}`,
    memberNameLabel: (who: string) => `Name des Springers: ${who}`,
    defaultColours: "Standardfarben",
    defaultColoursOf: (team: string) => `Standardfarben: ${team}`,
    swatchOf: (who: string, part: string, colour: string) => `${who}, ${part}: ${colour}`,
    previewOf: (who: string) => `Vorschau des Springers im gewählten Outfit: ${who}`,
    teamWatchCpu: "Computersprünge ansehen",
    teamSummary: (count: number) => competitions(count),
    secondRound: "Zweiter Durchgang",
    secondRounds: {
      fis: "letztes Team zuerst (FIS)",
      original: "wie im 1. Durchgang (DSJ2)",
    },
    hills: "Schanzen",
    ownHills: "Eigene",
    originalHills: "Aus DSJ2",
    selectAllHills: "Alle auswählen",
    clearHills: "Abwählen",
    noHill: "Für einen Wettkampf braucht es mindestens eine Schanze.",
    doubleCup: "Doppelcup",
    doubleCupNote: (on: boolean) =>
      on
        ? "Auf jeder ausgewählten Schanze gibt es zwei Springen: zuerst auf allen der Reihe nach, dann noch einmal in derselben Reihenfolge."
        : "Auf jeder ausgewählten Schanze gibt es ein Springen. Mit dem Doppelcup sind es zwei, in derselben Reihenfolge der Schanzen.",
    summary: (count: number) => competitions(count),
    classification: "Gesamtwertung",
    toCupEnd: "Endstand",
    cupTitle: "Weltcup",
    teamCupTitle: "Teamcup",
    cupAfter: (n: number, of: number) => `Nach ${n} von ${of} Springen`,
    eventCount: (count: number) => competitions(count),
    cupNext: "Nächster Wettkampf",
    cupPoints: "Punkte",
    cupLastPoints: "Zuletzt",
    cupGained: (gained: number) => (gained === 0 ? "0" : `+${gained}`),
    leader: "führend",
    repeat: "Wettkampf wiederholen",
    cupTableName: "Weltcup-Wertung",
    teamCupTableName: "Teamwertung",
    skippedPlaces: "übersprungene Plätze",
    yourRow: "deine Zeile",
    wholeTable: "Ganze Tabelle",
    less: "Weniger",
    wholeStandings: "Gesamtwertung",
    placeNamed: (place: number) => `Platz ${place}.`,
    teamJumps: "Sprünge des Teams",
    podium: "Podium",
    podiumEntry: (place: number, name: string, total: number, won: number) =>
      `${place}. Platz: ${name}, ${total} ${points(total)}, ${wins(won)}`,
    podiumWins: (won: number) => wins(won),
    cupPointsText: (total: number) => `${total} Pkt.`,
    players: "Spieler",
    playerName: (number: number) => `Spieler ${number}`,
    cpus: "Gegner",
    levels: ["am schwächsten", "schwach", "mittel", "gut", "super", "zufällig"],
    levelLabel: (name: string) => `Stufe: ${name}`,
    takesPart: (name: string) => `${name} startet`,
    watchCpu: "Sprünge der Gegner ansehen",
    disqualificationRule: "Dis\u00adquali\u00adfika\u00adtion",
    disqualificationRules: {
      original: "Straf\u00adpunkte (DSJ2)",
      fis: "0 Punkte im Durchgang (FIS)",
    },
    rivalLanding: "Landung der Gegner",
    rivalLandings: {
      original: "wie in DSJ2",
      improved: "verbessert",
    },
    start: "Starten",
    nobody: "Im Wettkampf muss mindestens ein Springer starten.",
    boardTitle: "Springen",
    round: (round: number) => `${round}. Durchgang`,
    teamRound: (round: number) => `Durchgang ${round}`,
    afterRoundShort: (round: number) => `Nach Durchgang ${round}`,
    afterRound: (round: number) => `Ergebnisse nach dem ${round}. Durchgang`,
    finalTitle: "Endwertung",
    next: (name: string) => `Weiter: ${name} springt`,
    nextRound: "Nächster Durchgang",
    menu: "Menü",
    leaveJump: "Wettkampf verlassen",

    abandonQuestion: "Wettkampf verlassen?",
    abandonLeave: "Verlassen",
    abandonEnd: "Wettkampf beenden",
    abandonBack: "Zurück zum Wettkampf",
    keptLine: (parts: readonly string[]) => parts.join(" · "),
    keptCompetition: (n: number, of: number) => `Springen ${n} von ${of}`,
    keptStandings: (n: number, of: number) => `Wertung nach ${n} von ${of}`,
    keptOver: "Endstand",
    keptFinal: "Endwertung",
    keptTeams: "Teams",
    keptUnreadable: "in dieser Spielversion nicht lesbar",
    originalHillsByNumber: (numbers: readonly number[]) =>
      numbers.length === 1 ? `Schanze Nr. ${numbers.join("")} aus DSJ2` : `Schanzen Nr. ${numbers.join(", ")} aus DSJ2`,
    missingHills: (hills: string, originalOnly: boolean) =>
      `Für diesen Wettkampf fehlen Schanzen: ${hills}. ${
        originalOnly
          ? "Die Schanzen aus DSJ2 erscheinen, sobald die DSJ2-Dateien auf dem Bildschirm „Mehr“ geladen sind; der gespeicherte Wettkampf wartet."
          : "Die eigenen Schanzen aus dieser Liste gibt es in dieser Spielversion nicht, daher lässt sich der Wettkampf hier nicht beenden."
      }`,
    replaceQuestion: (kept: string) => `Gespeicherter Wettkampf: ${kept}. Ein neuer ersetzt ihn.`,
    replaceYes: "Neu starten",
    replaceNo: "Zum gespeicherten",
    saveToFile: "In Datei speichern",
    fileTitle: "Wettkampf aus Telemark",
    fileSaved: {
      shared: "Wettkampfdatei geteilt.",
      downloaded: "Die Wettkampfdatei ist bereit: Der Browser speichert sie oder fragt, wohin.",
      cancelled: "",
    },
    loadFromFile: "Aus Datei laden",
    fileRefused: {
      notContest: "Das ist keine Wettkampfdatei von Telemark.",
      newer: "Diese Datei stammt aus einer neueren Spielversion.",
      damaged: "Die Wettkampfdatei ist beschädigt oder unvollständig.",
    },
    startList: "Startliste",
    duringRound: (round: number) => `Stand im ${round}. Durchgang`,
    columns: {
      place: "Platz",
      placeShort: "Pl.",
      startNumber: "Startnummer",
      startNumberShort: "Nr.",
      name: "Springer",
      team: "Team",
      jump: (round: number) => `${round}. Sprung`,
      jumper: "Springer",
      loss: "Rückstand",
      distance: "Weite",
      jumps: "Sprünge (m)",
      series: (round: number) => `${round}. Durchgang`,
      rounds: "Durchgänge 1 und 2",
      wins: "Siege",
    },
    cupTieRule:
      "Bei Punktgleichheit liegt vorn, wer mehr Siege hat, dann mehr zweite Plätze und so weiter; bei völligem Gleichstand entscheidet das Los.",
    teamCupTieRule:
      "Bei Punktgleichheit liegt das Team mit mehr Siegen vorn, dann mit mehr zweiten Plätzen und so weiter; bei völligem Gleichstand entscheidet das Los.",
    distance: (distance: string) => `${distance}\u00a0m`,
    pointsUnit: "Pkt.",
    fell: "Sturz",
    disqualifiedShort: "disq.",
    disqualified: "Disqualifikation",
    place: (place: number) => `${place}.`,
    startNumberSpoken: (n: number) => `Startnummer ${n}`,
    noJump: "-",
    nextJumper: "springt jetzt",
    nextJumperShort: "springt",
    hillRecord: (distance: string, holder: string | undefined) =>
      `Rekord: ${distance}\u00a0m${holder === undefined ? "" : `, ${holder}`}`,
    noHillRecord: "Rekord: -",
    nextWithPlace: (name: string, place: number) => `Weiter: ${name} springt (${place}.)`,
    hudName: (name: string, round: number) => `${name.toUpperCase()} · ${round}. DG`,
    skip: "Überspringen",
    skipKey: " (Enter)",
    soloSubtitle: "Neuer Weltcup",
    teamSubtitle: "Neuer Teamcup",
    soloNote: "Ein Wettkampf auf jeder gewählten Schanze. Die Gegner steuert der Computer.",
    teamNote: "Ein Wettkampf auf jeder gewählten Schanze.",
    rules: "Regeln",
    remainingHills: "Weitere Schanzen",
    remainingRivals: "Weitere Gegner",
    rivalTitle: "Gegner",
    teamTitle: "Mannschaft",
    personName: "Name des Springers",
    teamNameField: "Teamname",
    done: "Fertig",
    changeOutfit: "Outfit ändern",
    resume: "Fortsetzen",
    newCompetition: "Neuer Wettkampf",
    newCompetitionNote: "der Spielstand verschwindet erst beim Start",
    replaceTitle: "Neuen Wettkampf starten?",
    replaceDelete: (saved: string) => `gespeicherter Wettkampf (${saved}) wird gelöscht`,
    levelTitle: "Stärke",
    members: "Springer",
    colours: "Farben",
    teamOpenNote: "Die Wahl eines Teams öffnet Namen, Springer und Farben.",
    abandonLeaveNote: "der Wettkampf wird gespeichert",
    abandonEndNote: "der Spielstand wird gelöscht",
  },

  size: {
    kb: (amount: string) => `${amount}\u00a0KB`,
    mb: (amount: string) => `${amount}\u00a0MB`,
  },

  nowPlaying: {
    training: (hillLabel: string) => `Training: ${hillLabel}`,
    challenge: (hillLabel: string) => `Tägliche Herausforderung: ${hillLabel}`,
  },

  challenge: {
    title: "Tägliche Heraus\u00adforde\u00adrung",
    intro:
      "Eine Schanze und derselbe Wind für alle. In die Tabelle kommt der beste Versuch, und ein Versuch zählt erst nach dem Absprung.",
    today: "Heute",
    dayHeading: (day: string, hillLabel: string) => `${day}: ${hillLabel}`,
    calendar: "Kalender",
    firstDay: "Erster",
    previousDay: "Vorheriger",
    nextDay: "Nächster",
    dayPast: "Dieser Tag ist vorbei. Du kannst dir die Tabelle und die Sprünge ansehen.",
    noAttempts: "Die heutigen Versuche sind aufgebraucht.",
    name: "Name in der Tabelle",
    nameMissing: "Für den Sprung braucht es einen Namen für die Tabelle.",
    badName: "Dieser Name kann nicht in die Tabelle: Es braucht einen anderen.",
    changeName: "Namen ändern",
    nameChanged: "Der Name in der Tabelle ist geändert.",
    jump: "Springen",
    asking: "Server wird gefragt…",
    loading: "Tabelle wird geladen…",
    retry: "Noch einmal versuchen",
    errors: {
      offline: "Keine Verbindung zum Server. Der Rest des Spiels läuft ohne Netz.",
      tooMany: "Zu viele Anfragen in kurzer Zeit: Gleich kannst du es noch einmal versuchen.",

      failed: "Der Server hat nicht richtig geantwortet. Du kannst es gleich noch einmal versuchen.",
      otherRevision:
        "Diese Version des Spiels ist älter als die Herausforderung. Sie startet nach einem Update des Spiels.",
      dayFull: "Für heute nimmt der Server keine neuen Versuche mehr an.",
      dayOver: "Jener Tag ist vorbei: Unten steht die neue Schanze.",
    },
    tableName: "Tabelle",
    placeName: (place: number, name: string) => `${place}. ${name}`,
    points: (total: string) => `${total}\u00a0Pkt.`,
    empty: "Die Tabelle ist noch leer.",
    watch: "Ansehen",
    watchJump: (name: string) => `Sprung ansehen: ${name}`,
    keeps: (days: number) =>
      `Der Server speichert noch ${dayCount(days)} nach dem Tag des Sprungs den Namen, den Sprung mit seinem Ergebnis, die Zeiten seines Starts und Sendens und einen auf diesem Gerät erzeugten Code. Den Namen und das Ergebnis sehen in der Tabelle alle, bei gleichen Namen auch drei aus dem Code gebildete Zeichen, und nach Ablauf des Tages kann jeder den Sprung ansehen. Im Lauf des Tages zählt der Server beim Code die verbrauchten Versuche. Er fragt weder nach E-Mail noch nach Passwort.`,
    forget: "Meine Ergebnisse löschen",
    confirmForget: "Deine Ergebnisse wirklich löschen?",
    confirmForgetNote: "Gelöscht wird, wenn du noch einmal „Deine Ergebnisse wirklich löschen?“ wählst.",
    forgetting: "Wird gelöscht…",
    forgotten: "Die Ergebnisse sind gelöscht. Die heute verbrauchten Versuche bleiben verbraucht.",
    forgetFailed: "Nicht alle Ergebnisse konnten gelöscht werden: Du kannst es noch einmal versuchen.",
    yourJump: (result: string) => `Dein Sprung: ${result}`,
    place: (place: number) => `Platz in der Tabelle: ${place}.`,
    sending: "Sprung wird gesendet…",
    waiting: {
      kept: (minutes: number) =>
        `Der Sprung wartet darauf, gesendet zu werden. Der Server nimmt ihn ${minuteCount(minutes)} ab Beginn des Versuchs an.`,
    },
    resend: "Erneut senden",
    pendingFirst: "Zuerst muss der vorige Sprung ankommen.",
    lapsed:
      "Der Sprung hat nicht begonnen: Das Warten auf dem Balken hat so lange gedauert, dass der Server ihn nicht mehr angenommen hätte. Es ist kein Versuch verbraucht.",
    dropped: {
      expired: (minutes: number) =>
        `Der Sprung konnte nicht gespeichert werden: Seit Beginn des Versuchs sind mehr als ${minuteCount(minutes)} vergangen.`,
      alreadySent: "Für diesen Versuch ist schon ein Sprung gespeichert.",
      otherRevision:
        "Der Sprung konnte nicht gespeichert werden: Er stammt aus einer anderen Spielversion als die aktuelle Herausforderung.",
      badName: "Der Sprung konnte nicht gespeichert werden: Dieser Name kann nicht in die Tabelle.",
      other: "Der Server hat den Sprung nicht angenommen.",
    },
    backToChallenge: "Zurück zur Heraus\u00adforderung",
    leave: {
      free: "Wer vor dem Absprung aufhört, verbraucht keinen Versuch.",
      used: "Der Versuch ist verbraucht: Beim Verlassen geht dieser Sprung verloren.",
      scored: "Das Ergebnis des Sprungs zählt.",
    },
    todayButton: "Heute",
    attemptOf: (number: number, all: number) => `Versuch ${number} von ${all}`,
    bestJump: "Bester Sprung",
    attemptsTitle: "Versuche",
    attemptColumn: "Versuch",
    attemptBest: (number: number) => `${number} bester`,
    resultNote: (day: string, left: number) =>
      left === 0 ? `${day}, die heutigen Versuche sind aufgebraucht` : `${day}, Versuche übrig: ${left}`,
    resultPlace: (place: number) => `Platz ${place}`,
    copyResult: "Ergebnis kopieren",
    resultCopied: "Das Ergebnis ist kopiert.",
    copyFailed: "Das Ergebnis konnte nicht kopiert werden: du kannst es noch einmal versuchen.",
    offlineTitle: "Keine Verbindung",
    offlineNote: "Der Rest des Spiels funktioniert ohne Netzwerk.",
    watchAfter: (minutes: number) =>
      `Die Sprünge dieses Tages kann man ${minuteCount(minutes)} nach seinem Ende ansehen.`,
    tableOfDay: "Tabelle des Tages",
    jumperColumn: "Springer",
    distanceColumn: "Weite",
    replay: "Wieder\u00adholung",
    keptData: "Deine Daten",
    beganOn: (day: string) => `Die Herausforderung begann am ${day}: frühere Tage gibt es nicht.`,
    tableCount: (count: number) => `Tabelle, ${count} ${plural(count, { one: "Spieler", other: "Spieler" })}`,
    myPlace: "Mein Platz",
    fromTop: "Von oben",
  },

  replays: {
    title: "Wieder\u00adholun\u00adgen",
    load: "Wiederholungen laden",
    needsGame:
      "Wie|der|ho|lun|gen aus DSJ2 brau|chen Schan|zen aus DSJ2, und die er|schei|nen, so|bald die DSJ2-Da|tei|en auf dem Bild|schirm „Mehr“ ge|la|den sind.",
    notReplay: "Das ist kei|ne DSJ2-Wie|der|ho|lungs|da|tei (.rpl).",
    damaged: "Die Wie|der|ho|lungs|da|tei ist be|schä|digt: Die Prüf|sum|me stimmt nicht.",
    badValues: "Die Wie|der|ho|lung ent|hält feh|ler|haf|te Da|ten und lässt sich nicht ab|spie|len.",
    noHill: (hillNumber: number) =>
      `Die ge|la|de|ne Dsj.exe hat kei|ne Schan|ze Nr. ${hillNumber}, von der die|se Wie|der|ho|lung stammt.`,
    groups: { record: "Schanzen\u00adrekorde", kept: "Gespeichert", recent: "Letzte Sprünge", loaded: "Geladen" },
    empty: "Hier ist noch nichts",
    row: (distance: string, total: string, date: string, size: string) =>
      `${distance} · ${total}\u00a0Pkt. · ${date} · ${size}`,
    when: (day: string, time: string) => `${day}\u00a0${time}`,
    distance: (metres: string, fell: boolean) => (fell ? `${metres}\u00a0m (Sturz)` : `${metres}\u00a0m`),
    watch: "Ansehen",
    keep: "Speichern",
    remove: "Löschen",
    removeOldest: "Älteste löschen",
    removeOldestCount: "Wie viele der ältesten löschen (Rekorde bleiben)",
    removed: (count: number) => `Ge|lösch|te Wie|der|ho|lun|gen: ${count}.`,
    keptFull:
      "Der Platz für ge|spei|cher|te Wie|der|ho|lun|gen (100) ist voll. Um neue zu spei|chern, ge|nügt es, äl|te|re zu lö|schen.",
    loadedFull:
      "Der Platz für ge|la|de|ne Wie|der|ho|lun|gen (100) ist voll. Um neue zu la|den, ge|nügt es, äl|te|re zu lö|schen.",
    alreadyKept: "Dieser Sprung ist schon gespeichert.",
    keptDone: "Ge|spei|chert.",
    cleanedAway:
      "Nicht ge|spei|chert. Die Lösch|re|gel für Wie|der|ho|lun|gen aus den Ein|stel|lun|gen wür|de ihn so|fort ent|fer|nen.",
    olderRemoved: (count: number) =>
      `Die Lösch|re|gel für Wie|der|ho|lun|gen aus den Ein|stel|lun|gen hat äl|te|re Wie|der|ho|lun|gen ge|löscht: ${count}.`,
    notReady: "Die Wiederholungen werden noch geladen; gleich kannst du es erneut versuchen.",
    select: (replay: string) => `Auswählen: ${replay}`,
    rowAction: (action: string, replay: string) => `${action}: ${replay}`,
    foldedSelected: (count: number) => `Ausgewählt: ${count}`,
    selectAll: "Alle auswählen",
    selectNone: "Auswahl aufheben",
    exportSelected: "Exportieren",
    exportTitle: "Wiederholungen aus Telemark",
    exported: {
      shared: "Wie|der|ho|lungs|da|tei ge|teilt.",
      downloaded: "Die Wie|der|ho|lungs|da|tei ist be|reit: Der Brow|ser spei|chert sie oder fragt, wo|hin.",
      cancelled: "",
    },
    imported: (added: number, already: number) =>
      already === 0
        ? `Ge|la|de|ne Wie|der|ho|lun|gen: ${added}.`
        : `Ge|la|de|ne Wie|der|ho|lun|gen: ${added}; schon ge|spei|chert: ${already}.`,
    importUnreadable: (count: number) => `Nicht les|ba|re Wie|der|ho|lun|gen: ${count}.`,
    importSkipped: (count: number) => `Über|sprun|ge|ne Da|tei|en, die kei|ne Wie|der|ho|lun|gen sind: ${count}.`,
    importUnplaceable: (count: number, reasons: readonly string[]) =>
      `Nicht hin|zu|ge|füg|te Wie|der|ho|lun|gen aus DSJ2: ${count}. ${reasons.join(" ")}`,
    importCleanedAway: (count: number) =>
      `Über|sprun|gen, weil die Lösch|re|gel für Wie|der|ho|lun|gen aus den Ein|stel|lun|gen sie so|fort ent|fer|nen wür|de: ${count}.`,
    importUntrue: (count: number) => `Über|sprun|gen, weil sie nicht zum Er|geb|nis in der Da|tei pas|sen: ${count}.`,
    notReplayFile:
      "Das ist we|der ei|ne DSJ2-Wie|der|ho|lungs|da|tei (.rpl) noch ei|ne Wie|der|ho|lungs|da|tei die|ses Spiels.",
    onlyForVisit:
      "Dieser Browser kann Wiederholungen nicht dauerhaft speichern: Sie verschwinden beim Schließen der Seite.",
    budgetFull:
      "Die Wie|der|ho|lun|gen be|le|gen schon den gan|zen vor|ge|se|he|nen Platz. Um neue zu spei|chern, ge|nügt es, äl|te|re zu lö|schen.",
    notTrue:
      "Die|se Wie|der|ho|lung passt nicht zu die|ser Spiel|ver|si|on oder ist be|schä|digt und lässt sich da|her nicht an|se|hen.",
    hillMissing:
      "Die Schan|ze die|ser Wie|der|ho|lung fehlt im Spiel: Schan|zen aus DSJ2 er|schei|nen, so|bald die DSJ2-Da|tei|en auf dem Bild|schirm „Mehr“ ge|la|den sind.",
    hillRetired:
      "Die|ser Sprung wur|de auf ei|ner frü|he|ren Form der Schan|ze ge|macht, die es im Spiel nicht mehr gibt, da|her lässt sich die Wie|der|ho|lung nicht an|se|hen. Du kannst sie lö|schen.",
    retiredHill: (hillLabel: string) => `${hillLabel} (alte Form)`,
    rplExport: ".rpl exportieren",
    rplTitle: "Wiederholung für DSJ2",
    rplApproximate:
      "In DSJ2 hat die|ser Sprung das|sel|be Er|geb|nis, aber die Be|we|gun|gen des Sprin|gers (zum Bei|spiel nach ei|nem Sturz) kön|nen et|was an|ders aus|se|hen.",
    rplCheckingMany: (done: number, all: number) => `Ich prü|fe Sprün|ge für DSJ2-Da|tei|en: ${done} von ${all}…`,
    rplExportedMany: (
      files: number,
      outcome: "shared" | "downloaded",
      counts: { approximate: number; unfit: number; ownHills: number },
    ) =>
      [
        `${outcome === "shared" ? "Ge|teil|te .rpl-Da|tei|en" : "Fer|ti|ge .rpl-Da|tei|en"}: ${files}${files > 1 ? " (in ei|nem .zip-Ar|chiv)" : ""}.${outcome === "shared" ? "" : " Der Brow|ser spei|chert sie oder fragt, wo|hin."}`,
        counts.approximate > 0
          ? `Mit klei|nem Un|ter|schied in den Be|we|gun|gen des Sprin|gers, bei glei|chem Er|geb|nis: ${counts.approximate}.`
          : "",
        counts.unfit > 0 ? `Nicht spei|cher|bar: ${counts.unfit}.` : "",
        counts.ownHills > 0 ? `Über|sprun|gen, weil von ei|ge|nen Schan|zen: ${counts.ownHills}.` : "",
        "In DSJ2 öff|nest du sie, wenn sie im Spiel|ord|ner lie|gen.",
      ]
        .filter((part) => part !== "")
        .join(" "),
    rplNoneFit: (unfit: number, ownHills: number) =>
      [
        "Kei|ner der aus|ge|wähl|ten Sprün|ge lässt sich als .rpl spei|chern.",
        unfit > 0 ? `Pas|sen nicht in ei|ne DSJ2-Da|tei: ${unfit}.` : "",
        ownHills > 0 ? `Von ei|ge|nen Schan|zen, die DSJ2 nicht kennt: ${ownHills}.` : "",
      ]
        .filter((part) => part !== "")
        .join(" "),
    keepForGood: "Dauerhaft speichern",
    rplExported: {
      shared: ".rpl-Da|tei ge|teilt. In DSJ2 öff|nest du sie, wenn sie im Spiel|ord|ner liegt.",
      downloaded:
        "Die .rpl-Da|tei ist be|reit: Der Brow|ser spei|chert sie oder fragt, wo|hin. In DSJ2 öff|nest du sie, wenn sie im Spiel|ord|ner liegt.",
      cancelled: "",
    },
    rplUnfit:
      "Die|ser Sprung lässt sich nicht als .rpl spei|chern: Ei|ne DSJ2-Da|tei fasst nicht al|le Ein|ga|ben, auf die der Sprung re|agiert hat (zum Bei|spiel ei|nen Ab|sprung nur mit der rech|ten Tas|te oder zwei ein|zel|ne Klicks beim Ab|sprung).",
    rplUnfitMotion:
      "Die|ser Sprung lässt sich nicht als .rpl spei|chern. Ei|ne DSJ2-Da|tei fasst et|wa 15 s Ver|än|de|rung der Vor|la|ge (mit Maus, Fin|ger oder Kip|pen), und in die|sem Sprung hat sie län|ger ge|dau|ert, zum Bei|spiel nach ei|nem Sturz.",
    rplUnfitDiffers:
      "Die|ser Sprung lässt sich nicht als .rpl spei|chern: Die DSJ2-Da|tei wür|de ei|nen an|de|ren Sprung ab|spie|len.",
    emptyNote: "Ein Schanzenrekord speichert sich selbst. Einen anderen Sprung kannst du nach der Landung behalten.",
    tidy: "Aufräumen",
    deleteTitle: (count: number, records: boolean) =>
      `${count} ${replayWord(count)}${records ? ` ${recordWord(count)}` : ""} löschen?`,
    deleteNote: "Die Wiederholungen dieser Sprünge verschwinden. Sie lassen sich nicht wiederherstellen.",
    toDelete: "Zu löschen",
    leave: "Behalten",
    oldestSummary: (count: number) => `${count} ${replayWord(count)}, ohne Rekorde`,
    noSpaceTitle: "Kein Platz mehr",
    noSpaceNote: (used: string, budget: string) =>
      `Wiederholungen belegen ${used} von ${budget}. Dieser Sprung ist nicht gespeichert. Lösche ältere Wiederholungen oder speichere sie in eine Datei.`,
    dontSave: "Nicht speichern",
    listTitle: "Liste",
  },

  gameFiles: {
    datOnly: "Dsj.dat geladen. Die Schanzen stecken in Dsj.exe: Es genügt, noch diese Datei zu wählen.",
    noExe: "Unter den gewählten Dateien ist keine Dsj.exe.",
    loaded: (count: number) => `Geladene Schanzen: ${count}.`,
    loadedWithNames: (count: number) => `Geladene Schanzen: ${count}.`,
    loadedWithoutDat: (count: number) => `Geladene Schanzen: ${count}. Die gewählte Dsj.dat wurde nicht verwendet.`,
    unreadable:
      "Die Dateien ließen sich nicht lesen: Es sind keine DSJ2-Dateien der Version 2.10P, oder sie sind beschädigt.",
  },

  hills: {
    title: "Schanze für das Training wählen",
    own: "Eigene Schanzen",
    original: "Schanzen aus DSJ2",
    kPoint: (kPointM: number) => `K${kPointM}`,
    recordWord: "Rekord",
    recordShort: "R.",
    watchRecord: "Wieder\u00adholung",
    watchRecordLabel: (hillLabel: string) => `Wiederholung des Rekords: ${hillLabel}`,
    choose: "Schanze wählen",
    columnHill: "Schanze",
    kPointLabel: "K-Punkt",
    noRecord: "Noch kein Rekord",
    recordReplay: "Wiederholung des Rekords",
    previous: "Vorherige",
    next: "Nächste",
    pages: "Schanzenseiten",
    selected: "Gewählte Schanze",
  },

  flags: {
    unknownCountry: "Unbekanntes Land",
    // oxfmt-ignore
    countryName: {
      AT: "Österreich", AU: "Australien", BE: "Belgien", BY: "Belarus", CA: "Kanada", CH: "Schweiz", CN: "China",
      CZ: "Tschechien", DE: "Deutschland", DK: "Dänemark", EE: "Estland", ENG: "England", FI: "Finnland",
      FR: "Frankreich", GB: "Großbritannien", HU: "Ungarn", IE: "Irland", IS: "Island", IT: "Italien", JP: "Japan",
      KR: "Korea", KZ: "Kasachstan", LT: "Litauen", LV: "Lettland", NL: "Niederlande", NO: "Norwegen", PL: "Polen",
      RU: "Russland", SE: "Schweden", SI: "Slowenien", SK: "Slowakei", UA: "Ukraine", US: "USA",
    },
  },

  settings: {
    title: "Ein\u00adstel\u00adlungen",
    sections: {
      steering: "Steuerung",
      picture: "Bild",
      sound: "Ton",
      results: "Ergebnisse",
      replays: "Wieder\u00adholun\u00adgen",
      game: "Spiel",
    },
    labels: {
      sensitivity: "Empfind\u00adlich\u00adkeit",
      hints: "Hinweise",
      shortcuts: (keys: readonly string[]) => `Tasten ${keys.join(", ")}`,
      soundSet: "Satz",
      precision: "Sprung\u00adgenauig\u00adkeit",
      points: "Punkte für die Weite",
      recent: "Letzte Sprünge",
      maxAge: "Löschen nach",
      maxSize: "Speicher\u00adgrenze",
      visits: "Besuche zählen",
      daysUnit: "Tage",
    },
    never: "nie",
    language: "Sprache",
    languageAuto: "wie im Browser",
    languageFailed: "Diese Sprache konnte nicht geladen werden. Mit Internet hilft es, die Seite neu zu laden.",
    signFont: "Zeichenschrift",
    signFontName: { pixel: "Pixelschrift", system: "vom Gerät" },
    leanTilt: "Vorlage: Kippen",
    leanFinger: "Vorlage: Finger",
    touchAreaZones: "Touch: zwei Felder",
    touchAreaScreen: "Touch: ganzer Bildschirm",
    sensitivityGroup: "Empfindlichkeit der Steuerung",
    sensitivityDown: "Weniger empfindlich",
    sensitivityUp: "Empfindlicher",
    replays: {
      recent: (count: number) => (count === 0 ? "Letzte Sprünge speichern: aus" : `Letzte Sprünge speichern: ${count}`),
      recordsStay:
        "Beide Regeln löschen gespeicherte und geladene Wiederholungen sowie letzte Sprünge; das Alter zählt ab dem Tag des Sprungs. Schanzenrekorde bleiben erhalten.",
      sliderOn: "Wieder\u00adholungs\u00adregler: an",
      sliderOff: "Wieder\u00adholungs\u00adregler: aus",
      sliderNote: "Mit dem Regler unter dem Bild springst du zu jedem Moment der Wiederholung.",
      ghostOn: "Rekordgeist: an",
      ghostOff: "Rekordgeist: aus",
      ghostNote:
        "Im Training springt neben deinem Springer ein halb durchsichtiger Geist, der den auf diesem Gerät gespeicherten Schanzenrekord wiederholt.",
    },
    sensitivity: "Empfind\u00adlich\u00adkeit ",
    scenery: "Tageszeit",
    sceneryName: { varied: "wechselnd", day: "Tag", dusk: "Dämmerung", night: "Nacht" },
    weather: "Wetter",
    weatherName: {
      varied: "wechselnd",
      clear: "ohne Niederschlag",
      snow: "Schnee",
      fog: "Nebel",
      snowFog: "Schnee und Nebel",
    },
    soundOn: "Ton: an",
    soundOff: "Ton: aus",
    soundSetName: { own: "neu", original: "original" },
    originalNeedsDat: (loadButton: string) =>
      `Die Originalklänge stecken in der Datei Dsj.dat, die du auf dem Bildschirm „Mehr“ lädst („${loadButton}“). Ohne sie erklingen die neuen.`,
    originalDatIncomplete: "Der geladenen Dsj.dat fehlen einige Originalklänge. Ohne sie erklingen die neuen.",
    ownVolumeGroup: "Lautstärke der neuen Klänge",
    originalVolumeGroup: "Lautstärke der Originalklänge",
    volumeDown: "Leiser",
    volumeUp: "Lauter",
    volume: (volume: number) => `Lautstärke ${volume}%`,
    volumeTest: "Lautstärke testen",
    originalImprovedOn: "Verbesserte Originalklänge: an",
    originalImprovedOff: "Verbesserte Originalklänge: aus",
    originalImprovedNote:
      "Das Blinken der grünen Ampel am Balken ist hörbar, Stürze sind lauter und schon ab dem Aufprall zu hören. Das Rauschen von Anlauf und Flug ist sauberer. Ausgeschaltet klingt das Spiel wie DSJ2.",
    hintsOn: "Hinweise an der Schanze: an",
    hintsOff: "Hinweise an der Schanze: aus",
    shortcuts: (keys: readonly string[], on: boolean) =>
      `Tasten ${keys.slice(0, -1).join(", ")} und ${keys.at(-1) ?? ""} beim Sprung: ${on ? "an" : "aus"}`,
    fullscreenOn: "Vollbild: an",
    fullscreenOff: "Vollbild: aus",
    vibrationOn: "Vibration: an",
    vibrationOff: "Vibration: aus",
    distancePrecisionName: { cm: "0,01 m", half: "0,5 m, wie in DSJ2" },
    halfMetresNote:
      "Beispiel: ein Sprung auf 100,37 m. Bei 0,01 m zeigen Sprungleiste und Wettkampftabelle 100,37 m, bei 0,5 m zeigen sie 100,0 m. Rekorde und die Liste der Wiederholungen nennen immer Zentimeter.",
    pointsRuleName: { centimetre: "auf 1 cm", dsj2: "auf 0,5 m, wie in DSJ2" },
    pointsRuleNote:
      "Beispiel: ein Sprung auf 100,37 m auf einer K90-Schanze. Auf 1 cm gezählt bringt die Weite 80,74 Punkte, auf 0,5 m wie in DSJ2 80,0 Punkte. Ein laufender Wettkampf zählt bis zum Ende so, wie er begonnen hat.",
    countVisitsOn: "Meine Besuche zählen: an",
    countVisitsOff: "Meine Besuche zählen: aus",
    countVisitsNote:
      "Die Änderung gilt ab dem nächsten Laden des Spiels. Mehr: „Datenschutz“ auf dem Bildschirm „Mehr“.",
    reportsOn: "Fehlerberichte senden: an",
    reportsOff: "Fehlerberichte senden: aus",
    reportsNote:
      "Wenn an, sendet das Spiel kurze Berichte über Fehler an Sentry. Die Änderung gilt sofort. Mehr: „Datenschutz“ auf dem Bildschirm „Mehr“.",
    tiltRefused: "Kein Zugriff auf den Bewegungssensor: Die Vorlage steuerst du mit dem Finger.",
    browserFullscreen: "Diesen Vollbildmodus hat der Browser eingeschaltet. Du beendest ihn mit F11.",
  },

  outfit: {
    title: "Outfit bearbeiten",
    colourOf: (part: string) => `Farbe: ${part}`,
    savedNote: "Die Änderung wird sofort gespeichert.",
    part: { pants: "Hose", sleeves: "Ärmel", gloves: "Handschuhe", helmet: "Helm", skis: "Ski" },
    swatch: [
      "schwarz",
      "grau",
      "oliv",
      "orange",
      "braun",
      "rot",
      "karminrot",
      "purpur",
      "violett",
      "blau",
      "petrol",
      "grün",
    ],
    preview: "Vorschau des Springers im gewählten Outfit",
  },

  consent: {
    label: "Deine Entscheidungen zu Daten",
    summary: "Jedes davon geschieht nur nach deinem Ja. Bei einem Nein läuft das Spiel genauso.",
    underAge: "Wenn du unter 16 bist, entscheiden deine Eltern oder eine sorgeberechtigte Person.",
    details: "Was gesendet wird, an wen und wie lange",
    reports: {
      question: "Fehlerberichte senden?",
      summary:
        "Wenn etwas kaputtgeht, bekommt die Firma Sentry eine kurze Beschreibung des Fehlers, ohne Spielstände, Namen oder Dateien.",
    },
    visits: {
      question: "Deine Besuche zählen?",
      summary:
        "Ein Skript von Cloudflare sendet die Seitenadresse, Ladezeiten und die Namen von Browser und System. So sieht man, wie viele spielen.",
    },
    yes: "Ja",
    no: "Nein",
  },

  about: {
    title: "Über das Spiel",
    sections: [
      {
        title: "Was ist Telemark",
        text: "Telemark ist ein Skisprungspiel für den Browser. Die Sprungphysik bildet Deluxe Ski Jump 2 (Version 2.10P für DOS, 2001) getreu nach: Sie entstand aus der Analyse des Originalspiels und wird Bild für Bild damit verglichen. Grafik, Oberfläche und Ton sind neu, im Geist des Originals.",
      },
      {
        title: "Danksagung",
        text: "Ohne Deluxe Ski Jump gäbe es dieses Spiel nicht. Jussi Koskela hat ein Spiel geschaffen, in dem ein paar Mausbewegungen genügen, um den Flug zu spüren, und in dem um jeden Meter gekämpft wird. Auf seinen Schanzen ist eine Generation von Spielern groß geworden, auch in Polen. Vielen Dank.",
      },
      {
        title: "Deluxe Ski Jump 2",
        text: "Spiel: Jussi Koskela (Mediamond). Fotos: Kalevi Koskela. Polnische Übersetzung der Version 2.10P: Piotr „V-\u2060car“ Wikarek.",
      },
      {
        title: "Telemark",
        text: "Maciej Budzyński. Code unter der Lizenz GPL-3.0-or-later; Schriften Silkscreen und Fusion Pixel unter der SIL Open Font License 1.1.",
      },
      {
        title: "Unabhängiges Projekt",
        text: "Telemark ist ein unabhängiges Projekt ohne Verbindung zu den Autoren oder Verlegern von Deluxe Ski Jump. Die DSJ2-Dateien gehören nicht zu Telemark: Die Schanzen aus DSJ2 liest das Spiel aus der eigenen Kopie des Spielers.",
      },
    ],
    privacy: {
      title: "Datenschutz",
      paragraphs: [
        "Für die hier beschriebenen Daten ist Maciej Budzyński verantwortlich. Schreib mit jeder Frage oder Forderung an visvaya@disroot.org.",
        "Einstellungen, Rekorde, Wiederholungen und DSJ2-Dateien bleiben im Browser und werden nirgendwohin gesendet. Dort werden auch deine Antworten zu Fehlerberichten und zum Zählen der Besuche gespeichert, mit Datum und Version dieses Textes.",
        "Fehlerberichte und das Zählen der Besuche gibt es nur im online veröffentlichten Spiel und nur, nachdem du jedem davon zugestimmt hast. Rechtsgrundlage ist diese Einwilligung (Art. 6 Abs. 1 Buchst. a DSGVO). Du musst sie nicht geben: Ohne sie läuft das Spiel genauso. Wenn du unter 16 bist, entscheiden deine Eltern oder eine sorgeberechtigte Person.",
        "Ein Fehlerbericht hilft, einen Fehler zu finden und zu beheben. Er enthält den Fehler und die Stelle im Code, an der er auftrat, die Version des Spiels, Namen und Version von Browser und System, den offenen Bildschirm und die Zeit. Er enthält keine Spielstände, Einstellungen, Namen, Wiederholungen oder Dateien, keine Cookies und keine Aufzeichnung deines Verhaltens. Das Spiel schreibt keine IP-Adresse hinein und bittet Sentry, keine aus der Verbindung zu übernehmen; wie jeder Server sieht Sentry aber, von welcher Adresse ein Bericht kommt.",
        "Die Berichte gehen an Sentry: Functional Software, Inc., 45 Fremont Street, San Francisco, USA, das sie im Auftrag des Verantwortlichen verarbeitet. Sie werden 30 Tage in der Europäischen Union (Frankfurt, Deutschland) gespeichert. Sentry und seine Unterauftragnehmer können sie auch in den USA verarbeiten; dafür stützen sie sich auf den Datenschutzrahmen EU-USA und, wo er nicht gilt, auf die Standard\u00advertrags\u00adklauseln der Europäischen Kommission. Der Auftrags\u00adverarbeitungs\u00advertrag: https://sentry.io/legal/dpa/",
        "Die Besuche zählt Cloudflare Web Analytics, damit man sieht, wie viele spielen. Bei jedem Laden des Spiels liest ein Skript von Cloudflare im Browser die Adresse der Seite und der Seite, von der du kamst (ohne den Teil nach einem Fragezeichen), Ladezeiten sowie Namen und Version von Browser und System, und sendet sie an Cloudflare, Inc. in den USA; Cloudflare bestimmt das Land anhand der IP-Adresse. Das Skript speichert nichts auf dem Gerät, und Cloudflare erklärt, Besucher nicht über Websites hinweg zu verfolgen. Die vollen Daten werden 7 Tage gespeichert, eine Stichprobe bis zu sechs Monate. Cloudflare kann sie außerhalb des Europäischen Wirtschaftsraums verarbeiten, auf Grundlage des Datenschutzrahmens oder der Standard\u00advertrags\u00adklauseln: https://www.cloudflare.com/cloudflare-customer-dpa/",
        "Ein Ja kannst du jederzeit in den Einstellungen zurücknehmen. Berichte werden sofort nicht mehr gesendet, Besuche ab dem nächsten Laden nicht mehr gezählt; was vorher gesendet wurde, bleibt rechtmäßig. Du kannst Auskunft über deine Daten verlangen, ihre Berichtigung oder Löschung, die Einschränkung der Verarbeitung oder eine Kopie zum Mitnehmen. Ein Bericht nennt niemanden, gib also ungefähr an, wann der Fehler auftrat und welcher es war, damit deiner gefunden wird. Beschweren kannst du dich beim Präsidenten des polnischen Amts für den Schutz personenbezogener Daten: Prezes Urzędu Ochrony Danych Osobowych, ul. Stanisława Moniuszki 1A, 00-014 Warszawa (uodo.gov.pl). Über dich wird nichts automatisch entschieden, und es gibt kein Profiling.",
        "Ein Raum speichert auf dem Server deinen Namen, deine Sprünge mit ihren Ergebnissen und Hashwerte für einen auf dem Gerät erzeugten Code und für die Netzwerkadresse. Auch wer gesperrt oder stummgeschaltet wurde, bleibt gespeichert. Alles wird gelöscht, wenn der Raum endet, spätestens etwa 30 Minuten nach der letzten Aktivität in ihm. Alle im Raum sehen die Namen, die Ergebnisse und den Chat. Die Raumliste zeigt allen den Namen eines Raums, seinen Leiter, die Schanze und die Zahl der Spieler; ein versteckter Raum steht nicht darauf. Der Chat wird nicht gespeichert: Er bleibt nur im Speicher des Servers, solange der Raum dauert. Wenn du eine Nachricht meldest, öffnet sich dein eigenes E-Mail-Programm und du sendest die E-Mail selbst. Die Netzwerkadresse dient dazu, die Zahl der Anfragen zu begrenzen und gesperrte Spieler fernzuhalten. Die Adresse selbst wird nicht gespeichert, und ihr Hashwert für das Tageslimit wird nach dem Ende des Tages (UTC) gelöscht.",
        "Die tägliche Herausforderung speichert auf dem Server den Namen in der Tabelle, den Sprung mit seinem Ergebnis, die Zeiten seines Starts und Sendens und einen auf dem Gerät erzeugten Code noch 30 Tage nach dem Tag des Sprungs; mit „Meine Ergebnisse löschen“ auf dem Bildschirm der Herausforderung verschwinden sie früher. Den Namen und das Ergebnis sehen in der Tabelle alle, bei gleichen Namen auch drei aus dem Code gebildete Zeichen, und nach Ablauf des Tages kann jeder den Sprung ansehen. Im Lauf des Tages zählt der Server beim Code die verbrauchten Versuche. Die Netzwerkadresse dient nur dazu, die Zahl der Anfragen zu begrenzen, und wird nicht gespeichert. Der Server fragt weder nach E-Mail noch nach Passwort.",
      ],
    },
  },

  install: {
    title: "Spiel als App",
    intro: "Telemark lässt sich zum Startbildschirm des Handys hinzufügen oder auf dem Computer installieren.",
    steps: [
      {
        title: "iPhone und iPad",
        text: "Öffne das Spiel in Safari, tippe auf „Teilen“ (Quadrat mit Pfeil nach oben), wähle „Zum Home-Bildschirm“ und bestätige mit „Hinzufügen“.",
      },
      {
        title: "Android",
        text: "Öffne in Chrome das Menü (drei Punkte) und wähle „Zum Startbildschirm hinzufügen“ oder „App installieren“.",
      },
      {
        title: "Computer: Chrome",
        text: "Klicke auf das Symbol „Installieren“ in der Adressleiste oder öffne das Browsermenü, wähle „Streamen, speichern und teilen“ und dann „Seite als App installieren…“.",
      },
      {
        title: "Computer: Edge",
        text: "Öffne „Einstellungen und mehr“, wähle „Weitere Tools“, dann „Apps“ und „Diese Website als App installieren“.",
      },
      {
        title: "Computer: Brave",
        text: "Klicke auf das Installationssymbol in der Adressleiste.",
      },
      {
        title: "Computer: Firefox (Windows: ab Version 143, Ausgabe aus dem Microsoft Store ab 150)",
        text: "Klicke auf das Symbol für Web-Apps in der Adressleiste und füge das Spiel zur Taskleiste hinzu.",
      },
      {
        title: "Computer: Safari (Mac, ab macOS 14)",
        text: "Wähle im Menü „Ablage“ und dann „Zum Dock hinzufügen“.",
      },
      {
        title: "Computer: andere Browser",
        text: "Nicht jeder Browser auf dem Computer installiert Websites: Opera bietet das zum Beispiel nicht. Das Spiel läuft auch in einem normalen Tab, ohne Installation.",
      },
      {
        title: "Nach der Installation",
        text: "Das Spiel startet über sein eigenes Symbol, ohne Adressleiste, und läuft ohne Internet. Beim ersten Mal braucht es eine Verbindung, um sich vollständig herunterzuladen.",
      },
    ],
    storageTitle: "Speicherplatz auf dem Gerät",
    storageUsed: (size: string) =>
      `Das Spiel belegt mit Rekorden, Wiederholungen und geladenen Dateien jetzt etwa ${size} (laut Browser).`,
    storageUnknown: "Dieser Browser verrät nicht, wie viel Platz das Spiel belegt.",
    storageChecking: "Ich prüfe…",
    removalTitle: "Spiel entfernen",
    removal: [
      {
        title: "iPhone und iPad",
        text: "Halte das Spielsymbol auf dem Home-Bildschirm gedrückt und entferne es.",
      },
      {
        title: "Android",
        text: "Halte das Spielsymbol gedrückt und deinstalliere es.",
      },
      {
        title: "Computer: Chrome",
        text: "Öffne das Menü im Spielfenster, wähle „Telemark deinstallieren“ und dann „Entfernen“.",
      },
      {
        title: "Computer: Edge",
        text: "Öffne die Adresse edge://apps, wähle beim Spiel „Details“ und dann „Deinstallieren“.",
      },
      {
        title: "Computer: Brave",
        text: "Öffne das Menü im Spielfenster und deinstalliere die App, oder öffne die Adresse brave://apps und deinstalliere das Spiel dort.",
      },
      {
        title: "Computer: Firefox",
        text: "Klicke im letzten offenen Spielfenster auf das Symbol für Web-Apps in der Adressleiste: Das Spiel kehrt in einen normalen Firefox-Tab zurück und verschwindet aus der Taskleiste.",
      },
      {
        title: "Computer: Mac",
        text: "Lösche Telemark aus dem Ordner „Programme“ in deinem Benutzerordner (im Finder: „Gehe zu“, „Benutzerordner“).",
      },
      {
        title: "Rekorde und Wiederholungen",
        text: "Nach dem Entfernen der App können Rekorde, Wiederholungen und geladene DSJ2-Dateien bleiben. Sie verschwinden, wenn du die Daten dieser Website in den Browsereinstellungen löschst.",
      },
    ],
  },

  howTo: {
    title: "So wird gesprungen",
    try: "Ausprobieren",
    steering: "Steuerung",
    steeringName: {
      mouse: "Maus und Tastatur",
      touch: "Felder L und R",
      screen: "ganzer Bildschirm",
      tilt: "Handy kippen",
    },
    stepTitles: ["Start", "Absprung", "Flug", "Telemark", "Landung auf beiden Beinen", "Nächster Sprung", "Menü"],
    steps: {
      mouse: mouseSteps(true),
      touch: [
        "Wenn dir der Wind passt, tippst du auf Feld L, und der Springer fährt los. Für den Start bleiben 16 Sekunden.",
        "Kurz vor der Tischkante tippst du auf die Felder L und R zugleich und hebst die Finger nach dem Absprung. Mit nur einem Feld wird der Absprung schwächer.",
        "Du ziehst den Finger auf Feld L nach oben und unten, und der Springer ändert seine Vorlage. Der Finger kann den ganzen Flug dort bleiben; du kannst ihn auch heben und wieder auflegen.",
        `${TELEMARK} Kurz über dem Boden tippst du auf Feld R, am besten etwa 0,4 Sekunden vor der Landung. Folgt der zweite Tipp auf R sofort auf den ersten, wird der Telemark schmal; je länger die Pause, desto breiter.`,
        "Wenn du die Felder L und R zugleich berührst, landet der Springer auf beiden Beinen. Bei sehr weiten Sprüngen ist das sicherer, aber die Haltungsnoten sind niedriger.",
        "Wenn die Noten erscheinen, tippst du auf Feld L und kommst zum nächsten Sprung.",
        "Der Pause-Knopf in der Ecke des Bildschirms öffnet das Menü mit den Einstellungen und dieser Anleitung; das Spiel steht dann still.",
      ],
      tilt: [
        "Wenn dir der Wind passt, tippst du auf den Bildschirm, und der Springer fährt los. Für den Start bleiben 16 Sekunden.",
        "Kurz vor der Tischkante tippst du mit beiden Daumen zugleich auf den Bildschirm und hebst sie nach dem Absprung. Mit nur einem Daumen wird der Absprung schwächer.",
        "Du kippst das Handy zu dir und von dir weg, und der Springer ändert seine Vorlage genau so weit, wie du kippst. Hältst du das Handy still, bleibt die Vorlage gleich.",
        `${TELEMARK} Kurz über dem Boden tippst du mit einem Daumen auf den Bildschirm, am besten etwa 0,4 Sekunden vor der Landung. Folgt der zweite Daumen sofort auf den ersten, wird der Telemark schmal; je länger die Pause, desto breiter.`,
        "Wenn du beide Daumen zugleich auflegst, landet der Springer auf beiden Beinen. Bei sehr weiten Sprüngen ist das sicherer, aber die Haltungsnoten sind niedriger.",
        "Wenn die Noten erscheinen, tippst du auf den Bildschirm und kommst zum nächsten Sprung.",
        "Der Pause-Knopf in der Ecke des Bildschirms öffnet das Menü mit den Einstellungen und dieser Anleitung; das Spiel steht dann still.",
      ],
    },
    mouseWithoutLetters: mouseSteps(false),
    wholeScreen: {
      flight:
        "Du ziehst einen Daumen irgendwo auf dem Bildschirm nach oben und unten, und der Springer ändert seine Vorlage. Der Daumen kann den ganzen Flug dort bleiben; du kannst ihn auch heben und wieder auflegen. Ein Daumen allein ändert im Flug nur die Vorlage.",
      telemark: `${TELEMARK} Du lässt einen Daumen auf dem Bildschirm und tippst kurz über dem Boden mit dem anderen Daumen, am besten etwa 0,4 Sekunden vor der Landung. Folgt der zweite Tipp mit diesem Daumen sofort auf den ersten, wird der Telemark schmal; je länger die Pause, desto breiter.`,
    },
    competition: [
      {
        title: "Springen",
        text: "Zwei Durchgänge. Im zweiten wird in umgekehrter Reihenfolge der Ergebnisse des ersten gesprungen, der Führende springt also zuletzt.",
      },
      {
        title: "Weltcup",
        text: "Mehrere Springen auf den ausgewählten Schanzen. Die Platzierung bringt Weltcuppunkte: 100, 80, 60, 50, 45, 40 und so weiter, bis 15 Punkte für den 16. Platz. Das erste Springen hat eine ausgeloste Startreihenfolge, die folgenden die umgekehrte Weltcupwertung: Der Führende startet zuletzt und springt mit der gelben Startnummer.",
      },
      {
        title: "Teamcup",
        text: "Mehrere Teamspringen auf den ausgewählten Schanzen. Die Platzierung des Teams bringt Punkte für den Teamcup: 200, 160, 120 und 100. Auf der ersten Schanze ist die Reihenfolge der Teams ausgelost, auf den folgenden ist sie die umgekehrte Gesamtwertung, und die Springer des führenden Teams springen mit gelben Startnummern.",
      },
      {
        title: "Teams",
        text: "Im Teamwettkampf kannst du jedes der vier Teams benennen, seinen vier Springern Namen geben und die Farben wählen: jedes der fünf Teile des Outfits aus zwölf Tönen, mit Vorschau des Springers. Der Name darf höchstens 16 Zeichen haben, die das Spiel darstellen kann; andere Zeichen werden weggelassen, und ein leerer Name wird wieder zum Standardnamen. Ein begonnener Wettkampf behält die Namen und Farben vom Start; das Team eines Spielers ohne eigene Farben springt im Outfit des Spielers.",
      },
      {
        title: "Punkt\u00adgleich\u00adheit im Cup",
        text: "Vorn liegt der Springer oder das Team mit mehr Siegen, dann mit mehr zweiten Plätzen und so weiter; bei völligem Gleichstand entscheidet das Los, wie in den FIS-Regeln. Während des Cups teilen sich Punktgleiche den Platz, in der Endwertung hat jeder seinen eigenen.",
      },
      {
        title: "Landung der Gegner",
        text: "In den Wettkampfeinstellungen: Bei „wie in DSJ2“ bereiten die Gegner die Landung früh vor, wie im Original, und stürzen deshalb öfter. Bei „verbessert“ landen sie später, wie ein guter Spieler: Sie stürzen seltener und springen etwas weiter.",
      },
    ],
  },

  offline: {
    readiness: {
      preparing: "Ich bereite das Spiel für die Nutzung ohne Internet vor.",
      ready: "Bereit zum Spielen ohne Internet.",
      unavailable: "Das Spiel ist noch nicht für die Nutzung ohne Internet bereit.",
    },
    cause: {
      "registration-refused":
        "Der Browser hat das Speichern des Spiels nicht erlaubt (vielleicht ein privates Fenster oder eine Browsereinstellung).",
      "install-failed":
        "Die Spieldateien ließen sich nicht speichern. Vielleicht fehlt die Verbindung oder der Speicherplatz.",
      "no-answer": "Der Browser hat nicht rechtzeitig geantwortet, ob das Spiel gespeichert ist.",
      incomplete:
        "Im Browserspeicher fehlt ein Teil der Spieldateien (vielleicht ist der Speicherplatz knapp oder die Websitedaten wurden gelöscht).",
    },
    retry: {
      button: "Erneut versuchen",
      checking: "Ich prüfe…",
      ready: "Geschafft.",
      unavailable: "Immer noch nicht bereit.",
    },
    reinstall: {
      button: "Spiel neu installieren",
      explanation: "Die Seite wird neu geladen. Spielstand, Rekorde, Wiederholungen und DSJ2-Dateien bleiben.",
      reinstalling: "Ich installiere das Spiel neu…",
      failed: "Die Neuinstallation ist nicht gelungen: Du kannst es noch einmal versuchen.",
    },
    detail: (detail: string) => `Details: ${detail}`,
    updateWaiting: (version: string | null) =>
      `${version === null ? "Es gibt ei|ne neue Spiel|ver|si|on." : `Es gibt ei|ne neue Spiel|ver|si|on: ${version}.`} Sie wird in|stal|liert, wenn du das Spiel ganz schließt (al|le Fens|ter, auf dem Han|dy auch die App im App-Um|schal|ter) und neu star|test.`,
    updateFound: (version: string | null) =>
      version === null ? "Es gibt ei|ne neue Spiel|ver|si|on." : `Es gibt ei|ne neue Spiel|ver|si|on: ${version}.`,
    slowWay: "Du kannst auch al|le Fens|ter des Spiels schlie|ßen und es neu star|ten.",
    updatedElsewhere:
      "Das Spiel wur|de in ei|nem an|de|ren Fens|ter ak|tu|a|li|siert: In die|sem Fens|ter gilt die neue Ver|si|on nach dem Neu|la|den.",
    reload: "Neu laden",
    installNow: "Jetzt installieren",
    installing: "Ich in|stal|lie|re…",
    installFailed: "Die In|stal|la|ti|on ist nicht ge|lun|gen: Du kannst es noch ein|mal ver|su|chen.",
    check: {
      normalLabel: (version: string) => `Nach Updates suchen: Version ${version}`,
      currentText: (version: string) => `${version}, aktuell`,
      currentLabel: (version: string) => `Erneut prüfen: Version ${version} ist die neueste`,
      waitingText: (version: string | null) => (version === null ? "neue Version" : `neu ${version}`),
      waitingLabel: (version: string | null) =>
        version === null
          ? "Öffnen: Eine neue Version des Spiels ist verfügbar"
          : `Öffnen: Eine neue Version ${version} ist verfügbar`,
      checking: "Ich prüfe…",
      found: "Es gibt eine neue Spielversion. Ich lade sie herunter.",
      downloadFailed: "Die neue Version ließ sich nicht herunterladen: Du kannst es später versuchen.",
      saving: "Das Spiel wird noch gespeichert.",
      unreachable: "Keine Verbindung: Eine Prüfung ist gerade nicht möglich.",
      unsaved: "Das Spiel ist noch nicht gespeichert: zuerst „Erneut versuchen“.",
      unavailable: "Dieser Browser erlaubt keine Prüfung.",
    },
    updateDialog: {
      title: "Neue Version",
      body: (current: string) =>
        `Du hast ${current}. Das Spiel wird neu geladen. Spielstände, Rekorde und Wiederholungen bleiben.`,
      installButton: "Aktualisieren",
      whatsNew: "Was ist neu",
      later: "Später",
      close: "Schließen",
    },
  },

  jumpScreen: {
    pause: "Pause und Einstellungen",
    pauseTitle: "Pause",
    menuName: "Sprungmenü",
    pauseKey: "esc: pause",
    pauseKeyName: "esc: pause, pause und einstellungen",
    canvas: (hillLabel: string, controls: ControlScheme, contest = false, letters = true) => {
      const next = contest ? "weiter" : "noch einmal";
      const how = {
        mouse: `Linke Maustaste${letters ? " oder Z" : ""}: Start; beide Tasten${letters ? " oder Z und X" : ""}: Absprung; Maus oder Pfeiltasten: Vorlage; Taste kurz über dem Boden: Telemark; schnell die zweite Taste: schmaler Telemark; beide zugleich: Landung auf beiden Beinen; nach dem Sprung linke Taste${contest || !letters ? "" : " oder R"}: ${next}${letters ? "; P: Wiederholung; S: Sprung speichern" : ""}; in der Wiederholung Leertaste oder Klick: Pause; Esc: Menü mit Einstellungen und Anleitung.`,
        touch: `Feld L: Start und Vorlage durch Ziehen des Fingers; Felder L und R zugleich: Absprung; Feld R kurz über dem Boden: Telemark; schnell noch einmal R: schmaler Telemark; Felder L und R zugleich: Landung auf beiden Beinen; nach dem Sprung Feld L: ${next}; in der Wiederholung Antippen des Bildes: Pause; Pause-Knopf: Menü mit Einstellungen und Anleitung.`,
        screen: `Bildschirm antippen: Start; beide Daumen zugleich: Absprung; Daumen ziehen: Vorlage; ein Daumen auf dem Bildschirm und der andere kurz über dem Boden: Telemark; schnell noch ein Tipp: schmaler Telemark; beide Daumen zugleich: Landung auf beiden Beinen; nach dem Sprung Bildschirm antippen: ${next}; in der Wiederholung Antippen des Bildes: Pause; Pause-Knopf: Menü mit Einstellungen und Anleitung.`,
        tilt: `Bildschirm antippen: Start; beide Daumen zugleich: Absprung; Handy kippen: Vorlage; ein Daumen kurz über dem Boden: Telemark; schnell der zweite Daumen: schmaler Telemark; beide Daumen zugleich: Landung auf beiden Beinen; nach dem Sprung Bildschirm antippen: ${next}; in der Wiederholung Antippen des Bildes: Pause; Pause-Knopf: Menü mit Einstellungen und Anleitung.`,
      };
      return `Sprung von der Schanze ${hillLabel}. ${how[controls]}`;
    },
    resume: "Zurück zum Spiel",
    continue: "Weiter",
    held: (touch: boolean) => `Pause. Nach einem ${touch ? "Tipp" : "Klick"} springst du weiter.`,
    resumeKey: " (Esc)",
    again: "Noch einmal",
    againKey: " (R)",
    watchKey: " (P)",
    keepKey: " (S)",
    changeHill: "Schanze wechseln",
    scenery: "Szenerie",
    exit: "Hauptmenü",
    replay: {
      watch: "Letzten Sprung ansehen",
      speed: (speed: string) => `Tempo: ${speed}`,
      fromStart: "Von vorn",
      end: "Weiterspringen",
      resume: "Zurück zur Wiederholung",
      other: "Zurück zu den Wieder\u00adholungen",
      jumpHere: "Auf dieser Schanze springen",
      keepLast: "Letzten Sprung speichern",
      notYet: "Den Sprung kannst du ansehen und speichern, sobald der Springer im Auslauf stehen bleibt.",
      position: "Zeitpunkt der Wiederholung",
      positionValue: (now: string, total: string) => `${now} s von ${total} s`,
      positionAt: (seconds) => `${seconds} s`,
      keptLast: "Der letzte Sprung ist unter „Wiederholungen“ gespeichert.",
      alreadyKept: "Dieser Sprung ist schon gespeichert.",
    },
    tiltQuestion:
      "Vorlage durch Kippen des Handys steuern? Der Browser fragt nach dem Zugriff auf den Bewegungssensor.",
    tiltYes: "Ja, durch Kippen",
    tiltNo: "Nein, mit dem Finger",
    tiltNoSensor: "Das Handy meldet keine Neigung: Diesmal steuerst du mit dem Finger.",
    turnLandscape: "Wenn du das Handy quer drehst, gibt es mehr Platz für den Sprung.",
    padKey: { left: "L", right: "R" },
    padName: (label: string, shown: readonly string[]) => `${label}. ${shown.join(", ")}`,
    leftPadHints: ["Vorlage", "Finger schieben"],
    rightPadHints: ["Landung", "1: Telemark, beide Tasten: 2 Füße"],
    gatePadHint: "nach dem Absprung",
    startPad: "Start",
    leftPadTilt:
      "Linke Bildschirmhälfte: Der erste Daumen auf dem Bildschirm ist die linke Taste, der zweite die rechte",
    leftPad: "Linke Taste: Start und Absprung; im Flug ändert senkrechtes Ziehen die Vorlage",
    rightPadTilt:
      "Rechte Bildschirmhälfte: Der erste Daumen auf dem Bildschirm ist die linke Taste, der zweite die rechte",
    rightPad:
      "Rechte Taste: Absprung zusammen mit der linken; im Flug Telemark, zusammen mit der linken Landung auf beiden Beinen",
    resumeJump: "Zurück zum Sprung",
  },

  announcement: {
    jumpStarted: "Sprung gestartet.",
    replayStarted: "Wiederholung des Sprungs. Klick oder Tipp ins Bild: Pause, Esc: Menü.",
    replayOver: {
      own: "Ende der Wiederholung. Klick oder Tipp ins Bild: neuer Sprung.",
      original: "Ende der Wiederholung. Klick oder Tipp ins Bild: Menü.",
    },
    replayReady: {
      mouse: "Mit der Taste P siehst du den Sprung an, mit S speicherst du ihn.",
      touch: "Im Menü kannst du den Sprung ansehen und speichern.",
      tilt: "Im Menü kannst du den Sprung ansehen und speichern.",
    },
    nextJump: {
      mouse: "Linke Taste oder R: noch einmal.",
      mouseWithoutLetters: "Linke Taste: noch einmal.",
      touch: "Feld L: noch einmal.",
      tilt: "Bildschirm antippen: noch einmal.",
    },
    contestNext: {
      mouse: "Linke Taste: weiter.",
      touch: "Feld L: weiter.",
      tilt: "Bildschirm antippen: weiter.",
    },
    contestOver: "Klick oder Tipp ins Bild: weiter.",
    record: "Neuer Rekord auf diesem Gerät.",
    disqualified: (reason: string) => `Disqualifikation: ${reason}`,
    distance: (distance: string) => `${distance} Meter`,
    landing: (distance: string) => `Landung: ${distance}`,
    fall: (distance: string) => `Sturz: ${distance}`,
    notes: (notes: string) => `Noten: ${notes}.`,
    points: (total: string) => `Ergebnis: ${total} Punkte.`,
  },

  hud: {
    playerName: "SPIELER 1",
    newRecord: "NEUER REKORD AUF DIESEM GERÄT!",
    recordOld: (distance, author) =>
      author !== undefined && author !== "" ? `ALT: ${distance}\u00a0m, ${author}` : `ALT: ${distance}\u00a0m`,
    recordSave: {
      saving: "SPEICHERE...",
      saved: "GESPEICHERT",
      visit: "WEG, SOBALD DIE SEITE ZU IST",
      failed: "SPEICHERN FEHLGESCHLAGEN",
    },
    startIn: (seconds) => `Start in ${seconds} s`,
    neededToLead: (total: string, distance: string) => `FÜR PLATZ 1: ${total} ｐｋｔ (= ${distance} ｍ)`,
    contestFirst: (distance, value) => `Sprung 1: ${distance}, ${value}`,
    contestSum: (value) => `Zusammen ${value} Pkt.`,
    contestPlace: (place, jumps) => `Platz ${place} nach ${jumps} ${jumps === 1 ? "Sprung" : "Sprüngen"}`,
    contestTotal: (total: string, place: number) => `${total} (${place})`,
    disqualified: (reason: string) => `DISQ. ${reason}`,
    distance: (distance: string) => `${distance}\u2009ｍ`,
    speed: (speed: string) => `${speed}\u2009ｋｍ／ｈ`,
    points: (total: string) => `${total}\u2009ｐｋｔ`,
    replay: (speed: string) => `WIEDERHOLUNG ${speed}`,
    replayPaused: (speed: string) => `WIEDERHOLUNG ${speed}: PAUSE`,
    phase: {
      crash: "STURZ",
      gate: "BALKEN",
      inrun: "ANLAUF",
      takeoff: "ABSPRUNG",
      flight: "FLUG",
      landing: "LANDUNG",
      outrun: "AUSLAUF",
    },
    prompts: {
      mouse: {
        replay: "KLICK: PAUSE   ESC: MENÜ",
        replayMenu: "KLICK: MENÜ",
        nextJump: "KLICK: NOCHMAL   ESC: MENÜ",
        onward: "KLICK: WEITER   ESC: MENÜ",
        start: "LINKE TASTE: START",
        takeoff: "BEIDE TASTEN AN DER KANTE",
        lean: "MAUS: VORLAGE",
        telemark: "TASTE KURZ VOR DEM BODEN: TELEMARK",
        width: "SCHNELL ZWEITE TASTE: SCHMALER TELEMARK",
        twoFeet: "BEIDE ZUGLEICH: AUF BEIDEN BEINEN",
      },
      touch: {
        replay: "BILD ANTIPPEN: PAUSE",
        replayMenu: "BILD ANTIPPEN: MENÜ",
        nextJump: "L: NOCHMAL",
        onward: "L: WEITER",
        start: "Du kannst starten",
        takeoff: "L+R AN DER KANTE: ABSPRUNG",
        lean: "IN FELD L ZIEHEN: VORLAGE",
        telemark: "R KURZ VOR DEM BODEN: TELEMARK",
        width: "GLEICH NOCHMAL R: SCHMALER TELEMARK",
        twoFeet: "L+R: AUF BEIDEN BEINEN",
      },
      screen: {
        lean: "DAUMEN ZIEHEN: VORLAGE",
        telemark: "2. DAUMEN VOR DEM BODEN: TELEMARK",
        width: "GLEICH NOCHMAL: SCHMALER TELEMARK",
      },
      tilt: {
        replay: "BILD ANTIPPEN: PAUSE",
        replayMenu: "BILD ANTIPPEN: MENÜ",
        nextJump: "BILDSCHIRM ANTIPPEN: NOCHMAL",
        onward: "BILDSCHIRM ANTIPPEN: WEITER",
        start: "Du kannst starten",
        takeoff: "ZWEI DAUMEN AN DER KANTE: ABSPRUNG",
        lean: "HANDY KIPPEN: VORLAGE",
        telemark: "DAUMEN KURZ VOR DEM BODEN: TELEMARK",
        width: "GLEICH 2. DAUMEN: SCHMALER TELEMARK",
        twoFeet: "2 DAUMEN ZUGLEICH: AUF BEIDEN BEINEN",
      },
    },
  },

  diagnostics: {
    rate: (framesPerS: string, versionLabel: string) => `${framesPerS} B/s · ${versionLabel}`,
    interval: (spread: string) => `Frame ${spread} ms`,
    cost: (sim: string, draw: string) => `Sim. ${sim} · Zeichn. ${draw} ms`,
    losses: (dropped: string, long: number) => `verlorene Schritte ${dropped} · lange Frames ${long}`,
  },
};
