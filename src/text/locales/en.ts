import type { Messages } from "../messages";
import { pluralIn } from "../plural";

const plural = pluralIn("en");
const counted = (count: number, one: string, other: string): string => `${count} ${plural(count, { one, other })}`;
const events = (count: number): string => counted(count, "event", "events");
const replayCount = (count: number): string => counted(count, "replay", "replays");

const ordinalRules = new Intl.PluralRules("en", { type: "ordinal" });
const ORDINAL_ENDINGS: Partial<Record<Intl.LDMLPluralRule, string>> = {
  one: "st",
  two: "nd",
  few: "rd",
};
const ordinal = (n: number): string => `${n}${ORDINAL_ENDINGS[ordinalRules.select(n)] ?? "th"}`;

const TELEMARK = "A telemark is a landing with one foot ahead of the other.";

const mouseSteps = (letters: boolean): readonly string[] => [
  `When the wind suits you, you click the left mouse button${letters ? " (or press Z)" : ""} and the jumper sets off. You have 16 seconds to start.`,
  `Just before the end of the table you press both mouse buttons at once${letters ? " (or Z and X)" : ""} and release them after the takeoff. One button gives a weaker takeoff.`,
  "You move the mouse towards you and away from you to lean the jumper; the up and down arrow keys do the same.",
  `${TELEMARK} Just above the ground you press the left or the right button, ideally about 0.4 seconds before landing. A second button pressed right after the first gives a narrow telemark; the longer the gap, the wider it gets.`,
  "If you press both buttons at once, the jumper lands on two feet. This is a safer way to land a very long jump, but the style marks are lower.",
  `When the style marks appear, you click the left button${letters ? " (or press R)" : ""} to go to the next jump. Once the jumper stops in the outrun, ${letters ? "the P key shows a replay of the jump and S keeps it" : "you can watch and keep the jump in the menu"}. In a replay, Space or a click on the picture pauses and resumes it.`,
  "Esc opens the menu with the settings and these instructions; the game waits meanwhile. You can turn on full screen in the menu or with the F11 key in the browser.",
];

const CONFIRM_REMOVE = "Really remove?";

export const messages: Messages = {
  appName: "Telemark",
  version: (version) => `version ${version}`,
  back: "Back",

  screenBar: {
    hillOfDay: "Hill of the day",
    record: "Record",
    jumper: "Jumper",
    save: "Saving",
    onThisDevice: "On this device",
    notStored: "Nothing is saved",
    used: "Used",
    usedOf: (used: string, budget: string) => `${used} of ${budget}`,
    newHill: "New hill",
    atMidnight: "at midnight",
    next: "Next",
    winner: "Winner",
    version: "Version",
    event: (n: number, of: number) => `${n} of ${of}`,
    starts: (name: string) => `starts ${name}`,
    nextEvent: (hill: string, n: number, of: number) => `${hill}, ${n} of ${of}`,
  },
  fileNotRead: "The chosen file could not be read. You can choose it again.",
  nameLettersMissing: "The game has no such letters or signs: you can write the name in Latin letters.",
  hillLabel: (name, kPointM) => `${name} K${kPointM}`,
  fallbackHill: (number) => `Hill ${number}`,
  townHills: ["Zakopane 1", "Zakopane 2", "Karpacz", "Wisła", "Szczyrk"],
  ownHills: {
    "own-3": "Practice",
    "own-14": "Hare",
    "own-15": "Glade",
    "own-16": "Heather",
    "own-17": "Frosty",
    "own-18": "Sunny",
    "own-19": "Evening",
    "own-20": "Icy",
    "own-21": "Foehn",
    "own-22": "Falcon",
    "own-23": "Eagle",
    "own-24": "Fir",
    "own-25": "Ridge",
    "own-26": "Crag",
    "own-27": "Chamois",
    "own-28": "Pass",
    "own-29": "Spruce",
    "own-30": "Summit",
    "own-31": "Avalanche",
    "own-32": "Gale",
    "own-33": "Glacier",
    "own-34": "Thunder",
    "own-35": "Giant",
  },

  format: { decimalSeparator: ".", dateLocale: "en-GB" },
  punctuation: { list: ", ", notes: "; ", sentenceEnd: ".", sentenceGap: " ", parts: " · " },
  fileNames: { replay: "replay", replays: "replays", contest: "competition" },
  page: {
    loading: "Telemark: loading the game. If this message stays,",
    reload: "reload the page",
    oldBrowser:
      "This browser is too old for Telemark. The game works in Chrome and Edge from version 109, in Firefox from version 113 and in Safari from version 16.4: update your browser or open the game in another one.",
    noScript: "Telemark needs JavaScript, and it is turned off in this browser.",
  },

  pageTitle: {
    hills: "Choose a hill",
    outfit: "Outfit",
    howTo: "How to jump",
    install: "Game as an app",
    about: "About the game",
    settings: "Settings",
    replays: "Replays",
    more: "More",
    privacy: "Privacy",
    competitionSetup: "Competition",
    competition: (hillLabel) => `Competition: ${hillLabel}`,
    cupStandings: "World Cup: standings",
    cupEnd: "World Cup: final results",
    teamCupStandings: "Team Cup: standings",
    teamCupEnd: "Team Cup: final results",
    jump: (hillLabel) => `Jump: ${hillLabel}`,
    withApp: (screen, app) => `${screen} · ${app}`,
  },

  disqualificationReasons: {
    timeout: "start time ran out",
    earlyTakeoff: "early takeoff",
  },

  menu: {
    homage: {
      before: "Inspired by ",
      original: "Deluxe Ski Jump 2",
      after: " (Mediamond, Jussi Koskela)",
    },
    navigation: "Main menu",
    training: "Training",
    challenge: "Daily challenge",
    replays: "Replays",
    outfit: "Outfit",
    settings: "Settings",
    howTo: "How to jump",
    install: "Game as an app",
    about: "About the game",
    more: "More",
    loadFiles: "Load DSJ2 files",
    quit: "Quit game",
    quitRefused: (mac) =>
      `The game cannot close this tab by itself. You can close it with the cross or with ${mac ? "Cmd+W" : "Ctrl+W"}, and leave full screen with ${mac ? "Ctrl+Cmd+F" : "the F11 key"}.`,
    originalCount: (count) => `DSJ2 hills: ${count}. `,
    filesRemembered: (withExe: boolean, withDat: boolean) =>
      `Files (${[withExe && "Dsj.exe", withDat && "Dsj.dat"].filter(Boolean).join(", ")}) remembered in this browser.`,
    filesNotRemembered:
      "This browser does not allow them to be remembered: after closing the page you will need to choose them again.",
    filesForgotten: "The remembered DSJ2 files have been removed from the game.",
    filesNotForgotten:
      "The browser did not remove the remembered DSJ2 files. You can try again after reloading the game.",
    forgetFiles: "Remove remembered DSJ2 files from the game",
    notPersistent: "The browser does not allow data to be saved: records will be lost when the page is closed.",
    replaysNotStored: "The replays could not be saved: new ones may be lost when the page is closed.",
  },

  more: {
    filesHelp:
      "The DSJ2 hills are in the Dsj.exe file from your copy of the game. The files stay in the browser, nothing is sent anywhere.",
    homage:
      "Telemark is inspired by Deluxe Ski Jump 2. Jussi Koskela made a game in which a few mouse movements are enough to feel the flight.",
    dsj2: "DSJ2",
    dsj2Site: "mediamond.fi",
    dsj2Label: "Deluxe Ski Jump 2, Mediamond site, opens in the browser",
    sourceCode: "Source code",
    sourceCodeHost: "GitHub",
    sourceCodeLabel: "Source code on GitHub, opens in the browser",
  },

  competition: {
    setupTitle: "Competition",
    kind: "Type of competition",
    kinds: { individual: "Individual", team: "Team" },
    teams: "Teams",
    teamName: (number) => `Team ${number}`,
    lastTeam: "A competition needs at least one team.",
    teamControl: "Whole team",
    teamControls: { player: "players", cpu: "computer", mixed: "mixed" },
    memberControls: { player: "player", cpu: "computer" },
    country: "Country",
    noCountry: "none",
    controlLabel: (who) => `Control: ${who}`,
    setMembers: "Set up jumpers",
    setMembersOf: (team) => `Set up jumpers: ${team}`,
    teamNameLabel: (team) => `Team name: ${team}`,
    memberNameLabel: (who) => `Jumper's name: ${who}`,
    editJumper: "Edit jumper",
    editJumperOf: (who) => `Edit jumper: ${who}`,
    editTeam: "Edit team",
    editColours: "Edit team colours",
    editColoursOf: (team) => `Edit team colours: ${team}`,
    defaultColours: "Default colours",
    defaultColoursOf: (team) => `Default colours: ${team}`,
    teamColours: (team) => `Team colours: ${team}`,
    swatchOf: (who, part, colour) => `${who}, ${part}: ${colour}`,
    previewOf: (who) => `Preview of a jumper in the chosen outfit: ${who}`,
    teamWatchCpu: "Watch computer jumps",
    teamSummary: (count) => (count === 1 ? "1 team event" : `Team Cup: ${events(count)}`),
    secondRound: "Order in the second round",
    secondRounds: {
      fis: "last team first (FIS)",
      original: "as in the first round (DSJ2)",
    },
    hills: "Hills",
    ownHills: "The game's own",
    originalHills: "From DSJ2",
    selectAllHills: "Select all",
    clearHills: "Clear",
    noHill: "A competition needs at least one hill.",
    doubleCup: "Double Cup",
    doubleCupNote: (on) =>
      on
        ? "Each selected hill will host two events: first one on every hill in turn, then again in the same order."
        : "Each selected hill will host one event. With the Double Cup on there will be two, with the hills in the same order.",
    summary: (count) => (count === 1 ? "1 event" : `World Cup: ${events(count)}`),
    competitionOf: (n, of) => `Event ${n} of ${of}`,
    classification: "Standings",
    toCupEnd: "Final results",
    cupTitle: "World Cup",
    teamCupTitle: "Team Cup",
    cupAfter: (n, of) => `After ${n} of ${of} events`,
    eventCount: (count) => events(count),
    cupNext: "Next competition",
    cupPoints: "Points",
    cupLastPoints: "Latest",
    cupGained: (points) => (points === 0 ? "0" : `+${points}`),
    leader: "leader",
    repeat: "Repeat competition",
    cupTableName: "Cup standings",
    teamCupTableName: "Team standings",
    skippedPlaces: "skipped places",
    yourRow: "your row",
    wholeTable: "Whole table",
    less: "Less",
    wholeStandings: "Whole standings",
    placeNamed: (place) => `Place ${place}.`,
    teamJumps: "Team jumps",
    podium: "Podium",
    podiumEntry: (place, name, points, wins) =>
      `${ordinal(place)} place: ${name}, ${counted(points, "point", "points")}, ${counted(wins, "win", "wins")}`,
    podiumWins: (wins) => counted(wins, "win", "wins"),
    cupPointsText: (points) => `${points} pts`,
    players: "Players",
    playerName: (number) => `Player ${number}`,
    cpus: "Computer rivals",
    levels: ["weakest", "weak", "medium", "good", "super", "random"],
    levelLabel: (name) => `Level: ${name}`,
    takesPart: (name) => `${name} takes part`,
    watchCpu: "Watch rivals' jumps",
    disqualificationRule: "Disqualification",
    disqualificationRules: {
      original: "penalty points (DSJ2)",
      fis: "0 points for the round (FIS)",
    },
    rivalLanding: "Computer rivals' landing",
    rivalLandings: {
      original: "as in DSJ2",
      improved: "improved",
    },
    start: "Start competition",
    nobody: "A competition needs at least one jumper.",
    boardTitle: "Event",
    round: (round) => `Round ${round}`,
    teamRound: (round) => `round ${round}`,
    afterRoundShort: (round) => `After round ${round}`,
    afterRound: (round) => `Results after round ${round}`,
    finalTitle: "Final standings",
    next: (name) => `Next: ${name} jumps`,
    nextRound: "Next round",
    menu: "Menu",
    abandon: "Abandon competition",
    leaveJump: "Leave competition",

    abandonQuestion: "Leave the competition?",
    abandonLeave: "Exit to menu (the competition will be saved)",
    abandonEnd: "End competition (the saved competition will be deleted)",
    abandonBack: "Go back",
    keptLine: (parts) => parts.join(" · "),
    keptCompetition: (n, of) => `event ${n} of ${of}`,
    keptStandings: (n, of) => `standings after ${n} of ${of}`,
    keptOver: "final results",
    keptFinal: "final standings",
    keptTeams: "team",
    keptUnreadable: "this version of the game cannot read it",
    originalHillsByNumber: (numbers) =>
      numbers.length === 1 ? `DSJ2 hill no. ${numbers.join("")}` : `DSJ2 hills no. ${numbers.join(", ")}`,
    missingHills: (hills, originalOnly) =>
      `Hills of this competition are missing: ${hills}. ${
        originalOnly
          ? "The DSJ2 hills will appear once the DSJ2 files are loaded in the main menu; the saved competition will wait."
          : "The game's own hills on this list are not in this version of the game, so this competition cannot be finished here."
      }`,
    replaceQuestion: (kept) =>
      `You have a saved competition (${kept}). Start a new one? It will replace the saved one.`,
    replaceYes: "Yes, start a new one",
    replaceNo: "No, go back",
    saveToFile: "Save to a file",
    fileTitle: "Competition from Telemark",
    fileSaved: {
      shared: "The competition file has been shared.",
      downloaded: "The competition file is ready: the browser will save it or ask you where to save it.",
      cancelled: "",
    },
    loadFromFile: "Load competition from a file",
    fileRefused: {
      notContest: "This is not a Telemark competition file.",
      newer: "A newer version of the game saved this file.",
      damaged: "The competition file is damaged or incomplete.",
    },
    startList: "Start list",
    duringRound: (round) => `Results during round ${round}`,
    columns: {
      place: "Place",
      placeShort: "Pl.",
      startNumber: "Bib number",
      startNumberShort: "Bib",
      name: "Jumper",
      team: "Team",
      jump: (round) => `Jump ${round}`,
      total: "Total",
      jumper: "Jumper",
      loss: "Gap",
      distance: "Distance",
      jumps: "Jumps (m)",
      series: (round) => `Round ${round}`,
      rounds: "Rounds 1 and 2",
      wins: "Wins",
    },
    cupTieRule:
      "On equal points, the jumper with more wins ranks higher, then with more second places and so on; if they are level on all of these, lots are drawn.",
    teamCupTieRule:
      "On equal points, the team with more wins ranks higher, then with more second places and so on; if they are level on all of these, lots are drawn.",
    distance: (distance) => `${distance} m`,
    pointsUnit: "pts",
    pointsUnitShort: "p",
    fell: "fall",
    disqualifiedShort: "DSQ",
    disqualified: "disqualified",
    place: (place) => `${place}.`,
    startNumberSpoken: (n) => `bib number ${n}`,
    noJump: "-",
    nextJumper: "jumping now",
    nextJumperShort: "up now",
    hillRecord: (distance, holder) => `Record: ${distance} m${holder === undefined ? "" : `, ${holder}`}`,
    noHillRecord: "Record: -",
    nextWithPlace: (name, place) => `Next: ${name} jumps (${ordinal(place)})`,
    hudName: (name, round) => `${name.toUpperCase()} · ROUND ${round}`,
    skip: "Skip",
    skipKey: " (Enter)",
  },

  size: {
    kb: (amount) => `${amount}\u00a0KB`,
    mb: (amount) => `${amount}\u00a0MB`,
  },

  nowPlaying: {
    training: (hillLabel) => `Training: ${hillLabel}`,
    challenge: (hillLabel: string) => `Daily challenge: ${hillLabel}`,
  },

  challenge: {
    title: "Daily challenge",
    intro: (attempts: number) =>
      `One hill and the same wind for everyone. You have ${attempts} attempts a day, and the best one goes into the table. An attempt counts only after the takeoff.`,
    today: "Today",
    dayHeading: (day: string, hillLabel: string) => `${day}: ${hillLabel}`,
    calendar: "Calendar",
    firstDay: "First day",
    previousDay: "Previous day",
    nextDay: "Next day",
    nextHill: (time: string) => `A new hill at\u00a0${time}.`,
    dayPast: "This day is over. You can look at the table and watch the jumps.",
    attemptsLeft: (count: number) => `Attempts left: ${count}`,
    noAttempts: "Today’s attempts are all used.",
    name: "Name in the table",
    nameMissing: "A jump needs a name for the table.",
    badName: "This name cannot go into the table: another one is needed.",
    changeName: "Change the name",
    nameChanged: "The name in the table is changed.",
    jump: "Jump",
    asking: "Asking the server…",
    loading: "Loading the table…",
    retry: "Try again",
    errors: {
      offline: "No connection to the server. The rest of the game works without a network.",
      tooMany: "Too many requests in a short time: you can try again in a moment.",

      failed: "It could not be saved",
      otherRevision:
        "This version of the game is older than the challenge. The challenge opens once the game is updated.",
      dayFull: "The server takes no more new attempts today.",
      dayOver: "That day has ended: below is the new hill.",
    },
    tableName: "Table",
    placeName: (place: number, name: string) => `${place}. ${name}`,
    ownName: (name: string) => `${name} (you)`,
    points: (points: string) => `${points}\u00a0pts`,
    empty: "The table is still empty.",
    watch: "Watch",
    watchJump: (name: string) => `Watch the jump: ${name}`,
    watchLater: (minutes: number) => `The jumps of this day can be watched ${minutes}\u00a0minutes after it ends.`,
    keeps: (days: number) =>
      `The server keeps the name, the jump with its result, the times it started and was sent, and a code made on this device for ${days}\u00a0days after the day of the jump. Everyone sees the name and the result in the table, with three characters made from the code when a name repeats, and can watch the jump once the day is over. During the day the server counts the attempts used with the code. It asks for no e-mail and no password.`,
    forget: "Delete my results",
    confirmForget: "Really delete your results?",
    confirmForgetNote: "They are deleted when you choose “Really delete your results?” once more.",
    forgetting: "Deleting…",
    forgotten: "Your results are deleted. The attempts used today stay used.",
    forgetFailed: "Not all results could be deleted: you can try again.",
    yourJump: (result: string) => `Your jump: ${result}`,
    place: (place: number) => `Place in the table: ${place}.`,
    sending: "Sending the jump…",
    waiting: {
      kept: (minutes: number) =>
        `The jump waits to be sent. The server takes it for ${minutes}\u00a0minutes from the start of its attempt.`,
    },
    resend: "Send again",
    pendingFirst: "The previous jump has to arrive first.",
    lapsed:
      "The jump did not begin: the wait on the gate was so long that the server would no longer take it. No attempt is used.",
    dropped: {
      expired: (minutes: number) =>
        `The jump could not be saved: more than ${minutes} minutes passed since the attempt began.`,
      alreadySent: "This attempt already has a saved jump.",
      otherRevision:
        "The jump could not be saved: it comes from another version of the game than the current challenge.",
      badName: "The jump could not be saved: this name cannot go into the table.",
      other: "The server did not accept the jump.",
    },
    backToChallenge: "Back to the daily challenge",
    leave: {
      free: "Leaving before the takeoff costs no attempt.",
      used: "The attempt is used: leaving now loses this jump.",
      scored: "The result of the jump counts.",
    },
  },

  replays: {
    title: "Replays",
    intro:
      "Here you find replays of hill records, kept and recent jumps, and loaded replays: .rpl files from DSJ2 and replay files of this game. A hill record saves itself; you can keep any other jump in the jump menu or the replay menu: “Keep last jump”.",
    load: "Load replays (*.rpl, a *.json replay file or a *.zip archive)",
    needsGame: "DSJ2 replays need the DSJ2 hills, and those appear once the DSJ2 files are loaded in the main menu.",
    notReplay: "This is not a DSJ2 replay file (.rpl).",
    damaged: "The replay file is damaged: the check|sum does not match.",
    badValues: "The replay has invalid data and cannot be played.",
    noHill: (hillNumber) => `The loaded Dsj.exe has no hill no. ${hillNumber}, which this replay is from.`,
    groups: { record: "Hill records", kept: "Kept", recent: "Recent jumps", loaded: "Loaded" },
    empty: "No replays saved yet.",
    row: (distance, points, date, size) => `${distance} · ${points}\u00a0pts · ${date} · ${size}`,
    when: (day, time) => `${day}\u00a0${time}`,
    distance: (metres, fell) => (fell ? `${metres}\u00a0m (fall)` : `${metres}\u00a0m`),
    watch: "Watch",
    keep: "Keep",
    remove: "Remove",
    confirmRemove: CONFIRM_REMOVE,
    confirmRemoveRow: (replay) => `Really remove the replay ${replay}?`,
    usage: (count, used, budget) => `Replays: ${count}; ${used} of ${budget} used.`,
    removeOldest: "Remove oldest",
    removeOldestCount: "How many of the oldest to remove (records stay)",
    removed: (count) => `Replays removed: ${count}.`,
    keptFull: "The space for kept replays (100) is full. To keep new ones, removing older ones is enough.",
    loadedFull: "The space for loaded replays (100) is full. To load new ones, removing older ones is enough.",
    alreadyKept: "This jump is already kept.",
    keptDone: "Kept.",
    cleanedAway: "Not kept. The replay clean-up rule in the settings would remove it at once.",
    olderRemoved: (count) => `The replay clean-up rule in the settings removed older replays: ${count}.`,
    notReady: "Replays are still loading; you can try again in a moment.",
    removeArmed: `Nothing is removed until you choose “${CONFIRM_REMOVE}” once more.`,
    select: (replay) => `Select: ${replay}`,
    rowAction: (action, replay) => `${action}: ${replay}`,
    foldedSelected: (count) => `Selected: ${count}`,
    selectAll: "Select all",
    selectNone: "Deselect all",
    exportSelected: (count) => `Export selected (${count})`,
    removeSelected: (count) => `Remove selected (${count})`,
    confirmRemoveSelected: (count) => `Really remove ${replayCount(count)}?`,
    exportTitle: "Replays from Telemark",
    exported: {
      shared: "The replay file has been shared.",
      downloaded: "The replay file is ready: the browser will save it or ask you where to save it.",
      cancelled: "",
    },
    imported: (added, already) =>
      already === 0 ? `Replays loaded: ${added}.` : `Replays loaded: ${added}; already kept: ${already}.`,
    importUnreadable: (count) => `Replays that could not be read: ${count}.`,
    importSkipped: (count) => `Skipped files that are not replays: ${count}.`,
    importUnplaceable: (count, reasons) => `DSJ2 replays not added: ${count}. ${reasons.join(" ")}`,
    importCleanedAway: (count) =>
      `Skipped because the replay clean-up rule in the settings would remove them at once: ${count}.`,
    importUntrue: (count) => `Skipped because they do not match the result written in the file: ${count}.`,
    notReplayFile: "This is neither a DSJ2 replay file (.rpl) nor a replay file of this game.",
    onlyForVisit:
      "This browser does not allow replays to be saved for good: they will be lost when the page is closed.",
    budgetFull:
      "Replays already fill all the space set aside for them. To save new ones, removing older ones is enough.",
    notTrue: "This replay does not fit this version of the game or is damaged, so it cannot be watched.",
    hillMissing:
      "The hill of this replay is not in the game: the DSJ2 hills will appear once the DSJ2 files are loaded in the main menu.",
    hillRetired:
      "This jump was made on an earlier shape of this hill, which the game no longer has, so the replay cannot be watched. You can remove it.",
    retiredHill: (hillLabel) => `${hillLabel} (old shape)`,
    rplExport: "Export .rpl",
    rplExportLabel: (replay) => `Export to a DSJ2 file (.rpl): ${replay}`,
    rplTitle: "Replay for DSJ2",
    rplApproximate:
      "In DSJ2 this jump gives the same result, but the jumper's movements (for example after a fall) may look a little different.",
    rplExportSelected: (count) => `Export selected to .rpl (${count})`,
    rplCheckingMany: (done, all) => `Checking jumps for DSJ2 files: ${done} of ${all}…`,
    rplExportedMany: (files, outcome, counts) =>
      [
        `${outcome === "shared" ? ".rpl files shared" : ".rpl files ready"}: ${files}${files > 1 ? " (in a .zip archive)" : ""}.${outcome === "shared" ? "" : " The browser will save them or ask you where to save them."}`,
        counts.approximate > 0
          ? `With small dif|ferences in the jumper's movements, but the same result: ${counts.approximate}.`
          : "",
        counts.unfit > 0 ? `Could not be saved: ${counts.unfit}.` : "",
        counts.ownHills > 0 ? `Skipped because they are from the game's own hills: ${counts.ownHills}.` : "",
        "You can open them in DSJ2 once they are in the game's folder.",
      ]
        .filter((part) => part !== "")
        .join(" "),
    rplNoneFit: (unfit, ownHills) =>
      [
        "None of the selected jumps can be saved as .rpl.",
        unfit > 0 ? `They do not fit in a DSJ2 file: ${unfit}.` : "",
        ownHills > 0 ? `From the game's own hills, which DSJ2 does not know: ${ownHills}.` : "",
      ]
        .filter((part) => part !== "")
        .join(" "),
    keepForGood: "Keep for good",
    rplExported: {
      shared: "The .rpl file has been shared. You can open it in DSJ2 once it is in the game's folder.",
      downloaded:
        "The .rpl file is ready: the browser will save it or ask you where to save it. You can open it in DSJ2 once it is in the game's folder.",
      cancelled: "",
    },
    rplUnfit:
      "This jump cannot be saved as .rpl: a DSJ2 file cannot hold all the presses the jump reacted to (for example a takeoff with the right button alone, or two separate presses at takeoff).",
    rplUnfitMotion:
      "This jump cannot be saved as .rpl. A DSJ2 file holds about 15 s of leaning (by mouse, finger or tilt), and in this jump it lasted longer, for example after a fall.",
    rplUnfitDiffers: "This jump cannot be saved as .rpl: a DSJ2 file would play back a different jump.",
  },

  gameFiles: {
    datOnly: "Dsj.dat loaded. The hills are in Dsj.exe: choosing that file as well is enough.",
    noExe: "Dsj.exe is not among the chosen files.",
    loaded: (count) => `Hills loaded: ${count}.`,
    loadedWithNames: (count) => `Hills loaded: ${count}.`,
    loadedWithoutDat: (count) => `Hills loaded: ${count}. The chosen Dsj.dat was not used.`,
    unreadable: "The files could not be read: they are not DSJ2 version 2.10P files, or they are damaged.",
  },

  hills: {
    title: "Choose a hill for training",
    own: "The game's own",
    original: "DSJ2 hills",
    kPoint: (kPointM) => `K${kPointM}`,
    recordWord: "record",
    recordShort: "R.",
    watchRecord: "Replay",
    watchRecordLabel: (hillLabel) => `Replay of the record: ${hillLabel}`,
  },

  flags: {
    unknownCountry: "Unknown country",
    // oxfmt-ignore
    countryName: {
      AT: "Austria", AU: "Australia", BE: "Belgium", BY: "Belarus", CA: "Canada", CH: "Switzerland", CN: "China",
      CZ: "Czechia", DE: "Germany", DK: "Denmark", EE: "Estonia", ENG: "England", FI: "Finland", FR: "France",
      GB: "United Kingdom", HU: "Hungary", IE: "Ireland", IS: "Iceland", IT: "Italy", JP: "Japan", KR: "Korea",
      KZ: "Kazakhstan", LT: "Lithuania", LV: "Latvia", NL: "Netherlands", NO: "Norway", PL: "Poland", RU: "Russia",
      SE: "Sweden", SI: "Slovenia", SK: "Slovakia", UA: "Ukraine", US: "USA",
    },
  },

  settings: {
    title: "Settings",
    language: "Language",
    languageAuto: "from the browser",
    languageFailed: "This language could not be downloaded. Reloading the page while online should help.",
    signFont: "Character font",
    signFontName: { pixel: "pixel", system: "from the device" },
    leanTilt: "Leaning: tilt",
    leanFinger: "Leaning: finger",
    touchAreaZones: "Touch: two pads",
    touchAreaScreen: "Touch: whole screen",
    sensitivityGroup: "Control sensitivity",
    sensitivityDown: "Less sensitive",
    sensitivityUp: "More sensitive",
    replays: {
      group: "Replay settings",
      recent: (count) => (count === 0 ? "Save recent jumps: off" : `Save recent jumps: ${count}`),
      maxAge: "Remove replays older than (days)",
      maxSize: "Remove the oldest when replays take more than (MB)",
      recordsStay:
        "Both rules remove kept and loaded replays and recent jumps; age counts from the day of the jump. They do not remove hill records.",
      sliderOn: "Replay slider: on",
      sliderOff: "Replay slider: off",
      sliderNote: "The slider under the replay picture lets you move to any moment of it.",
      ghostOn: "Record ghost: on",
      ghostOff: "Record ghost: off",
      ghostNote:
        "In training, a see-through ghost jumps next to your jumper and repeats the hill record saved on this device.",
    },
    sensitivity: "Sensitivity: ",
    scenery: "Time of day",
    sceneryName: { varied: "varied", day: "day", dusk: "dusk", night: "night" },
    weather: "Weather",
    weatherName: {
      varied: "varied",
      clear: "clear",
      snow: "snow",
      fog: "fog",
      snowFog: "snow and fog",
    },
    soundOn: "Sound: on",
    soundOff: "Sound: off",
    soundSet: "Sound set",
    soundSetName: { own: "new", original: "original" },
    originalNeedsDat: (loadButton) =>
      `The original sounds are in the Dsj.dat file, which you can load in the main menu (“${loadButton}”). Without it the new ones play.`,
    originalDatIncomplete: "The loaded Dsj.dat does not have all the original sounds. Without them the new ones play.",
    ownVolumeGroup: "Volume of the new sounds",
    originalVolumeGroup: "Volume of the original sounds",
    volumeDown: "Quieter",
    volumeUp: "Louder",
    volume: (volume) => `Volume: ${volume}%`,
    volumeTest: "Test volume",
    originalImprovedOn: "Improvements to original sounds: on",
    originalImprovedOff: "Improvements to original sounds: off",
    originalImprovedNote:
      "You hear the green light blinking at the gate, and falls are louder and heard from the moment of hitting the ground. The noise of the in-run and the flight is cleaner. When off, the game sounds like DSJ2.",
    hintsOn: "Hints on the hill: on",
    hintsOff: "Hints on the hill: off",
    shortcuts: (keys, on) =>
      `Keys ${keys.slice(0, -1).join(", ")} and ${keys.at(-1) ?? ""} in the jump: ${on ? "on" : "off"}`,
    fullscreenOn: "Full screen: on",
    fullscreenOff: "Full screen: off",
    vibrationOn: "Vibration: on",
    vibrationOff: "Vibration: off",
    distancePrecision: "Distance precision",
    distancePrecisionName: { cm: "0.01 m", half: "0.5 m, as in DSJ2" },
    halfMetresNote:
      "Example: a jump of 100.37 m. At 0.01 m the jump bar and the competition table show 100.37 m, at 0.5 m they show 100.0 m. Records and the replay list always give centimetres.",
    pointsRule: "Counting points",
    pointsRuleName: { centimetre: "to 1 cm", dsj2: "to 0.5 m, as in DSJ2" },
    pointsRuleNote:
      "Example: a jump of 100.37 m on a K90 hill. Counted to 1 cm, the distance gives 80.74 points; to 0.5 m, as in DSJ2, it gives 80.0 points. A competition under way keeps the way it started with.",
    countVisitsOn: "Count my visits: on",
    countVisitsOff: "Count my visits: off",
    countVisitsNote:
      "The change takes effect the next time the game loads. Details: “About the game”, section “Privacy”.",
    reportsOn: "Send error reports: on",
    reportsOff: "Send error reports: off",
    reportsNote:
      "With it on, the game sends Sentry short reports of errors. The change takes effect at once. Details: “About the game”, section “Privacy”.",
    tiltRefused: "No permission for the motion sensor: you lean the jumper with your finger.",
    browserFullscreen: "The browser turned on this full screen. You can leave it with the F11 key.",
  },

  outfit: {
    title: "Outfit",
    colourOf: (part: string) => `Colour: ${part}`,
    savedNote: "The change is saved at once.",
    part: { pants: "Trousers", sleeves: "Sleeves", gloves: "Gloves", helmet: "Helmet", skis: "Skis" },
    swatch: [
      "black",
      "grey",
      "olive",
      "orange",
      "brown",
      "red",
      "crimson",
      "purple",
      "violet",
      "blue",
      "teal",
      "green",
    ],
    preview: "Preview of a jumper in the chosen outfit",
  },

  consent: {
    label: "Your choices about data",
    summary: "Each of these happens only after your yes. With a no the game works the same.",
    underAge: "If you are under 16, a parent or guardian decides.",
    details: "What is sent, to whom and for how long",
    reports: {
      question: "Send error reports?",
      summary:
        "When something breaks, the company Sentry gets a short description of the error, without saves, names or files.",
    },
    visits: {
      question: "Count your visits?",
      summary:
        "A script of Cloudflare sends the page address, loading times and the names of your browser and system. It shows how many people play.",
    },
    yes: "Yes",
    no: "No",
  },

  about: {
    title: "About the game",
    sections: [
      {
        title: "What Telemark is",
        text: "Telemark is a ski jumping game in the browser. The physics of the jump faithfully reproduces Deluxe Ski Jump 2 (version 2.10P for DOS, 2001): it was built from an analysis of the original game and is checked against it frame by frame. The graphics, interface and sound are new, in the spirit of the original.",
      },
      {
        title: "Thanks",
        text: "This game would not exist without Deluxe Ski Jump. Jussi Koskela made a game in which a few moves with the mouse are enough to feel the flight, and every metre has to be fought for. A generation of players grew up on his hills, in Poland too. Thank you.",
      },
      {
        title: "Deluxe Ski Jump 2",
        text: "Game: Jussi Koskela (Mediamond). Photos: Kalevi Koskela. Polish translation of version 2.10P: Piotr “V-\u2060car” Wikarek.",
      },
      {
        title: "Telemark",
        text: "Maciej Budzyński. Code under the GPL-3.0-or-later licence; Silkscreen and Fusion Pixel fonts under the SIL Open Font License 1.1.",
      },
      {
        title: "An independent project",
        text: "Telemark is an independent project, not connected with the authors or publishers of Deluxe Ski Jump. The DSJ2 files are not part of Telemark: the game reads the DSJ2 hills from the player's own copy.",
      },
    ],
    privacy: {
      title: "Privacy",
      paragraphs: [
        "Maciej Budzyński is responsible for the data described here (he is their controller). Write to visvaya@disroot.org with any question or request.",
        "Settings, records, replays and DSJ2 files stay in the browser and are not sent anywhere. Your answers about error reports and counting visits are kept there too, with the date and the version of this text.",
        "Error reports and counting visits happen only in the game published online, and only after you say yes to each of them. Their legal basis is that consent (Article 6(1)(a) of the GDPR). You do not have to give it: the game works the same without it. If you are under 16, a parent or guardian decides.",
        "An error report helps to find and fix an error. It holds the error and the place in the code where it happened, the version of the game, the name and version of your browser and system, the screen that was open and the time. It holds no saves, settings, names, replays or files, no cookies and no record of what you do. The game puts no IP address in it and asks Sentry not to take one from the connection; like any server, though, Sentry sees the address a report comes from.",
        "Reports go to Sentry: Functional Software, Inc., 45 Fremont Street, San Francisco, USA, which processes them for the controller. They are kept in the European Union (Frankfurt, Germany) for 30 days. Sentry and its subprocessors may also process them in the USA; for that they rely on the EU-US Data Privacy Framework and, where it does not apply, on the standard contractual clauses of the European Commission. The data processing agreement: https://sentry.io/legal/dpa/",
        "Visits are counted with Cloudflare Web Analytics, to see how many people play. Each time the game loads, a script of Cloudflare reads in the browser the address of the page and of the page you came from (without what follows a question mark), loading times, and the name and version of the browser and system, and sends them to Cloudflare, Inc. in the USA; Cloudflare works out the country from the IP address. The script stores nothing on the device, and Cloudflare states that it does not track visitors between sites. Full data is kept for 7 days and a sample of it for up to six months. Cloudflare may process it outside the European Economic Area, under the Data Privacy Framework or the standard contractual clauses: https://www.cloudflare.com/cloudflare-customer-dpa/",
        "You can take back a yes at any time in the settings. Reports stop at once, counting from the next load of the game; what was sent before stays lawful. You can ask for access to your data, their correction or deletion, a limit on their processing, or a copy to take elsewhere. A report names nobody, so to find yours, say roughly when the error happened and what it was. You can complain to the President of the Personal Data Protection Office in Poland: Prezes Urzędu Ochrony Danych Osobowych, ul. Stanisława Moniuszki 1A, 00-014 Warszawa (uodo.gov.pl). No decision about you is made automatically, and there is no profiling.",
        "The daily challenge keeps on its server the name in the table, the jump with its result, the times it started and was sent, and a code made on the device for 30 days after the day of the jump; “Delete my results” on the screen of the challenge removes them earlier. Everyone sees the name and the result in the table, with three characters made from the code when a name repeats, and can watch the jump once the day is over. During the day the server counts the attempts used with the code. The network address only serves to limit the number of requests and is not stored. The server asks for no e-mail and no password.",
      ],
    },
  },

  install: {
    title: "Game as an app",
    intro: "You can add Telemark to your phone's home screen or install it on a computer.",
    steps: [
      {
        title: "iPhone and iPad",
        text: "Open the game in Safari, tap the Share button (a square with an arrow pointing up), choose “Add to Home Screen” and confirm with “Add”.",
      },
      {
        title: "Android",
        text: "Open the menu in Chrome (three dots) and choose “Add to Home screen” or “Install app”.",
      },
      {
        title: "Computer: Chrome",
        text: "Click the “Install” icon in the address bar, or open the browser menu, choose “Cast, save, and share”, and then “Install page as app…”.",
      },
      {
        title: "Computer: Edge",
        text: "Open “Settings and more”, choose “More tools”, then “Apps” and “Install this site as an app”.",
      },
      {
        title: "Computer: Brave",
        text: "Click the install icon in the address bar.",
      },
      {
        title: "Computer: Firefox (Windows: from version 143, Microsoft Store release from 150)",
        text: "Click the web apps icon in the address bar and add the game to the taskbar.",
      },
      {
        title: "Computer: Safari (Mac, from macOS 14)",
        text: "Choose “File” in the menu bar, then “Add to Dock”.",
      },
      {
        title: "Computer: other browsers",
        text: "Not every browser on a computer installs sites: Opera, for example, does not. The game also works in an ordinary tab, without installing.",
      },
      {
        title: "After installing",
        text: "The game starts from its own icon, without an address bar, and works without the internet. The first time it needs a connection to download completely.",
      },
    ],
    storageTitle: "Space on the device",
    storageUsed: (size) =>
      `The game with its records, replays and loaded files now takes about ${size} (according to the browser).`,
    storageUnknown: "This browser does not say how much space the game takes.",
    storageChecking: "Checking…",
    removalTitle: "Removing the game",
    removal: [
      {
        title: "iPhone and iPad",
        text: "Touch and hold the game icon on the Home Screen and remove it.",
      },
      {
        title: "Android",
        text: "Touch and hold the game icon and uninstall it.",
      },
      {
        title: "Computer: Chrome",
        text: "Open the menu in the game window, choose “Uninstall Telemark”, and then “Remove”.",
      },
      {
        title: "Computer: Edge",
        text: "Open the address edge://apps, choose “Details” next to the game, and then “Uninstall”.",
      },
      {
        title: "Computer: Brave",
        text: "Open the menu in the game window and uninstall the app, or open the address brave://apps and uninstall the game from there.",
      },
      {
        title: "Computer: Firefox",
        text: "In the last open game window, click the web apps icon in the address bar: the game returns to an ordinary Firefox tab and disappears from the taskbar.",
      },
      {
        title: "Computer: Mac",
        text: "Delete Telemark from the Applications folder in your home folder (in Finder: “Go”, “Home”).",
      },
      {
        title: "Records and replays",
        text: "After the app is removed, records, replays and loaded DSJ2 files may remain. They disappear when you delete this site's data in the browser settings.",
      },
    ],
  },

  howTo: {
    title: "How to jump",
    try: "Try it",
    steering: "Controls",
    steeringName: {
      mouse: "mouse and keyboard",
      touch: "L and R pads",
      screen: "whole screen",
      tilt: "tilting the phone",
    },
    stepTitles: ["Start", "Takeoff", "Flight", "Telemark", "Two-footed landing", "Next jump", "Menu"],
    steps: {
      mouse: mouseSteps(true),
      touch: [
        "When the wind suits you, you tap pad L and the jumper sets off. You have 16 seconds to start.",
        "Just before the end of the table you tap pads L and R at once and lift your fingers after the takeoff. One pad gives a weaker takeoff.",
        "You slide your finger up and down on pad L, and the jumper leans. The finger can stay there for the whole flight; you can also lift it and put it down again.",
        `${TELEMARK} Just above the ground you tap pad R, ideally about 0.4 seconds before landing. A second tap on R right after the first gives a narrow telemark; the longer the gap, the wider it gets.`,
        "If you tap pads L and R at once, the jumper lands on two feet. This is a safer way to land a very long jump, but the style marks are lower.",
        "When the style marks appear, you tap pad L to go to the next jump.",
        "The pause button in the corner of the screen opens the menu with the settings and these instructions; the game waits meanwhile.",
      ],
      tilt: [
        "When the wind suits you, you tap the screen and the jumper sets off. You have 16 seconds to start.",
        "Just before the end of the table you tap the screen with two thumbs at once and lift them after the takeoff. One thumb gives a weaker takeoff.",
        "You rotate the phone towards you and away from you, and the jumper leans as far as you rotate it. When you hold the phone still, the jumper stays leaning that way.",
        `${TELEMARK} Just above the ground you tap the screen with one thumb, ideally about 0.4 seconds before landing. A second thumb put down right after the first gives a narrow telemark; the longer the gap, the wider it gets.`,
        "If you put two thumbs down at once, the jumper lands on two feet. This is a safer way to land a very long jump, but the style marks are lower.",
        "When the style marks appear, you tap the screen to go to the next jump.",
        "The pause button in the corner of the screen opens the menu with the settings and these instructions; the game waits meanwhile.",
      ],
    },
    mouseWithoutLetters: mouseSteps(false),
    wholeScreen: {
      flight:
        "You slide a thumb up and down anywhere on the screen, and the jumper leans. The thumb can stay there for the whole flight; you can also lift it and put it down again. One thumb on its own only leans in flight.",
      telemark: `${TELEMARK} You keep one thumb on the screen and, just above the ground, tap with the other thumb, ideally about 0.4 seconds before landing. A second tap with that thumb right after the first gives a narrow telemark; the longer the gap, the wider it gets.`,
    },
    competitionTitle: "Competition",
    competition: [
      {
        title: "Event",
        text: "Two rounds. In the second the order is the reverse of the first-round results, so the leader jumps last.",
      },
      {
        title: "World Cup",
        text: "Several events on the selected hills. Your place in an event earns Cup points: 100, 80, 60, 50, 45, 40 and so on, down to 15 points for 16th place. The first event has a random start order, the following ones the reverse of the Cup standings: the leader starts last and jumps in a yellow bib.",
      },
      {
        title: "Team Cup",
        text: "Several team events on the selected hills. A team's place earns Cup points: 200, 160, 120 and 100. On the first hill the order of the teams is random, on the following ones the reverse of the Cup standings, and the jumpers of the leading team jump in yellow bibs.",
      },
      {
        title: "Teams",
        text: "In a team competition you can name each of the four teams, name its four jumpers and choose the outfit colours: each of the five parts of the outfit in one of twelve shades, with a preview of the jumper. A name can have up to 16 characters that the game can draw; other characters are left out, and an empty name goes back to the default. A competition that has started keeps the names and colours chosen at the start; a player's team without its own colours jumps in the player's outfit.",
      },
      {
        title: "Equal points in a Cup",
        text: "The jumper or team with more wins ranks higher, then with more second places and so on; if they are level on all of these, lots are drawn, as in the FIS rules. During a Cup those on equal points share a place; in the final standings each has their own.",
      },
      {
        title: "Rivals' landing",
        text: "In the competition settings: with “as in DSJ2” the rivals get ready to land early, as in the original, and so fall more often. With “improved” they land later, like a good player: they fall less often and jump a little further.",
      },
    ],
  },

  offline: {
    readiness: {
      preparing: "Preparing the game to work without the internet.",
      ready: "Ready to play without the internet.",
      unavailable: "The game is not yet ready to work without the internet.",
    },
    cause: {
      "registration-refused":
        "The browser did not allow the game to be stored (it may be a private window or a browser setting).",
      "install-failed": "The game files could not be stored. There may be no connection or not enough disk space.",
      "no-answer": "The browser did not say in time whether the game is stored.",
      incomplete:
        "Some game files are missing from the browser's storage (there may not be enough disk space, or the site data was cleared).",
    },
    retry: {
      button: "Try again",
      checking: "Checking…",
      ready: "Done.",
      unavailable: "Still not ready.",
    },
    reinstall: {
      button: "Reinstall game",
      explanation: "The page will reload. Your save, records, replays and DSJ2 files will stay.",
      reinstalling: "Reinstalling the game…",
      failed: "The game could not be reinstalled: you can try once more.",
    },
    detail: (detail) => `Details: ${detail}`,
    updateWaiting: (version) =>
      `${version === null ? "A new version of the game is out." : `A new version of the game is out: ${version}.`} It will install when you close the game com|plete|ly (all windows, and on a phone also the app in the app switcher) and start it again.`,
    updateFound: (version) =>
      version === null ? "A new version of the game is out." : `A new version of the game is out: ${version}.`,
    slowWay: "You can also close all game windows and start it again.",
    updatedElsewhere: "The game was updated in another window: this window will have the new version after a reload.",
    reload: "Reload",
    installNow: "Install now",
    installing: "In|stalling…",
    installFailed: "The instal|lation failed: you can try once more.",
    check: {
      normalLabel: (version: string) => `Check for updates: version ${version}`,
      currentText: (version: string) => `${version}, up to date`,
      currentLabel: (version: string) => `Check again: version ${version} is the latest`,
      waitingText: (version: string | null) => (version === null ? "new version" : `new ${version}`),
      waitingLabel: (version: string | null) =>
        version === null
          ? "Open: a new version of the game is available"
          : `Open: a new version ${version} is available`,
      checking: "Checking…",
      found: "A new version of the game is out. Downloading it.",
      downloadFailed: "The new version could not be downloaded: you can try later.",
      saving: "The game is still being stored.",
      unreachable: "No connection: it is not possible to check now.",
      unsaved: "The game is not stored yet: first “Try again”.",
      unavailable: "This browser does not allow checking.",
    },
    updateDialog: {
      title: "New version",
      body: (current: string) => `You have ${current}. The game will load again. Saves, records and replays will stay.`,
      installButton: "Update",
      whatsNew: "What's new",
      later: "Later",
      close: "Close",
    },
  },

  jumpScreen: {
    pause: "Pause and settings",
    pauseTitle: "Pause",
    menuName: "Jump menu",
    pauseKey: "esc: pause",
    pauseKeyName: "esc: pause, pause and settings",
    canvas: (hillLabel, controls, contest = false, letters = true) => {
      const next = contest ? "continue" : "jump again";
      const how = {
        mouse: `Left mouse button${letters ? " or Z" : ""}: start; both buttons${letters ? " or Z and X" : ""}: takeoff; mouse or arrows: lean; a button just above the ground: telemark; the other button quickly: narrow telemark; both at once: two-footed landing; after the jump, left button${contest || !letters ? "" : " or R"}: ${next}${letters ? "; P: replay; S: keep the jump" : ""}; in a replay, Space or a click: pause; Esc: menu with settings and instructions.`,
        touch: `Pad L: start, and lean by sliding your finger; pads L and R at once: takeoff; pad R just above the ground: telemark; a second R quickly: narrow telemark; pads L and R at once: two-footed landing; after the jump, pad L: ${next}; in a replay, a tap on the picture: pause; pause button: menu with settings and instructions.`,
        screen: `A tap on the screen: start; two thumbs at once: takeoff; sliding a thumb: lean; one thumb on the screen and the other just above the ground: telemark; a second tap quickly: narrow telemark; two thumbs at once: two-footed landing; after the jump, a tap on the screen: ${next}; in a replay, a tap on the picture: pause; pause button: menu with settings and instructions.`,
        tilt: `A tap on the screen: start; two thumbs at once: takeoff; tilting the phone: lean; one thumb just above the ground: telemark; a second thumb quickly: narrow telemark; two thumbs at once: two-footed landing; after the jump, a tap on the screen: ${next}; in a replay, a tap on the picture: pause; pause button: menu with settings and instructions.`,
      };
      return `Jump on ${hillLabel}. ${how[controls]}`;
    },
    resume: "Back to the game",
    continue: "Continue",
    held: (touch) => `Paused. A ${touch ? "tap" : "click"} continues the jump.`,
    resumeKey: " (Esc)",
    again: "Again",
    againKey: " (R)",
    watchKey: " (P)",
    keepKey: " (S)",
    changeHill: "Change hill",
    scenery: "Scenery",
    exit: "Main menu",
    replay: {
      watch: "Watch last jump",
      speed: (speed) => `Speed: ${speed}`,
      fromStart: "From start",
      end: "Back to jumping",
      resume: "Back to the replay",
      other: "Back to replays",
      jumpHere: "Jump on this hill",
      keepLast: "Keep last jump",
      notYet: "You can watch and keep a jump once the jumper stops in the outrun.",
      position: "Replay position",
      positionValue: (now, total) => `${now} s of ${total} s`,
      positionShort: (now, total) => `${now} / ${total}\u00a0s`,
      positionAt: (seconds) => `${seconds} s`,
      keptLast: "The last jump is kept on the “Replays” screen.",
      alreadyKept: "This jump is already kept.",
    },
    tiltQuestion:
      "Do you want to lean the jumper by tilting your phone? The browser will ask for permission to use the motion sensor.",
    tiltYes: "Yes, by tilting",
    tiltNo: "No, with a finger",
    tiltNoSensor: "The phone does not report tilt: this time you lean with your finger.",
    turnLandscape: "If you turn your phone sideways, there will be more room for the jump.",
    padKey: { left: "L", right: "R" },
    padName: (label, shown) => `${label}. ${shown.join(", ")}`,
    leftPadHints: ["Lean", "slide your finger"],
    rightPadHints: ["Land", "1 finger: telemark, 2: two feet"],
    leftPadTilt:
      "Left half of the screen: the first thumb on the screen is the left button, the second is the right one",
    leftPad: "Left button: start and takeoff; in flight, sliding up and down leans the jumper",
    rightPadTilt:
      "Right half of the screen: the first thumb on the screen is the left button, the second is the right one",
    rightPad:
      "Right button: takeoff together with the left; in flight a telemark, and together with the left a two-footed landing",
  },

  announcement: {
    jumpStarted: "Jump started.",
    replayStarted: "Replay of the jump. A click or a tap on the picture: pause, Esc: menu.",
    replayOver: {
      own: "End of the replay. A click or a tap on the picture: new jump.",
      original: "End of the replay. A click or a tap on the picture: menu.",
    },
    replayReady: {
      mouse: "You can watch the jump with the P key and keep it with the S key.",
      touch: "You can watch and keep the jump in the menu.",
      tilt: "You can watch and keep the jump in the menu.",
    },
    nextJump: {
      mouse: "Left button or R: jump again.",
      mouseWithoutLetters: "Left button: jump again.",
      touch: "Pad L: jump again.",
      tilt: "A tap on the screen: jump again.",
    },
    contestNext: {
      mouse: "Left button: continue.",
      touch: "Pad L: continue.",
      tilt: "A tap on the screen: continue.",
    },
    contestOver: "A click or a tap on the picture: continue.",
    record: "New record on this device.",
    disqualified: (reason) => `Disqualification: ${reason}`,
    distance: (distance) => `${distance} metres`,
    landing: (distance) => `Landing: ${distance}`,
    fall: (distance) => `Fall: ${distance}`,
    notes: (notes) => `Style marks: ${notes}.`,
    points: (points) => `Score: ${points} points.`,
  },

  hud: {
    playerName: "PLAYER 1",
    newRecord: "NEW RECORD ON THIS DEVICE!",
    recordNew: (distance) => `NEW: ${distance} ｍ`,
    recordOld: (distance, author) =>
      author !== undefined && author !== "" ? `OLD: ${distance} m, ${author}` : `OLD: ${distance} m`,
    recordSave: {
      saving: "SAVING...",
      saved: "SAVED",
      visit: "WILL BE LOST WHEN THE PAGE CLOSES",
      failed: "IT COULD NOT BE SAVED",
    },
    startIn: (seconds) => `Start in ${seconds} s`,
    neededToLead: (points, distance) => `TO LEAD: ${points} ｐｔ (= ${distance} ｍ)`,
    contestFirst: (distance, points) => `Jump 1: ${distance}, ${points}`,
    contestSum: (points) => `Total ${points} pts`,
    contestPlace: (place, jumps) => `${place}. place after ${jumps} ${jumps === 1 ? "jump" : "jumps"}`,
    contestTotal: (points, place) => `${points} (${place})`,
    disqualified: (reason) => `DSQ: ${reason}`,
    distance: (distance) => `${distance}\u2009ｍ`,
    speed: (speed) => `${speed}\u2009ｋｍ／ｈ`,
    points: (points) => `${points}\u2009ｐｔ`,
    replay: (speed) => `REPLAY ${speed}`,
    replayPaused: (speed) => `REPLAY ${speed}: PAUSED`,
    phase: {
      crash: "FALL",
      gate: "GATE",
      inrun: "IN-RUN",
      takeoff: "TAKEOFF",
      flight: "FLIGHT",
      landing: "LANDING",
      outrun: "OUTRUN",
    },
    prompts: {
      mouse: {
        replay: "CLICK: PAUSE   ESC: MENU",
        replayMenu: "CLICK: MENU",
        nextJump: "CLICK: JUMP AGAIN   ESC: MENU",
        onward: "CLICK: CONTINUE   ESC: MENU",
        replayReady: "P: WATCH · S: KEEP",
        start: "LEFT BUTTON: START",
        takeoff: "BOTH BUTTONS AT THE EDGE",
        lean: "MOUSE: LEAN",
        telemark: "BUTTON JUST ABOVE GROUND: TELEMARK",
        width: "OTHER BUTTON FAST: NARROW TELEMARK",
        twoFeet: "BOTH AT ONCE: TWO FEET",
      },
      touch: {
        replay: "TAP THE PICTURE: PAUSE",
        replayMenu: "TAP THE PICTURE: MENU",
        nextJump: "L: JUMP AGAIN",
        onward: "L: CONTINUE",
        replayReady: "IN THE MENU: WATCH OR KEEP THE JUMP",
        start: "You can start",
        takeoff: "L+R AT THE EDGE: TAKEOFF",
        lean: "DRAG ON PAD L: LEAN",
        telemark: "R JUST ABOVE GROUND: TELEMARK",
        width: "R AGAIN FAST: NARROW TELEMARK",
        twoFeet: "L+R: TWO FEET",
      },
      screen: {
        lean: "SLIDE A THUMB: LEAN",
        telemark: "2ND THUMB ABOVE GROUND: TELEMARK",
        width: "TAP AGAIN FAST: NARROW TELEMARK",
      },
      tilt: {
        replay: "TAP THE PICTURE: PAUSE",
        replayMenu: "TAP THE PICTURE: MENU",
        nextJump: "TAP THE SCREEN: JUMP AGAIN",
        onward: "TAP THE SCREEN: CONTINUE",
        replayReady: "IN THE MENU: WATCH OR KEEP THE JUMP",
        start: "You can start",
        takeoff: "TWO THUMBS AT THE EDGE: TAKEOFF",
        lean: "TILT THE PHONE: LEAN",
        telemark: "THUMB JUST ABOVE GROUND: TELEMARK",
        width: "SECOND THUMB FAST: NARROW TELEMARK",
        twoFeet: "TWO THUMBS AT ONCE: TWO FEET",
      },
    },
  },

  diagnostics: {
    rate: (framesPerS, versionLabel) => `${framesPerS} fps · ${versionLabel}`,
    interval: (spread) => `frame ${spread} ms`,
    cost: (sim, draw) => `sim ${sim} · draw ${draw} ms`,
    losses: (dropped, long) => `lost steps ${dropped} · long frames ${long}`,
  },
};
