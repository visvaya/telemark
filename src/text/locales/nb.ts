import type { Messages } from "../messages";
import { pluralIn } from "../plural";

const plural = pluralIn("nb");
const competitions = (count: number): string => `${count} renn`;
const wins = (count: number): string => `${count} ${plural(count, { one: "seier", other: "seire" })}`;
const replayCount = (count: number): string => `${count} ${plural(count, { one: "reprise", other: "repriser" })}`;

const TELEMARK = "Telemark er et nedslag med det ene beinet foran det andre.";

const mouseSteps = (letters: boolean): readonly string[] => [
  `Når vinden passer deg, klikker du med venstre museknapp${letters ? " (eller trykker Z)" : ""}, og hopperen setter utfor. Du har 16 sekunder på deg til å starte.`,
  `Rett før hoppkanten trykker du begge museknappene samtidig${letters ? " (eller Z og X)" : ""} og slipper dem etter satsen. Én knapp gir en svakere sats.`,
  "Du drar musen mot deg og skyver den fra deg for å lene hopperen; det samme gjør du med piltastene opp og ned.",
  `${TELEMARK} Rett over bakken trykker du venstre eller høyre knapp, helst omtrent 0,4 sekunder før nedslaget. Trykker du den andre knappen rett etter den første, blir telemarken smal; jo lengre pause, desto bredere.`,
  "Trykker du begge knappene samtidig, lander hopperen på to bein. Det er tryggere i svært lange hopp, men stilkarakterene blir lavere.",
  `Når stilkarakterene kommer, klikker du med venstre knapp${letters ? " (eller trykker R)" : ""} og går videre til neste hopp. Når hopperen har stanset på sletta, ${letters ? "viser tasten P reprisen av hoppet, og S beholder det" : "kan du se og beholde hoppet i menyen"}. I reprisen kan Mellomrom eller et klikk på bildet sette den på pause og starte den igjen.`,
  "Esc åpner menyen med innstillingene og denne veiledningen; spillet står da stille. Fullskjerm slår du på i menyen eller med F11 i nettleseren.",
];

const CONFIRM_REMOVE = "Vil du virkelig slette?";

export const messages: Messages = {
  appName: "Telemark",
  version: (version) => `versjon ${version}`,
  back: "Tilbake",

  screenBar: {
    hillOfDay: "Dagens bakke",
    record: "Bakrekord",
    jumper: "Hopper",
    save: "Lagring",
    onThisDevice: "På denne enheten",
    notStored: "Ingenting lagres",
    used: "Brukt",
    usedOf: (used: string, budget: string) => `${used} av ${budget}`,
    newHill: "Ny bakke",
    atMidnight: "ved midnatt",
    next: "Neste",
    winner: "Vinner",
    version: "Versjon",
    event: (n: number, of: number) => `${n} av ${of}`,
    starts: (name: string) => `starter ${name}`,
    nextEvent: (hill: string, n: number, of: number) => `${hill}, ${n} av ${of}`,
  },
  fileNotRead: "Den valgte filen kunne ikke leses. Du kan velge den en gang til.",
  nameLettersMissing: "Spillet har ikke slike bokstaver eller tegn: du kan skrive navnet med latinske bokstaver.",
  hillLabel: (name, kPointM) => `${name} K${kPointM}`,
  fallbackHill: (number) => `Bakke ${number}`,
  townHills: ["Zakopane 1", "Zakopane 2", "Karpacz", "Wisła", "Szczyrk"],
  ownHills: {
    "own-3": "Øvingen",
    "own-14": "Haren",
    "own-15": "Lysningen",
    "own-16": "Lyngen",
    "own-17": "Frosten",
    "own-18": "Solsiden",
    "own-19": "Kvelden",
    "own-20": "Isen",
    "own-21": "Fønvinden",
    "own-22": "Falken",
    "own-23": "Ørnen",
    "own-24": "Edelgrana",
    "own-25": "Eggen",
    "own-26": "Tinden",
    "own-27": "Gemsen",
    "own-28": "Skaret",
    "own-29": "Grana",
    "own-30": "Toppen",
    "own-31": "Skredet",
    "own-32": "Stormen",
    "own-33": "Breen",
    "own-34": "Tordenen",
    "own-35": "Kjempen",
  },

  format: { decimalSeparator: ",", dateLocale: "nb-NO" },
  punctuation: { list: ", ", notes: "; ", sentenceEnd: ".", sentenceGap: " ", parts: " · " },
  fileNames: { replay: "reprise", replays: "repriser", contest: "renn" },
  page: {
    loading: "Telemark: spillet lastes inn. Hvis denne teksten blir stående,",
    reload: "last inn siden på nytt",
    oldBrowser:
      "Denne nettleseren er for gammel for Telemark. Spillet virker i Chrome og Edge fra versjon 109, i Firefox fra versjon 113 og i Safari fra versjon 16.4: oppdater nettleseren eller åpne spillet i en annen.",
    noScript: "Telemark trenger JavaScript, og det er slått av i denne nettleseren.",
  },

  pageTitle: {
    hills: "Valg av bakke",
    outfit: "Drakt",
    howTo: "Slik hopper du",
    install: "Spillet som app",
    about: "Om spillet",
    settings: "Innstillinger",
    replays: "Repriser",
    more: "Mer",
    privacy: "Personvern",
    competitionSetup: "Renn",
    competition: (hillLabel) => `Renn: ${hillLabel}`,
    cupStandings: "Verdenscupen: sammenlagt",
    cupEnd: "Verdenscupen: sluttresultat",
    teamCupStandings: "Lagcupen: sammenlagt",
    teamCupEnd: "Lagcupen: sluttresultat",
    jump: (hillLabel) => `Hopp: ${hillLabel}`,
    withApp: (screen, app) => `${screen} · ${app}`,
  },

  disqualificationReasons: {
    timeout: "startfristen gikk ut",
    earlyTakeoff: "for tidlig sats",
  },

  menu: {
    homage: { before: "Inspirert av ", original: "Deluxe Ski Jump 2", after: " (Mediamond, Jussi Koskela)" },
    navigation: "Hovedmeny",
    training: "Trening",
    challenge: "Dagens utfordring",
    replays: "Repriser",
    outfit: "Drakt",
    settings: "Innstillinger",
    howTo: "Slik hopper du",
    install: "Spillet som app",
    about: "Om spillet",
    more: "Mer",
    loadFiles: "Last inn DSJ2-filer",
    quit: "Avslutt spillet",
    quitRefused: (mac) =>
      `Spil|let kan ikke lukke den|ne fa|nen selv. Du lukker den med kryss|et el|ler med ${mac ? "Cmd+W" : "Ctrl+W"}, og full|skjer|men går du ut av med ${mac ? "Ctrl+Cmd+F" : "F11"}.`,
    originalCount: (count) => `Bakker fra DSJ2: ${count}. `,
    filesRemembered: (withExe: boolean, withDat: boolean) =>
      `Filene (${[withExe && "Dsj.exe", withDat && "Dsj.dat"].filter(Boolean).join(", ")}) er husket i denne nettleseren.`,
    filesNotRemembered: "Denne nettleseren kan ikke huske dem: når siden lukkes, må du velge dem på nytt.",
    filesForgotten: "De huskede DSJ2-filene er fjernet fra spillet.",
    filesNotForgotten:
      "Nettleseren fjernet ikke de huskede DSJ2-filene. Du kan prøve igjen etter at spillet er lastet inn på nytt.",
    forgetFiles: "Fjern de huskede DSJ2-filene fra spillet",
    notPersistent: "Nettleseren tillater ikke lagring av data: rekordene forsvinner når siden lukkes.",
    replaysNotStored: "Reprisene kunne ikke lagres: nye repriser kan forsvinne når siden lukkes.",
  },

  more: {
    filesHelp:
      "Bakkene fra DSJ2 ligger i filen Dsj.exe i din kopi av spillet. Filene blir værende i nettleseren, ingenting sendes noe sted.",
    homage:
      "Telemark er inspirert av Deluxe Ski Jump 2. Jussi Koskela laget et spill der noen få musebevegelser er nok for å kjenne flukten.",
    dsj2: "DSJ2",
    dsj2Site: "mediamond.fi",
    dsj2Label: "Deluxe Ski Jump 2, Mediamond-nettstedet, åpnes i nettleseren",
    sourceCode: "Kildekode",
    sourceCodeHost: "GitHub",
    sourceCodeLabel: "Kildekode på GitHub, åpnes i nettleseren",
  },

  competition: {
    setupTitle: "Renn",
    kind: "Type renn",
    kinds: { individual: "Individuelt", team: "Lag" },
    teams: "Lag",
    teamName: (number) => `Lag ${number}`,
    lastTeam: "Minst ett lag må være med i rennet.",
    teamControl: "Hele laget",
    teamControls: { player: "spillere", cpu: "datamaskin", mixed: "blandet" },
    memberControls: { player: "spiller", cpu: "datamaskin" },
    country: "Land",
    noCountry: "ingen",
    controlLabel: (who) => `Styring: ${who}`,
    setMembers: "Velg hoppere",
    setMembersOf: (team) => `Velg hoppere: ${team}`,
    teamNameLabel: (team) => `Lagnavn: ${team}`,
    memberNameLabel: (who) => `Navn på hopperen: ${who}`,
    editJumper: "Rediger hopperen",
    editJumperOf: (who) => `Rediger hopperen: ${who}`,
    editTeam: "Rediger laget",
    editColours: "Rediger lagfargene",
    editColoursOf: (team) => `Rediger lagfargene: ${team}`,
    defaultColours: "Standardfarger",
    defaultColoursOf: (team) => `Standardfarger: ${team}`,
    teamColours: (team) => `Lagfarger: ${team}`,
    swatchOf: (who, part, colour) => `${who}, ${part}: ${colour}`,
    previewOf: (who) => `Forhåndsvisning av hopperen i valgt drakt: ${who}`,
    teamWatchCpu: "Se datamaskinens hopp",
    teamSummary: (count) => (count === 1 ? "1 lagrenn" : `Lagcupen: ${competitions(count)}`),
    secondRound: "Rekkefølge i andre omgang",
    secondRounds: {
      fis: "siste lag først (FIS)",
      original: "som i første omgang (DSJ2)",
    },
    hills: "Bakker",
    ownHills: "Egne",
    originalHills: "Fra DSJ2",
    selectAllHills: "Velg alle",
    clearHills: "Velg ingen",
    noHill: "Rennet trenger minst én bakke.",
    doubleCup: "Dobbel cup",
    doubleCupNote: (on) =>
      on
        ? "Hver valgt bakke får to renn: først ett i alle bakkene etter tur, deretter en runde til i samme rekkefølge."
        : "Hver valgt bakke får ett renn. Med dobbel cup blir det to, med bakkene i samme rekkefølge.",
    summary: (count) => (count === 1 ? "1 renn" : `Verdenscupen: ${competitions(count)}`),
    competitionOf: (n, of) => `Renn ${n} av ${of}`,
    classification: "Sammenlagt",
    toCupEnd: "Sluttresultat",
    cupTitle: "Verdenscupen",
    teamCupTitle: "Lagcupen",
    cupAfter: (n, of) => `Etter ${n} av ${of} renn`,
    eventCount: (count) => competitions(count),
    cupNext: "Neste renn",
    cupPoints: "Poeng",
    cupLastPoints: "Siste",
    cupGained: (points) => (points === 0 ? "0" : `+${points}`),
    leader: "leder",
    repeat: "Gjenta rennet",
    cupTableName: "Cupens sammenlagt",
    teamCupTableName: "Lagenes sammenlagt",
    skippedPlaces: "hoppede over plasser",
    yourRow: "din rad",
    wholeTable: "Hele tabellen",
    less: "Mindre",
    wholeStandings: "Hele sammenlagt",
    placeNamed: (place) => `Plass ${place}.`,
    teamJumps: "Lagets hopp",
    podium: "Seierspallen",
    podiumEntry: (place, name, points, won) => `${place}. plass: ${name}, ${points} poeng, ${wins(won)}`,
    podiumWins: (won) => wins(won),
    cupPointsText: (points) => `${points} p`,
    players: "Spillere",
    playerName: (number) => `Spiller ${number}`,
    cpus: "Datamotstandere",
    levels: ["svakest", "svak", "middels", "god", "super", "tilfeldig"],
    levelLabel: (name) => `Nivå: ${name}`,
    takesPart: (name) => `${name} er med`,
    watchCpu: "Se motstandernes hopp",
    disqualificationRule: "Diskvalifikasjon",
    disqualificationRules: {
      original: "straffepoeng (DSJ2)",
      fis: "0 poeng for omgangen (FIS)",
    },
    rivalLanding: "Datamotstandernes nedslag",
    rivalLandings: {
      original: "som i DSJ2",
      improved: "forbedret",
    },
    start: "Start rennet",
    nobody: "Minst én hopper må være med i rennet.",
    boardTitle: "Renn",
    round: (round) => `${round}. omgang`,
    teamRound: (round) => `omgang ${round}`,
    afterRoundShort: (round) => `Etter ${round}. omgang`,
    afterRound: (round) => `Resultater etter ${round}. omgang`,
    finalTitle: "Sluttstilling",
    next: (name) => `Neste: ${name} hopper`,
    nextRound: "Neste omgang",
    menu: "Meny",
    abandon: "Avbryt rennet",
    leaveJump: "Forlat konkurransen",

    abandonQuestion: "Gå ut av rennet?",
    abandonLeave: "Gå til menyen (rennet blir lagret)",
    abandonEnd: "Avslutt rennet (det lagrede slettes)",
    abandonBack: "Gå tilbake",
    keptLine: (parts) => parts.join(" · "),
    keptCompetition: (n, of) => `renn ${n} av ${of}`,
    keptStandings: (n, of) => `sammenlagt etter ${n} av ${of}`,
    keptOver: "sluttresultat",
    keptFinal: "sluttstilling",
    keptTeams: "lagrenn",
    keptUnreadable: "kan ikke leses i denne versjonen av spillet",
    originalHillsByNumber: (numbers) =>
      numbers.length === 1 ? `bakke nr. ${numbers.join("")} fra DSJ2` : `bakkene nr. ${numbers.join(", ")} fra DSJ2`,
    missingHills: (hills, originalOnly) =>
      `Noen av bakkene i dette rennet mangler: ${hills}. ${
        originalOnly
          ? "Bakkene fra DSJ2 dukker opp når DSJ2-filene er lastet inn i hovedmenyen; det lagrede rennet venter."
          : "De egne bakkene i denne listen finnes ikke i denne versjonen av spillet, så rennet kan ikke fullføres her."
      }`,
    replaceQuestion: (kept) => `Du har et lagret renn (${kept}). Vil du starte et nytt? Det nye erstatter det lagrede.`,
    replaceYes: "Ja, start et nytt",
    replaceNo: "Nei, gå tilbake",
    saveToFile: "Lagre til fil",
    fileTitle: "Renn fra Telemark",
    fileSaved: {
      shared: "Rennfilen er delt.",
      downloaded: "Rennfilen er klar: nettleseren lagrer den eller spør hvor den skal lagres.",
      cancelled: "",
    },
    loadFromFile: "Last inn renn fra fil",
    fileRefused: {
      notContest: "Dette er ikke en rennfil fra Telemark.",
      newer: "Denne filen er lagret av en nyere versjon av spillet.",
      damaged: "Rennfilen er skadet eller ufullstendig.",
    },
    startList: "Startliste",
    duringRound: (round) => `Resultater underveis i ${round}. omgang`,
    columns: {
      place: "Plass",
      placeShort: "Pl.",
      startNumber: "Startnummer",
      startNumberShort: "Nr.",
      name: "Hopper",
      team: "Lag",
      jump: (round) => `${round}. hopp`,
      total: "Totalt",
      jumper: "Hopper",
      loss: "Avstand",
      distance: "Distanse",
      jumps: "Hopp (m)",
      series: (round) => `${round}. omgang`,
      rounds: "Omganger 1 og 2",
      wins: "Seire",
    },
    cupTieRule:
      "Ved poenglikhet står den med flest seire øverst, deretter teller andreplasser og så videre; er alt likt, avgjør loddtrekning.",
    teamCupTieRule:
      "Ved poenglikhet står laget med flest seire øverst, deretter teller andreplasser og så videre; er alt likt, avgjør loddtrekning.",
    distance: (distance) => `${distance} m`,
    pointsUnit: "poeng",
    pointsUnitShort: "p",
    fell: "fall",
    disqualifiedShort: "disk.",
    disqualified: "diskvalifisert",
    place: (place) => `${place}.`,
    startNumberSpoken: (n) => `startnummer ${n}`,
    noJump: "-",
    nextJumper: "hopper nå",
    nextJumperShort: "hopper",
    hillRecord: (distance, holder) => `Rekord: ${distance} m${holder === undefined ? "" : `, ${holder}`}`,
    noHillRecord: "Rekord: -",
    nextWithPlace: (name, place) => `Neste: ${name} hopper (${place}.)`,
    hudName: (name, round) => `${name.toUpperCase()} · ${round}. OMG.`,
    skip: "Hopp over",
    skipKey: " (Enter)",
  },

  size: {
    kb: (amount) => `${amount}\u00a0kB`,
    mb: (amount) => `${amount}\u00a0MB`,
  },

  nowPlaying: {
    training: (hillLabel) => `Trening: ${hillLabel}`,
    challenge: (hillLabel: string) => `Dagens utfordring: ${hillLabel}`,
  },

  challenge: {
    title: "Dagens utfordring",
    intro: (attempts: number) =>
      `Samme bakke og samme vind for alle. Du har ${attempts} forsøk om dagen, og det beste går inn i tabellen. Et forsøk teller først etter satsen.`,
    today: "I dag",
    dayHeading: (day: string, hillLabel: string) => `${day}: ${hillLabel}`,
    calendar: "Kalender",
    firstDay: "Første dag",
    previousDay: "Forrige dag",
    nextDay: "Neste dag",
    nextHill: (time: string) => `Ny bakke kl.\u00a0${time}.`,
    dayPast: "Denne dagen er over. Du kan se på tabellen og hoppene.",
    attemptsLeft: (count: number) => `Forsøk igjen: ${count}`,
    noAttempts: "Dagens forsøk er brukt opp.",
    name: "Navn i tabellen",
    nameMissing: "Et hopp krever et navn til tabellen.",
    badName: "Dette navnet kan ikke stå i tabellen: det trengs et annet.",
    changeName: "Endre navnet",
    nameChanged: "Navnet i tabellen er endret.",
    jump: "Hopp",
    asking: "Spør serveren…",
    loading: "Laster tabellen…",
    retry: "Prøv igjen",
    errors: {
      offline: "Ingen forbindelse med serveren. Resten av spillet virker uten nett.",
      tooMany: "For mange forespørsler på kort tid: du kan prøve igjen om litt.",

      failed: "Kunne ikke lagres",
      otherRevision:
        "Denne versjonen av spillet er eldre enn utfordringen. Utfordringen åpner når spillet er oppdatert.",
      dayFull: "Serveren tar ikke imot flere nye forsøk i dag.",
      dayOver: "Den dagen er over: nedenfor er den nye bakken.",
    },
    tableName: "Tabell",
    placeName: (place: number, name: string) => `${place}. ${name}`,
    ownName: (name: string) => `${name} (deg)`,
    points: (points: string) => `${points}\u00a0p`,
    empty: "Tabellen er fortsatt tom.",
    watch: "Se",
    watchJump: (name: string) => `Se hoppet: ${name}`,
    watchLater: (minutes: number) => `Hoppene fra denne dagen kan ses ${minutes}\u00a0minutter etter at dagen er over.`,
    keeps: (days: number) =>
      `Serveren lagrer navnet, hoppet med resultatet, tidspunktene for når det startet og ble sendt, og en kode laget på denne enheten i ${days}\u00a0dager etter hoppdagen. Alle ser navnet og resultatet i tabellen, ved like navn også tre tegn laget av koden, og kan se hoppet når dagen er over. I løpet av dagen teller serveren forsøkene som er brukt med koden. Den spør ikke om e-post eller passord.`,
    forget: "Slett resultatene mine",
    confirmForget: "Vil du virkelig slette resultatene dine?",
    confirmForgetNote: "De slettes når du velger «Vil du virkelig slette resultatene dine?» en gang til.",
    forgetting: "Sletter…",
    forgotten: "Resultatene er slettet. Forsøkene som er brukt i dag, forblir brukt.",
    forgetFailed: "Ikke alle resultatene kunne slettes: du kan prøve igjen.",
    yourJump: (result: string) => `Ditt hopp: ${result}`,
    place: (place: number) => `Plass i tabellen: ${place}.`,
    sending: "Sender hoppet…",
    waiting: {
      kept: (minutes: number) =>
        `Hoppet venter på å bli sendt. Serveren tar imot det i ${minutes}\u00a0minutter fra forsøket begynte.`,
    },
    resend: "Send igjen",
    pendingFirst: "Det forrige hoppet må komme frem først.",
    lapsed:
      "Hoppet startet ikke: ventingen på bommen varte så lenge at serveren ikke lenger ville tatt imot det. Ingen forsøk er brukt.",
    dropped: {
      expired: (minutes: number) =>
        `Hoppet kunne ikke lagres: det har gått mer enn ${minutes} minutter siden forsøket begynte.`,
      alreadySent: "Dette forsøket har allerede et lagret hopp.",
      otherRevision: "Hoppet kunne ikke lagres: det kommer fra en annen versjon av spillet enn utfordringen bruker nå.",
      badName: "Hoppet kunne ikke lagres: dette navnet kan ikke stå i tabellen.",
      other: "Serveren tok ikke imot hoppet.",
    },
    backToChallenge: "Tilbake til dagens utfordring",
    leave: {
      free: "Å gå ut før satsen koster ikke noe forsøk.",
      used: "Forsøket er brukt: går du ut, går dette hoppet tapt.",
      scored: "Resultatet av hoppet teller.",
    },
  },

  replays: {
    title: "Repriser",
    intro:
      "Her finner du repriser av bakkerekorder, beholdte og siste hopp og innlastede repriser: .rpl-filer fra DSJ2 og reprisefiler fra dette spillet. Bakkerekorden lagres av seg selv; et annet hopp beholder du i hoppmenyen eller reprisemenyen: «Behold forrige hopp».",
    load: "Last inn repriser (*.rpl, reprisefil *.json eller arkiv *.zip)",
    needsGame:
      "Re|pri|ser fra DSJ2 tren|ger bak|ke|ne fra DSJ2, og de duk|ker opp når DSJ2-fi|le|ne er las|tet inn i ho|ved|me|ny|en.",
    notReplay: "Dette er ikke en re|pri|se|fil fra DSJ2 (.rpl).",
    damaged: "Re|pri|se|filen er ska|det: kon|troll|sum|men stem|mer ikke.",
    badValues: "Re|pri|sen har ugyl|di|ge data og kan ikke spil|les av.",
    noHill: (hillNumber) =>
      `Den inn|las|te|de Dsj.exe har in|gen bakke nr. ${hillNumber}, som den|ne re|pri|sen er fra.`,
    groups: { record: "Bakkerekorder", kept: "Beholdte", recent: "Siste hopp", loaded: "Innlastede" },
    empty: "Det finnes ingen lagrede repriser ennå.",
    row: (distance, points, date, size) => `${distance} · ${points}\u00a0p · ${date} · ${size}`,
    when: (day, time) => `${day}\u00a0${time}`,
    distance: (metres, fell) => (fell ? `${metres}\u00a0m (fall)` : `${metres}\u00a0m`),
    watch: "Se",
    keep: "Behold",
    remove: "Slett",
    confirmRemove: CONFIRM_REMOVE,
    confirmRemoveRow: (replay) => `Vil du virkelig slette reprisen ${replay}?`,
    usage: (count, used, budget) => `Repriser: ${count}; ${used} av ${budget} er brukt.`,
    removeOldest: "Slett de eldste",
    removeOldestCount: "Hvor mange av de eldste skal slettes (rekordene beholdes)",
    removed: (count) => `Re|pri|ser slet|tet: ${count}.`,
    keptFull:
      "Det er ikke mer plass til be|hold|te re|pri|ser (100). Vil du be|hol|de nye, hol|der det å slet|te eld|re.",
    loadedFull:
      "Det er ikke mer plass til inn|las|te|de re|pri|ser (100). Vil du las|te inn nye, hol|der det å slet|te eld|re.",
    alreadyKept: "Dette hoppet er allerede beholdt.",
    keptDone: "Be|holdt.",
    cleanedAway:
      "Ikke be|holdt. Slet|te|regelen for re|pri|ser i inn|stil|lin|ge|ne vil|le ha fjer|net det med en gang.",
    olderRemoved: (count) =>
      `Slet|te|regelen for re|pri|ser i inn|stil|lin|ge|ne fjer|net eld|re re|pri|ser: ${count}.`,
    notReady: "Reprisene lastes fortsatt inn; om et øyeblikk kan du prøve igjen.",
    removeArmed: `Du slet|ter ved å vel|ge «${CONFIRM_REMOVE}» en gang til.`,
    select: (replay) => `Velg: ${replay}`,
    rowAction: (action, replay) => `${action}: ${replay}`,
    foldedSelected: (count) => `Valgt: ${count}`,
    selectAll: "Velg alle",
    selectNone: "Fjern alle valg",
    exportSelected: (count) => `Eksporter valgte (${count})`,
    removeSelected: (count) => `Slett valgte (${count})`,
    confirmRemoveSelected: (count) => `Vil du virkelig slette ${replayCount(count)}?`,
    exportTitle: "Repriser fra Telemark",
    exported: {
      shared: "Filen med re|pri|se|ne er delt.",
      downloaded: "Filen med re|pri|se|ne er klar: nett|le|se|ren lag|rer den el|ler spør hvor den skal lag|res.",
      cancelled: "",
    },
    imported: (added, already) =>
      already === 0
        ? `Re|pri|ser las|tet inn: ${added}.`
        : `Re|pri|ser las|tet inn: ${added}; al|le|re|de be|holdt: ${already}.`,
    importUnreadable: (count) => `Re|pri|ser som ikke kun|ne leses: ${count}.`,
    importSkipped: (count) => `Hop|pet over fi|ler som ikke er re|pri|ser: ${count}.`,
    importUnplaceable: (count, reasons) => `Re|pri|ser fra DSJ2 som ikke ble lagt til: ${count}. ${reasons.join(" ")}`,
    importCleanedAway: (count) =>
      `Hop|pet over for|di slet|te|regelen for re|pri|ser i inn|stil|lin|ge|ne vil|le ha fjer|net dem med en gang: ${count}.`,
    importUntrue: (count) => `Hop|pet over for|di de ikke stem|mer med re|sul|ta|tet i filen: ${count}.`,
    notReplayFile: "Dette er ver|ken en re|pri|se|fil fra DSJ2 (.rpl) el|ler en re|pri|se|fil fra det|te spil|let.",
    onlyForVisit: "Denne nettleseren kan ikke lagre repriser varig: de forsvinner når siden lukkes.",
    budgetFull: "Re|pri|se|ne fyl|ler hele plas|sen de har. Vil du lag|re nye, hol|der det å slet|te eld|re.",
    notTrue:
      "Den|ne re|pri|sen pas|ser ikke til den|ne ver|sjo|nen av spil|let el|ler er ska|det, så den kan ikke ses.",
    hillMissing:
      "Bak|ken til den|ne re|pri|sen fin|nes ikke i spil|let: bak|ke|ne fra DSJ2 duk|ker opp når DSJ2-fi|le|ne er las|tet inn i ho|ved|me|ny|en.",
    hillRetired:
      "Dette hop|pet ble gjort i en tid|li|ge|re ut|gave av bak|ken som spil|let ikke len|ger har, så re|pri|sen kan ikke ses. Du kan slet|te den.",
    retiredHill: (hillLabel) => `${hillLabel} (gammel form)`,
    rplExport: "Eksporter .rpl",
    rplExportLabel: (replay) => `Eksporter til DSJ2-fil (.rpl): ${replay}`,
    rplTitle: "Reprise til DSJ2",
    rplApproximate:
      "I DSJ2 gir det|te hop|pet sam|me re|sul|tat, men hop|pe|rens be|ve|gel|ser (for ek|sem|pel et|ter et fall) kan se litt an|ner|le|des ut.",
    rplExportSelected: (count) => `Eksporter valgte til .rpl (${count})`,
    rplCheckingMany: (done, all) => `Sjek|ker hopp til DSJ2-fi|ler: ${done} av ${all}…`,
    rplExportedMany: (files, outcome, counts) =>
      [
        `${outcome === "shared" ? "Del|te .rpl-fi|ler" : "Kla|re .rpl-fi|ler"}: ${files}${files > 1 ? " (i et .zip-ar|kiv)" : ""}.${outcome === "shared" ? "" : " Nett|le|se|ren lag|rer dem el|ler spør hvor de skal lag|res."}`,
        counts.approximate > 0
          ? `Med små for|skjel|ler i hop|pe|rens be|ve|gel|ser, men sam|me re|sul|tat: ${counts.approximate}.`
          : "",
        counts.unfit > 0 ? `Kunne ikke lag|res: ${counts.unfit}.` : "",
        counts.ownHills > 0 ? `Hop|pet over for|di de er fra egne bak|ker: ${counts.ownHills}.` : "",
        "I DSJ2 kan du åpne dem når de lig|ger i spil|lets map|pe.",
      ]
        .filter((part) => part !== "")
        .join(" "),
    rplNoneFit: (unfit, ownHills) =>
      [
        "Ingen av de valg|te hop|pene kan lag|res som .rpl.",
        unfit > 0 ? `Får ikke plass i en DSJ2-fil: ${unfit}.` : "",
        ownHills > 0 ? `Fra egne bak|ker, som DSJ2 ikke kjen|ner: ${ownHills}.` : "",
      ]
        .filter((part) => part !== "")
        .join(" "),
    keepForGood: "Behold for alltid",
    rplExported: {
      shared: ".rpl-filen er delt. I DSJ2 kan du åpne den når den lig|ger i spil|lets map|pe.",
      downloaded:
        ".rpl-filen er klar: nett|le|se|ren lag|rer den el|ler spør hvor den skal lag|res. I DSJ2 kan du åpne den når den lig|ger i spil|lets map|pe.",
      cancelled: "",
    },
    rplUnfit:
      "Dette hop|pet kan ikke lag|res som .rpl: en DSJ2-fil har ikke plass til alle tryk|ke|ne som hop|pet re|a|ger|te på (for ek|sem|pel en sats med bare høy|re knapp el|ler to at|skil|te trykk i sat|sen).",
    rplUnfitMotion:
      "Dette hop|pet kan ikke lag|res som .rpl. En DSJ2-fil har plass til om|trent 15 s med le|ning (med mus, fin|ger el|ler vip|ping), og i det|te hop|pet var|te den len|ger, for ek|sem|pel et|ter et fall.",
    rplUnfitDiffers: "Dette hop|pet kan ikke lag|res som .rpl: DSJ2-filen vil|le ha spilt av et an|net hopp.",
  },

  gameFiles: {
    datOnly: "Dsj.dat er lastet inn. Bakkene ligger i Dsj.exe: det holder å velge den filen også.",
    noExe: "Dsj.exe er ikke blant de valgte filene.",
    loaded: (count) => `Bakker lastet inn: ${count}.`,
    loadedWithNames: (count) => `Bakker lastet inn: ${count}.`,
    loadedWithoutDat: (count) => `Bakker lastet inn: ${count}. Den valgte Dsj.dat ble ikke brukt.`,
    unreadable: "Filene kunne ikke leses: de er ikke DSJ2-filer i versjon 2.10P, eller de er skadet.",
  },

  hills: {
    title: "Velg bakke til treningen",
    own: "Egne bakker",
    original: "Bakker fra DSJ2",
    kPoint: (kPointM) => `K${kPointM}`,
    recordWord: "rekord",
    recordShort: "Rek.",
    watchRecord: "Reprise",
    watchRecordLabel: (hillLabel) => `Reprise av rekorden: ${hillLabel}`,
  },

  flags: {
    unknownCountry: "Ukjent land",
    // oxfmt-ignore
    countryName: {
      AT: "Østerrike", AU: "Australia", BE: "Belgia", BY: "Belarus", CA: "Canada", CH: "Sveits", CN: "Kina",
      CZ: "Tsjekkia", DE: "Tyskland", DK: "Danmark", EE: "Estland", ENG: "England", FI: "Finland", FR: "Frankrike",
      GB: "Storbritannia", HU: "Ungarn", IE: "Irland", IS: "Island", IT: "Italia", JP: "Japan", KR: "Sør-Korea",
      KZ: "Kasakhstan", LT: "Litauen", LV: "Latvia", NL: "Nederland", NO: "Norge", PL: "Polen", RU: "Russland",
      SE: "Sverige", SI: "Slovenia", SK: "Slovakia", UA: "Ukraina", US: "USA",
    },
  },

  settings: {
    title: "Innstillinger",
    language: "Språk",
    languageAuto: "fra nettleseren",
    languageFailed: "Språket kunne ikke lastes ned. Det hjelper å laste siden på nytt med nett.",
    signFont: "Skrift for tegnene",
    signFontName: { pixel: "pikselskrift", system: "fra enheten" },
    leanTilt: "Lening: vipping",
    leanFinger: "Lening: finger",
    touchAreaZones: "Berøring: to felt",
    touchAreaScreen: "Berøring: hele skjermen",
    sensitivityGroup: "Følsomhet i styringen",
    sensitivityDown: "Lavere følsomhet",
    sensitivityUp: "Høyere følsomhet",
    replays: {
      group: "Innstillinger for repriser",
      recent: (count) => (count === 0 ? "Lagre de siste hoppene: av" : `Lagre de siste hoppene: ${count}`),
      maxAge: "Slett repriser eldre enn (dager)",
      maxSize: "Slett de eldste når reprisene tar mer enn (MB)",
      recordsStay:
        "Begge reglene sletter beholdte og innlastede repriser og de siste hoppene; alderen regnes fra dagen for hoppet. Bakkerekordene slettes ikke.",
      sliderOn: "Glidebryter i reprisen: på",
      sliderOff: "Glidebryter i reprisen: av",
      sliderNote: "Med glidebryteren under reprisebildet kan du spole til hvilket som helst øyeblikk.",
      ghostOn: "Rekordskygge: på",
      ghostOff: "Rekordskygge: av",
      ghostNote:
        "I treningen hopper en halvgjennomsiktig skygge ved siden av hopperen din og gjentar bakkerekorden som er lagret på denne enheten.",
    },
    sensitivity: "Følsomhet: ",
    scenery: "Tid på døgnet",
    sceneryName: { varied: "varierende", day: "dag", dusk: "skumring", night: "natt" },
    weather: "Vær",
    weatherName: { varied: "varierende", clear: "opphold", snow: "snø", fog: "tåke", snowFog: "snø og tåke" },
    soundOn: "Lyd: på",
    soundOff: "Lyd: av",
    soundSet: "Lyder",
    soundSetName: { own: "nye", original: "originale" },
    originalNeedsDat: (loadButton) =>
      `De originale lydene ligger i filen Dsj.dat, som du laster inn i hovedmenyen («${loadButton}»). Uten den spilles de nye.`,
    originalDatIncomplete: "Den innlastede Dsj.dat har ikke alle de originale lydene. Uten dem spilles de nye.",
    ownVolumeGroup: "Volum for de nye lydene",
    originalVolumeGroup: "Volum for de originale lydene",
    volumeDown: "Lavere",
    volumeUp: "Høyere",
    volume: (volume) => `Volum: ${volume}%`,
    volumeTest: "Test volumet",
    originalImprovedOn: "Forbedringer av originallydene: på",
    originalImprovedOff: "Forbedringer av originallydene: av",
    originalImprovedNote:
      "Du hører blinkingen i det grønne lyset på bommen, og fall er høyere og høres fra sammenstøtet med bakken. Suset fra tilløpet og svevet er renere. Når dette er av, høres spillet ut som DSJ2.",
    hintsOn: "Tips i bakken: på",
    hintsOff: "Tips i bakken: av",
    shortcuts: (keys, on) =>
      `Tastene ${keys.slice(0, -1).join(", ")} og ${keys.at(-1) ?? ""} i hoppet: ${on ? "på" : "av"}`,
    fullscreenOn: "Fullskjerm: på",
    fullscreenOff: "Fullskjerm: av",
    vibrationOn: "Vibrasjon: på",
    vibrationOff: "Vibrasjon: av",
    distancePrecision: "Nøyaktighet for lengden",
    distancePrecisionName: { cm: "0,01 m", half: "0,5 m, som i DSJ2" },
    halfMetresNote:
      "Eksempel: et hopp på 100,37 m. Med 0,01 m viser linjen under hoppet og resultattabellen 100,37 m, med 0,5 m viser de 100,0 m. Rekordene og listen over repriser viser alltid centimeter.",
    pointsRule: "Poengberegning",
    pointsRuleName: { centimetre: "per 1 cm", dsj2: "per 0,5 m, som i DSJ2" },
    pointsRuleNote:
      "Eksempel: et hopp på 100,37 m i en K90-bakke. Regnet per 1 cm gir lengden 80,74 poeng, per 0,5 m, som i DSJ2, gir den 80,0 poeng. Et renn som er i gang, regnes ferdig slik det begynte.",
    countVisitsOn: "Tell mine besøk: på",
    countVisitsOff: "Tell mine besøk: av",
    countVisitsNote:
      "Endringen gjelder fra neste gang spillet lastes inn. Mer om dette: «Om spillet», delen «Personvern».",
    reportsOn: "Send feilrapporter: på",
    reportsOff: "Send feilrapporter: av",
    reportsNote:
      "Når den er på, sender spillet korte rapporter om feil til Sentry. Endringen gjelder med en gang. Mer om dette: «Om spillet», delen «Personvern».",
    tiltRefused: "Ingen tillatelse til bevegelsessensoren: du lener hopperen med fingeren.",
    browserFullscreen: "Denne fullskjermen er slått på av nettleseren. Du slår den av med F11.",
  },

  outfit: {
    title: "Drakt",
    colourOf: (part: string) => `Farge: ${part}`,
    savedNote: "Endringen lagres med en gang.",
    part: { pants: "Bukser", sleeves: "Ermer", gloves: "Hansker", helmet: "Hjelm", skis: "Ski" },
    swatch: [
      "svart",
      "grå",
      "olivengrønn",
      "oransje",
      "brun",
      "rød",
      "karmosinrød",
      "purpur",
      "fiolett",
      "blå",
      "sjøgrønn",
      "grønn",
    ],
    preview: "Forhåndsvisning av hopperen i valgt drakt",
  },

  consent: {
    label: "Dine valg om data",
    summary: "Hver av disse tingene skjer bare etter at du har sagt ja. Sier du nei, virker spillet like godt.",
    underAge: "Er du under 16 år, er det en forelder eller foresatt som bestemmer.",
    details: "Hva som sendes, til hvem og hvor lenge",
    reports: {
      question: "Sende feilrapporter?",
      summary: "Når noe går galt, får firmaet Sentry en kort beskrivelse av feilen, uten lagringer, navn eller filer.",
    },
    visits: {
      question: "Telle besøkene dine?",
      summary:
        "Et skript fra Cloudflare sender sidens adresse, lastetider og navnet på nettleseren og systemet. Det viser hvor mange som spiller.",
    },
    yes: "Ja",
    no: "Nei",
  },

  about: {
    title: "Om spillet",
    sections: [
      {
        title: "Hva er Telemark",
        text: "Telemark er et skihoppspill i nettleseren. Fysikken i hoppet gjenskaper Deluxe Ski Jump 2 (versjon 2.10P for DOS, 2001) nøyaktig: den bygger på en analyse av originalspillet og er kontrollert mot det bilde for bilde. Grafikken, grensesnittet og lyden er laget på nytt, i originalens ånd.",
      },
      {
        title: "Takk",
        text: "Dette spillet hadde ikke blitt til uten Deluxe Ski Jump. Jussi Koskela laget et spill der noen få musebevegelser er nok til å kjenne svevet, og der hver meter må kjempes fram. En generasjon spillere vokste opp i bakkene hans, også i Polen. Takk.",
      },
      {
        title: "Deluxe Ski Jump 2",
        text: "Spill: Jussi Koskela (Mediamond). Bilder: Kalevi Koskela. Polsk oversettelse av versjon 2.10P: Piotr «V-\u2060car» Wikarek.",
      },
      {
        title: "Telemark",
        text: "Maciej Budzyński. Koden har lisensen GPL-3.0-or-later; skrifttypene Silkscreen og Fusion Pixel har lisensen SIL Open Font License 1.1.",
      },
      {
        title: "Et uavhengig prosjekt",
        text: "Telemark er et uavhengig prosjekt uten tilknytning til skaperne eller utgiverne av Deluxe Ski Jump. DSJ2-filene er ikke en del av Telemark: bakkene fra DSJ2 leses av spillet fra spillerens egen kopi.",
      },
    ],
    privacy: {
      title: "Personvern",
      paragraphs: [
        "Maciej Budzyński har ansvaret for opplysningene som er beskrevet her (han er behandlingsansvarlig). Skriv til visvaya@disroot.org med alle spørsmål og krav.",
        "Innstillinger, rekorder, repriser og DSJ2-filer blir i nettleseren og sendes ikke noe sted. Svarene dine om feilrapporter og telling av besøk lagres også der, med dato og versjonen av denne teksten.",
        "Feilrapporter og telling av besøk finnes bare i spillet som er publisert på nett, og bare etter at du har sagt ja til hver av dem. Det rettslige grunnlaget er dette samtykket (personvernforordningen artikkel 6 nr. 1 bokstav a). Du trenger ikke å gi det: Spillet virker like godt uten. Er du under 16 år, er det en forelder eller foresatt som bestemmer.",
        "En feilrapport hjelper til med å finne og rette en feil. Den inneholder feilen og stedet i koden der den skjedde, spillets versjon, navn og versjon på nettleseren og systemet, skjermen som var åpen, og tidspunktet. Den inneholder ingen lagringer, innstillinger, navn, repriser eller filer, ingen informasjonskapsler og ingen logg over hva du gjør. Spillet legger ikke inn noen IP-adresse og ber Sentry om ikke å hente den fra tilkoblingen; men som enhver tjener ser Sentry hvilken adresse rapporten kommer fra.",
        "Rapportene går til Sentry: Functional Software, Inc., 45 Fremont Street, San Francisco, USA, som behandler dem på vegne av den behandlingsansvarlige. De lagres i EU (Frankfurt, Tyskland) i 30 dager. Sentry og underleverandørene kan også behandle dem i USA; da bygger de på rammeverket for personvern mellom EU og USA (Data Privacy Framework) og, der det ikke gjelder, på EU-kommisjonens standard personvernbestemmelser. Databehandleravtalen: https://sentry.io/legal/dpa/",
        "Besøkene telles med Cloudflare Web Analytics, for å se hvor mange som spiller. Hver gang spillet lastes, leser et skript fra Cloudflare i nettleseren adressen til siden og til siden du kom fra (uten det som står etter et spørsmålstegn), lastetider og navn og versjon på nettleser og system, og sender dette til Cloudflare, Inc. i USA; Cloudflare finner landet ut fra IP-adressen. Skriptet lagrer ingenting på enheten, og Cloudflare oppgir at det ikke sporer besøkende mellom nettsteder. Alle data lagres i 7 dager, og et utvalg i opptil seks måneder. Cloudflare kan behandle dem utenfor EØS, etter Data Privacy Framework eller standard personvernbestemmelser: https://www.cloudflare.com/cloudflare-customer-dpa/",
        "Du kan når som helst trekke et ja tilbake i innstillingene. Rapporter stopper med en gang, telling fra neste gang spillet lastes; det som er sendt før, forblir lovlig. Du kan be om innsyn i opplysningene dine, retting eller sletting, begrensning av behandlingen eller en kopi du kan ta med deg. En rapport navngir ingen, så oppgi omtrent når feilen skjedde og hva den var, så vi finner din. Du kan klage til lederen for det polske datatilsynet: Prezes Urzędu Ochrony Danych Osobowych, ul. Stanisława Moniuszki 1A, 00-014 Warszawa (uodo.gov.pl). Ingen avgjørelser om deg tas automatisk, og det lages ingen profil.",
        "Dagens utfordring lagrer navnet i tabellen, hoppet med resultatet, tidspunktene for når det startet og ble sendt, og en kode laget på enheten på serveren i 30 dager etter hoppdagen; «Slett resultatene mine» på skjermen for utfordringen fjerner dem tidligere. Alle ser navnet og resultatet i tabellen, ved like navn også tre tegn laget av koden, og kan se hoppet når dagen er over. I løpet av dagen teller serveren forsøkene som er brukt med koden. Nettverksadressen brukes bare til å begrense antall forespørsler og lagres ikke. Serveren spør ikke om e-post eller passord.",
      ],
    },
  },

  install: {
    title: "Spillet som app",
    intro: "Telemark kan legges til på Hjem-skjermen på telefonen eller installeres på datamaskinen.",
    steps: [
      {
        title: "iPhone og iPad",
        text: "Åpne spillet i Safari, trykk på Del-knappen (firkanten med pil opp), velg «Legg til på Hjem-skjerm» og bekreft med «Legg til».",
      },
      {
        title: "Android",
        text: "Åpne menyen i Chrome (tre prikker) og velg «Installer og opprett snarvei» eller «Legg til på startskjermen».",
      },
      {
        title: "Datamaskin: Chrome",
        text: "Klikk på «Installer»-ikonet i adresselinjen, eller åpne menyen i nettleseren, velg «Cast, lagre og del» og deretter «Installer siden som app…».",
      },
      {
        title: "Datamaskin: Edge",
        text: "Åpne «Innstillinger og mer», velg «Flere verktøy», deretter «Apper» og «Installer dette området som en app».",
      },
      {
        title: "Datamaskin: Brave",
        text: "Klikk på installeringsikonet i adresselinjen.",
      },
      {
        title: "Datamaskin: Firefox (Windows: fra versjon 143, utgaven fra Microsoft Store fra 150)",
        text: "Klikk på ikonet for nettapper i adresselinjen og legg spillet til på oppgavelinjen.",
      },
      {
        title: "Datamaskin: Safari (Mac, fra macOS 14)",
        text: "Velg «Arkiv» i menyen og deretter «Legg til i Dock».",
      },
      {
        title: "Datamaskin: andre nettlesere",
        text: "Ikke alle nettlesere på datamaskin kan installere nettsider: Opera kan for eksempel ikke det. Spillet virker også i en vanlig fane, uten installering.",
      },
      {
        title: "Etter installeringen",
        text: "Spillet starter fra sitt eget ikon, uten adresselinje, og virker uten internett. Første gang trenger det tilkobling for å bli lastet ned i sin helhet.",
      },
    ],
    storageTitle: "Plass på enheten",
    storageUsed: (size) =>
      `Spillet tar nå omtrent ${size} med rekorder, repriser og innlastede filer (ifølge nettleseren).`,
    storageUnknown: "Denne nettleseren oppgir ikke hvor mye plass spillet tar.",
    storageChecking: "Sjekker…",
    removalTitle: "Fjerne spillet",
    removal: [
      {
        title: "iPhone og iPad",
        text: "Hold på spillikonet på Hjem-skjermen og fjern det.",
      },
      {
        title: "Android",
        text: "Hold på spillikonet og avinstaller det.",
      },
      {
        title: "Datamaskin: Chrome",
        text: "Åpne menyen i spillvinduet, velg «Avinstaller Telemark» og deretter «Fjern».",
      },
      {
        title: "Datamaskin: Edge",
        text: "Åpne adressen edge://apps, velg «Detaljer» ved spillet og deretter «Avinstaller».",
      },
      {
        title: "Datamaskin: Brave",
        text: "Åpne menyen i spillvinduet og avinstaller appen, eller åpne adressen brave://apps og avinstaller spillet derfra.",
      },
      {
        title: "Datamaskin: Firefox",
        text: "I det siste åpne spillvinduet klikker du på ikonet for nettapper i adresselinjen: spillet går tilbake til en vanlig Firefox-fane og forsvinner fra oppgavelinjen.",
      },
      {
        title: "Datamaskin: Mac",
        text: "Fjern Telemark fra mappen Programmer i hjemmemappen din (i Finder: «Gå», deretter hjemmemappen).",
      },
      {
        title: "Rekorder og repriser",
        text: "Etter at appen er fjernet, kan rekorder, repriser og innlastede DSJ2-filer bli liggende. De forsvinner når du sletter dataene for dette nettstedet i innstillingene i nettleseren.",
      },
    ],
  },

  howTo: {
    title: "Slik hopper du",
    try: "Prøv",
    steering: "Styring",
    steeringName: {
      mouse: "mus og tastatur",
      touch: "feltene V og H",
      screen: "hele skjermen",
      tilt: "vipping av telefonen",
    },
    stepTitles: ["Start", "Sats", "Svev", "Telemark", "Nedslag på to bein", "Neste hopp", "Meny"],
    steps: {
      mouse: mouseSteps(true),
      touch: [
        "Når vinden passer deg, trykker du på felt V, og hopperen setter utfor. Du har 16 sekunder på deg til å starte.",
        "Rett før hoppkanten trykker du på feltene V og H samtidig og løfter fingrene etter satsen. Ett felt gir en svakere sats.",
        "Du drar fingeren opp og ned på felt V, og hopperen lener seg. Fingeren kan ligge der under hele svevet; du kan også løfte den og legge den ned igjen.",
        `${TELEMARK} Rett over bakken trykker du på felt H, helst omtrent 0,4 sekunder før nedslaget. Et nytt trykk på H rett etter det første gir en smal telemark; jo lengre pause, desto bredere.`,
        "Trykker du på feltene V og H samtidig, lander hopperen på to bein. Det er tryggere i svært lange hopp, men stilkarakterene blir lavere.",
        "Når stilkarakterene kommer, trykker du på felt V og går videre til neste hopp.",
        "Pauseknappen i hjørnet av skjermen åpner menyen med innstillingene og denne veiledningen; spillet står da stille.",
      ],
      tilt: [
        "Når vinden passer deg, trykker du på skjermen, og hopperen setter utfor. Du har 16 sekunder på deg til å starte.",
        "Rett før hoppkanten trykker du på skjermen med begge tomlene samtidig og løfter dem etter satsen. Én tommel gir en svakere sats.",
        "Du vipper telefonen mot deg og fra deg, og hopperen lener seg like mye som du vipper den. Holder du telefonen i ro, blir hopperen i samme stilling.",
        `${TELEMARK} Rett over bakken trykker du på skjermen med én tommel, helst omtrent 0,4 sekunder før nedslaget. Legger du den andre tommelen til rett etter den første, blir telemarken smal; jo lengre pause, desto bredere.`,
        "Legger du begge tomlene til samtidig, lander hopperen på to bein. Det er tryggere i svært lange hopp, men stilkarakterene blir lavere.",
        "Når stilkarakterene kommer, trykker du på skjermen og går videre til neste hopp.",
        "Pauseknappen i hjørnet av skjermen åpner menyen med innstillingene og denne veiledningen; spillet står da stille.",
      ],
    },
    mouseWithoutLetters: mouseSteps(false),
    wholeScreen: {
      flight:
        "Du drar en tommel opp og ned hvor som helst på skjermen, og hopperen lener seg. Tommelen kan ligge der under hele svevet; du kan også løfte den og legge den ned igjen. Én tommel alene bare lener hopperen i svevet.",
      telemark: `${TELEMARK} Du holder én tommel på skjermen og trykker rett over bakken med den andre tommelen, helst omtrent 0,4 sekunder før nedslaget. Et nytt trykk med den tommelen rett etter det første gir en smal telemark; jo lengre pause, desto bredere.`,
    },
    competitionTitle: "Renn",
    competition: [
      {
        title: "Rennet",
        text: "To omganger. I den andre hoppes det i omvendt rekkefølge av resultatene fra den første, så lederen hopper sist.",
      },
      {
        title: "Verdenscupen",
        text: "Flere renn i de valgte bakkene. Plasseringen i et renn gir cuppoeng: 100, 80, 60, 50, 45, 40 og så videre, ned til 15 poeng for 16. plass. Det første rennet har tilfeldig startrekkefølge, de neste går i omvendt rekkefølge av sammenlagtlisten: lederen starter sist og hopper med gul ledertrøye.",
      },
      {
        title: "Lagcupen",
        text: "Flere lagrenn i de valgte bakkene. Lagets plassering gir cuppoeng: 200, 160, 120 og 100. I den første bakken er rekkefølgen på lagene tilfeldig, i de neste går den omvendt av sammenlagtlisten, og hopperne på det ledende laget hopper med gule ledertrøyer.",
      },
      {
        title: "Lagene",
        text: "I lagrenn kan du gi hvert av de fire lagene et navn, gi navn til de fire hopperne og velge farger på drakten: hver av de fem delene i tolv nyanser, med forhåndsvisning av hopperen. Navnet kan ha høyst 16 tegn som spillet kan tegne; andre tegn utelates, og et tomt navn blir til standardnavnet igjen. Et påbegynt renn beholder navnene og fargene fra starten; spillerens lag uten egne farger hopper i spillerens drakt.",
      },
      {
        title: "Poenglikhet i cupen",
        text: "Hopperen eller laget med flest seire står øverst, deretter teller andreplasser og så videre; er alt likt, avgjør loddtrekning, som i FIS-reglene. Underveis i cupen deler de med like poeng plassen, i sluttstillingen får alle sin egen.",
      },
      {
        title: "Motstandernes nedslag",
        text: "I innstillingene for rennet: med «som i DSJ2» gjør motstanderne seg tidlig klare til nedslaget, som i originalen, og faller derfor oftere. Med «forbedret» lander de senere, som en god spiller: de faller sjeldnere og hopper litt lenger.",
      },
    ],
  },

  offline: {
    readiness: {
      preparing: "Jeg gjør spillet klart til bruk uten internett.",
      ready: "Klart til å spille uten internett.",
      unavailable: "Spillet er ikke klart til bruk uten internett ennå.",
    },
    cause: {
      "registration-refused":
        "Nettleseren tillot ikke at spillet ble lagret (kanskje et privat vindu eller en innstilling i nettleseren).",
      "install-failed": "Spillfilene kunne ikke lagres. Kanskje det ikke er nett, eller det mangler plass på disken.",
      "no-answer": "Nettleseren svarte ikke i tide på om spillet er lagret.",
      incomplete:
        "Noen av spillfilene mangler i nettleserens lager (kanskje det mangler plass på disken, eller nettstedets data er slettet).",
    },
    retry: {
      button: "Prøv igjen",
      checking: "Sjekker…",
      ready: "Det gikk bra.",
      unavailable: "Fortsatt ikke klart.",
    },
    reinstall: {
      button: "Installer spillet på nytt",
      explanation: "Siden lastes inn på nytt. Lagringen, rekordene, reprisene og DSJ2-filene blir værende.",
      reinstalling: "Installerer spillet på nytt…",
      failed: "Spillet kunne ikke installeres på nytt: du kan prøve en gang til.",
    },
    detail: (detail) => `Detaljer: ${detail}`,
    updateWaiting: (version) =>
      `${version === null ? "Det finnes en ny versjon av spillet." : `Det finnes en ny versjon av spillet: ${version}.`} Den in|stal|le|res når du luk|ker spil|let helt (alle vin|duer, og på te|le|fon også ap|pen i app|byt|te|ren) og star|ter det på nytt.`,
    updateFound: (version) =>
      version === null ? "Det finnes en ny versjon av spillet." : `Det finnes en ny versjon av spillet: ${version}.`,
    slowWay: "Du kan også luk|ke alle spill|vin|du|er og star|te det på nytt.",
    updatedElsewhere:
      "Spil|let ble opp|da|tert i et an|net vin|du: i det|te vin|du|et får du den nye ver|sjo|nen et|ter en ny inn|las|ting.",
    reload: "Last inn på nytt",
    installNow: "Installer nå",
    installing: "In|stal|le|rer…",
    installFailed: "In|stal|le|rin|gen mis|lyk|tes: du kan prøve en gang til.",
    check: {
      normalLabel: (version: string) => `Se etter oppdatering: versjon ${version}`,
      currentText: (version: string) => `${version}, nyeste`,
      currentLabel: (version: string) => `Sjekk igjen: versjon ${version} er den nyeste`,
      waitingText: (version: string | null) => (version === null ? "ny versjon" : `ny ${version}`),
      waitingLabel: (version: string | null) =>
        version === null
          ? "Åpne: en ny versjon av spillet er tilgjengelig"
          : `Åpne: en ny versjon ${version} er tilgjengelig`,
      checking: "Sjekker…",
      found: "Det finnes en ny versjon av spillet. Laster den ned.",
      downloadFailed: "Den nye versjonen kunne ikke lastes ned: du kan prøve senere.",
      saving: "Spillet lagres fortsatt.",
      unreachable: "Ingen tilkobling: det går ikke an å sjekke nå.",
      unsaved: "Spillet er ikke lagret ennå: først «Prøv igjen».",
      unavailable: "Denne nettleseren kan ikke sjekke det.",
    },
    updateDialog: {
      title: "Ny versjon",
      body: (current: string) =>
        `Du har ${current}. Spillet lastes inn på nytt. Lagringer, rekorder og repriser blir værende.`,
      installButton: "Oppdater",
      whatsNew: "Hva er nytt",
      later: "Senere",
      close: "Lukk",
    },
  },

  jumpScreen: {
    pause: "Pause og innstillinger",
    pauseTitle: "Pause",
    menuName: "Hoppmeny",
    pauseKey: "esc: pause",
    pauseKeyName: "esc: pause, pause og innstillinger",
    canvas: (hillLabel, controls, contest = false, letters = true) => {
      const next = contest ? "videre" : "en gang til";
      const how = {
        mouse: `Venstre museknapp${letters ? " eller Z" : ""}: start; begge knappene${letters ? " eller Z og X" : ""}: sats; mus eller piltaster: lening; knapp rett over bakken: telemark; raskt den andre knappen: smal telemark; begge samtidig: nedslag på to bein; etter hoppet venstre knapp${contest || !letters ? "" : " eller R"}: ${next}${letters ? "; P: reprise; S: behold hoppet" : ""}; i reprisen Mellomrom eller klikk: pause; Esc: meny med innstillinger og veiledning.`,
        touch: `Felt V: start, og lening ved å dra fingeren; feltene V og H samtidig: sats; felt H rett over bakken: telemark; raskt H en gang til: smal telemark; feltene V og H samtidig: nedslag på to bein; etter hoppet felt V: ${next}; i reprisen trykk på bildet: pause; pauseknappen: meny med innstillinger og veiledning.`,
        screen: `Trykk på skjermen: start; begge tomlene samtidig: sats; dra en tommel: lening; én tommel på skjermen og den andre rett over bakken: telemark; raskt et nytt trykk: smal telemark; begge tomlene samtidig: nedslag på to bein; etter hoppet trykk på skjermen: ${next}; i reprisen trykk på bildet: pause; pauseknappen: meny med innstillinger og veiledning.`,
        tilt: `Trykk på skjermen: start; begge tomlene samtidig: sats; vipping av telefonen: lening; én tommel rett over bakken: telemark; raskt den andre tommelen: smal telemark; begge tomlene samtidig: nedslag på to bein; etter hoppet trykk på skjermen: ${next}; i reprisen trykk på bildet: pause; pauseknappen: meny med innstillinger og veiledning.`,
      };
      return `Hopp i bakken ${hillLabel}. ${how[controls]}`;
    },
    resume: "Tilbake til spillet",
    continue: "Videre",
    held: (touch) => `Pause. Etter ${touch ? "et trykk" : "et klikk"} hopper du videre.`,
    resumeKey: " (Esc)",
    again: "Igjen",
    againKey: " (R)",
    watchKey: " (P)",
    keepKey: " (S)",
    changeHill: "Bytt bakke",
    scenery: "Kulisse",
    exit: "Hovedmeny",
    replay: {
      watch: "Se forrige hopp",
      speed: (speed) => `Tempo: ${speed}`,
      fromStart: "Fra start",
      end: "Tilbake til hoppingen",
      resume: "Tilbake til reprisen",
      other: "Tilbake til reprisene",
      jumpHere: "Hopp i denne bakken",
      keepLast: "Behold forrige hopp",
      notYet: "Du kan se og beholde hoppet når hopperen har stanset på sletta.",
      position: "Tidspunkt i reprisen",
      positionValue: (now, total) => `${now} s av ${total} s`,
      positionShort: (now, total) => `${now} / ${total}\u00a0s`,
      positionAt: (seconds) => `${seconds} s`,
      keptLast: "Forrige hopp er beholdt på skjermen «Repriser».",
      alreadyKept: "Dette hoppet er allerede beholdt.",
    },
    tiltQuestion: "Vil du lene hopperen ved å vippe telefonen? Nettleseren spør om lov til å bruke bevegelsessensoren.",
    tiltYes: "Ja, ved å vippe",
    tiltNo: "Nei, med fingeren",
    tiltNoSensor: "Telefonen oppgir ikke vippingen: denne gangen lener du med fingeren.",
    turnLandscape: "Snur du telefonen på tvers, blir det mer plass til hoppet.",
    padKey: { left: "V", right: "H" },
    padName: (label, shown) => `${label}. ${shown.join(", ")}`,
    leftPadHints: ["Len", "dra fingeren"],
    rightPadHints: ["Land", "1 finger: telemark, 2: begge føtter"],
    leftPadTilt: "Venstre halvdel av skjermen: første tommel på skjermen er venstre knapp, den andre er høyre",
    leftPad: "Venstre knapp: start og sats; i svevet lener du hopperen ved å dra opp og ned",
    rightPadTilt: "Høyre halvdel av skjermen: første tommel på skjermen er venstre knapp, den andre er høyre",
    rightPad: "Høyre knapp: sats sammen med venstre; i svevet telemark, og sammen med venstre nedslag på to bein",
  },

  announcement: {
    jumpStarted: "Hoppet har startet.",
    replayStarted: "Reprise av hoppet. Klikk eller trykk på bildet: pause, Esc: meny.",
    replayOver: {
      own: "Reprisen er slutt. Klikk eller trykk på bildet: nytt hopp.",
      original: "Reprisen er slutt. Klikk eller trykk på bildet: meny.",
    },
    replayReady: {
      mouse: "Du kan se hoppet med tasten P og beholde det med tasten S.",
      touch: "Du kan se og beholde hoppet i menyen.",
      tilt: "Du kan se og beholde hoppet i menyen.",
    },
    nextJump: {
      mouse: "Venstre knapp eller R: en gang til.",
      mouseWithoutLetters: "Venstre knapp: en gang til.",
      touch: "Felt V: en gang til.",
      tilt: "Trykk på skjermen: en gang til.",
    },
    contestNext: {
      mouse: "Venstre knapp: videre.",
      touch: "Felt V: videre.",
      tilt: "Trykk på skjermen: videre.",
    },
    contestOver: "Klikk eller trykk på bildet: videre.",
    record: "Ny rekord på denne enheten.",
    disqualified: (reason) => `Diskvalifikasjon: ${reason}`,
    distance: (distance) => `${distance} meter`,
    landing: (distance) => `Nedslag: ${distance}`,
    fall: (distance) => `Fall: ${distance}`,
    notes: (notes) => `Stilkarakterer: ${notes}.`,
    points: (points) => `Resultat: ${points} poeng.`,
  },

  hud: {
    playerName: "SPILLER 1",
    newRecord: "NY REKORD PÅ DENNE ENHETEN!",
    recordNew: (distance) => `NY: ${distance} ｍ`,
    recordOld: (distance, author) =>
      author !== undefined && author !== "" ? `GAMMEL: ${distance} m, ${author}` : `GAMMEL: ${distance} m`,
    recordSave: {
      saving: "LAGRER...",
      saved: "LAGRET",
      visit: "FORSVINNER NÅR SIDEN LUKKES",
      failed: "KUNNE IKKE LAGRES",
    },
    startIn: (seconds) => `Start om ${seconds} s`,
    neededToLead: (points, distance) => `FOR LEDELSEN: ${points} ｐ (= ${distance} ｍ)`,
    contestFirst: (distance, points) => `Hopp 1: ${distance}, ${points}`,
    contestSum: (points) => `Totalt ${points} p`,
    contestPlace: (place, jumps) => `${place}. plass etter ${jumps} hopp`,
    contestTotal: (points, place) => `${points} (${place})`,
    disqualified: (reason) => `DISK. ${reason}`,
    distance: (distance) => `${distance}\u2009ｍ`,
    speed: (speed) => `${speed}\u2009ｋｍ／ｈ`,
    points: (points) => `${points}\u2009ｐ`,
    replay: (speed) => `REPRISE ${speed}`,
    replayPaused: (speed) => `REPRISE ${speed}: PAUSE`,
    phase: {
      crash: "FALL",
      gate: "BOM",
      inrun: "TILLØP",
      takeoff: "SATS",
      flight: "SVEV",
      landing: "NEDSLAG",
      outrun: "SLETTA",
    },
    prompts: {
      mouse: {
        replay: "KLIKK: PAUSE   ESC: MENY",
        replayMenu: "KLIKK: MENY",
        nextJump: "KLIKK: EN GANG TIL   ESC: MENY",
        onward: "KLIKK: VIDERE   ESC: MENY",
        replayReady: "P: SE · S: BEHOLD",
        start: "VENSTRE KNAPP: START",
        takeoff: "BEGGE KNAPPER PÅ KANTEN",
        lean: "MUS: LENING",
        telemark: "KNAPP RETT OVER BAKKEN: TELEMARK",
        width: "RASKT DEN ANDRE KNAPPEN: SMAL TELEMARK",
        twoFeet: "BEGGE SAMTIDIG: PÅ TO BEIN",
      },
      touch: {
        replay: "TRYKK PÅ BILDET: PAUSE",
        replayMenu: "TRYKK PÅ BILDET: MENY",
        nextJump: "V: EN GANG TIL",
        onward: "V: VIDERE",
        replayReady: "I MENYEN: SE ELLER BEHOLD HOPPET",
        start: "Du kan starte",
        takeoff: "V+H PÅ KANTEN: SATS",
        lean: "DRA I FELT V: LENING",
        telemark: "H RETT OVER BAKKEN: TELEMARK",
        width: "RASKT H IGJEN: SMAL TELEMARK",
        twoFeet: "V+H: PÅ TO BEIN",
      },
      screen: {
        lean: "DRA EN TOMMEL: LENING",
        telemark: "ANDRE TOMMEL OVER BAKKEN: TELEMARK",
        width: "RASKT IGJEN: SMAL TELEMARK",
      },
      tilt: {
        replay: "TRYKK PÅ BILDET: PAUSE",
        replayMenu: "TRYKK PÅ BILDET: MENY",
        nextJump: "TRYKK PÅ SKJERMEN: EN GANG TIL",
        onward: "TRYKK PÅ SKJERMEN: VIDERE",
        replayReady: "I MENYEN: SE ELLER BEHOLD HOPPET",
        start: "Du kan starte",
        takeoff: "TO TOMLER PÅ KANTEN: SATS",
        lean: "VIPP TELEFONEN: LENING",
        telemark: "TOMMEL RETT OVER BAKKEN: TELEMARK",
        width: "RASKT DEN ANDRE: SMAL TELEMARK",
        twoFeet: "TO TOMLER SAMTIDIG: PÅ TO BEIN",
      },
    },
  },

  diagnostics: {
    rate: (framesPerS, versionLabel) => `${framesPerS} b/s · ${versionLabel}`,
    interval: (spread) => `bilde ${spread} ms`,
    cost: (sim, draw) => `sim. ${sim} · tegn. ${draw} ms`,
    losses: (dropped, long) => `tapte steg ${dropped} · lange bilder ${long}`,
  },
};
