import type { Messages } from "../messages";
import { pluralIn } from "../plural";

/**
 * French. "tu" for the player, no agreement with the player's gender. French punctuation takes a no-break space:
 * "~" in the texts set by `typeset`, the escape in all others.
 */
const plural = pluralIn("fr");

const competitions = (count: number): string => `${count} concours`;
const wins = (count: number): string =>
  `${count} ${plural(count, { one: "victoire", many: "de victoires", other: "victoires" })}`;
/** Replays as the object of a verb: "supprimer 1 replay, 2 replays". */
const replaysCounted = (count: number): string =>
  `${count} ${plural(count, { one: "replay", many: "de replays", other: "replays" })}`;
const dayCount = (count: number): string => `${count}\u00a0${plural(count, { one: "jour", other: "jours" })}`;
const minuteCount = (count: number): string => `${count}\u00a0${plural(count, { one: "minute", other: "minutes" })}`;
/** Feminine, as "place" and "manche" are. */
const ordinal = (n: number): string => (n === 1 ? "1re" : `${n}e`);

const TELEMARK = "Le télémark est une réception avec un pied avancé devant l'autre.";

const mouseSteps = (letters: boolean): readonly string[] => [
  `Quand le vent te convient, tu cliques avec le bouton gauche de la souris${letters ? " (ou tu appuies sur Z)" : ""} et le sauteur s'élance. Tu as 16 secondes pour partir.`,
  `Juste avant le bout de la table, tu appuies sur les deux boutons de la souris en même temps${letters ? " (ou sur Z et X)" : ""} et tu les relâches après l'impulsion. Un seul bouton donne une impulsion plus faible.`,
  "Tu déplaces la souris vers toi ou loin de toi pour incliner le sauteur\u00a0; les flèches haut et bas font la même chose.",
  `${TELEMARK} Juste avant de toucher le sol, tu appuies sur le bouton gauche ou droit, de préférence environ 0,4 seconde avant la réception. L'autre bouton enfoncé tout de suite après le premier donne un télémark serré\u00a0; plus l'intervalle est long, plus le télémark est large.`,
  "Si tu appuies sur les deux boutons en même temps, le sauteur se réceptionne sur les deux pieds. C'est plus sûr après un très long saut, mais les notes de style sont plus basses.",
  `Quand les notes apparaissent, tu cliques avec le bouton gauche${letters ? " (ou tu appuies sur R)" : ""} pour passer au saut suivant. Quand le sauteur s'arrête dans la zone de dégagement, ${letters ? "la touche P montre le replay du saut et la touche S le garde" : "tu peux revoir et garder le saut depuis le menu"}. Pendant un replay, la touche Espace ou un clic sur l'image met en pause ou reprend.`,
  "La touche Esc ouvre le menu avec les réglages et cette aide\u00a0; le jeu s'arrête alors. Tu actives le plein écran dans le menu ou avec la touche F11 du navigateur.",
];

export const messages: Messages = {
  appName: "Telemark",
  version: (version) => `version ${version}`,
  back: "Retour",

  screenBar: {
    hillOfDay: "Tremplin du jour",
    record: "Record",
    jumper: "Sauteur",
    save: "Enregistrement",
    onThisDevice: "Sur cet appareil",
    notStored: "Rien n'est enregistré",
    used: "Occupé",
    usedOf: (used: string, budget: string) => `${used} sur ${budget}`,
    newHill: "Nouveau tremplin",
    atTime: (time: string) => `à\u00a0${time}`,
    next: "Suivant",
    winner: "Vainqueur",
    version: "Version du jeu",
    event: (n: number, of: number) => `${n} sur ${of}`,
    starts: (name: string) => `commence ${name}`,
    nextEvent: (hill: string, n: number, of: number) => `${hill}, ${n} sur ${of}`,
    state: "État",
    offline: "sans réseau",
    replays: "Replays",
  },
  fileNotRead: "Le fichier choisi est illisible. Tu peux le choisir à nouveau.",
  nameLettersMissing: "Le jeu n’a pas ces lettres ni ces signes\u00a0: tu peux écrire le nom en lettres latines.",
  hillLabel: (name, kPointM) => `${name} K${kPointM}`,
  fallbackHill: (number) => `Tremplin ${number}`,
  townHills: ["Zakopane 1", "Zakopane 2", "Karpacz", "Wisła", "Szczyrk"],
  ownHills: {
    "own-3": "Exercice",
    "own-14": "Lièvre",
    "own-15": "Clairière",
    "own-16": "Bruyère",
    "own-17": "Givre",
    "own-18": "Soleil",
    "own-19": "Soirée",
    "own-20": "Glace",
    "own-21": "Foehn",
    "own-22": "Faucon",
    "own-23": "Aigle",
    "own-24": "Sapin",
    "own-25": "Arête",
    "own-26": "Aiguille",
    "own-27": "Chamois",
    "own-28": "Col",
    "own-29": "Épicéa",
    "own-30": "Sommet",
    "own-31": "Avalanche",
    "own-32": "Bourrasque",
    "own-33": "Glacier",
    "own-34": "Tonnerre",
    "own-35": "Géant",
  },

  format: { decimalSeparator: ",", dateLocale: "fr-FR" },
  punctuation: { list: ", ", notes: "\u00a0; ", sentenceEnd: ".", sentenceGap: " ", parts: " · " },
  fileNames: { replay: "replay", replays: "replays", contest: "competition" },
  page: {
    loading: "Telemark\u00a0: chargement du jeu. Si ce message ne disparaît pas,",
    reload: "recharge la page",
    oldBrowser:
      "Ce navigateur est trop ancien pour Telemark. Le jeu fonctionne dans Chrome et Edge à partir de la version 109, dans Firefox à partir de la version 113 et dans Safari à partir de la version 16.4\u00a0: mets ton navigateur à jour ou ouvre le jeu dans un autre.",
    noScript: "Telemark a besoin de JavaScript, qui est désactivé dans ce navigateur.",
  },

  pageTitle: {
    hills: "Choix du tremplin",
    outfit: "Tenue",
    howTo: "Comment sauter",
    install: "Le jeu en application",
    about: "À propos du jeu",
    settings: "Réglages",
    replays: "Replays",
    more: "Plus",
    privacy: "Confidentialité",
    competitionSetup: "Compétition",
    competition: (hillLabel) => `Compétition\u00a0: ${hillLabel}`,
    cupStandings: "Coupe du monde\u00a0: classement",
    cupEnd: "Coupe du monde\u00a0: résultats finaux",
    teamCupStandings: "Coupe par équipes\u00a0: classement",
    teamCupEnd: "Coupe par équipes\u00a0: résultats finaux",
    jump: (hillLabel) => `Saut\u00a0: ${hillLabel}`,
    withApp: (screen, app) => `${screen} · ${app}`,
  },

  disqualificationReasons: {
    timeout: "temps de départ écoulé",
    earlyTakeoff: "impulsion anticipée",
  },

  menu: {
    homage: { before: "Inspiré de ", original: "Deluxe Ski Jump 2", after: " (Mediamond, Jussi Koskela)" },
    navigation: "Menu principal",
    training: "Entraînement",
    challenge: "Défi du jour",
    multiplayer: "Multijoueur",
    replays: "Replays",
    outfit: "Tenue",
    settings: "Réglages",
    howTo: "Comment sauter",
    install: "Le jeu en application",
    about: "À propos du jeu",
    more: "Plus",
    loadFiles: "Charger les fichiers DSJ2",
    quit: "Quitter le jeu",
    quitRefused: (mac) =>
      `Le jeu ne peut pas fer|mer cet onglet tout seul. Tu peux le fer|mer avec la croix ou avec les tou|ches ${mac ? "Cmd+W" : "Ctrl+W"}~; tu quit|tes le plein écran avec ${mac ? "les tou|ches Ctrl+Cmd+F" : "la tou|che F11"}.`,
    originalCount: (count) => `Tremplins de DSJ2\u00a0: ${count}. `,
    filesRemembered: (withExe: boolean, withDat: boolean) =>
      `Fichiers (${[withExe && "Dsj.exe", withDat && "Dsj.dat"].filter(Boolean).join(", ")}) mémorisés dans ce navigateur.`,
    filesNotRemembered:
      "Ce navigateur ne permet pas de les mémoriser\u00a0: après la fermeture de la page, il faudra les choisir à nouveau.",
    filesForgotten: "Les fichiers DSJ2 mémorisés ont été retirés du jeu.",
    filesNotForgotten:
      "Le navigateur n'a pas supprimé les fichiers DSJ2 mémorisés. Il est possible de réessayer après avoir rechargé le jeu.",
    forgetFiles: "Retirer du jeu les fichiers DSJ2 mémorisés",
    notPersistent:
      "Le navigateur ne permet pas d'enregistrer des données\u00a0: les records disparaîtront à la fermeture de la page.",
    replaysNotStored:
      "Impossible d'enregistrer les replays\u00a0: les nouveaux risquent de disparaître à la fermeture de la page.",
  },

  rooms: {
    loader: {
      waiting: "Chargement des salons…",
      failed: "Les salons n’ont pas pu être chargés. Avec une connexion, tu peux réessayer.",
    },
  },

  more: {
    filesHelp:
      "Les tremplins de DSJ2 se trouvent dans le fichier Dsj.exe de ta copie du jeu. Les fichiers restent dans le navigateur, rien n'est envoyé.",
    homage:
      "Telemark s'inspire de Deluxe Ski Jump 2. Jussi Koskela a créé un jeu où quelques mouvements de souris suffisent à sentir le vol.",
    dsj2: "DSJ2",
    dsj2Site: "mediamond.fi",
    dsj2Label: "Deluxe Ski Jump 2, site de Mediamond, s'ouvre dans le navigateur",
    sourceCode: "Code source",
    sourceCodeHost: "GitHub",
    sourceCodeLabel: "Code source sur GitHub, s'ouvre dans le navigateur",
  },

  turns: {
    subtitle: "Qui saute ?",
    note: "À tour de rôle, sur un seul appareil",
    pickNote: "La sélection indique qui saute. Choisir un nom ouvre la tenue du sauteur.",
    rounds: "Manches",
    noRivals: "aucun",
    start: "On commence",
    playerCount: (count: number) => `${count} ${plural(count, { one: "joueur", other: "joueurs" })}`,
    needTwo: "Il faut au moins deux joueurs pour jouer.",
    jumpOf: (n: number, of: number) => `saut ${n} sur ${of}`,
    nowJumps: "C’est au tour de",
    leads: "En tête",
    leaderScore: "Score du leader",
    toLead: "Pour prendre la tête",
    handOverPhone: "Le téléphone passe à",
    handOverSeat: "La place passe à",
    jump: "Sauter",
    table: "Tableau",
    finalNote: "Résultat final après 2 manches",
    rematch: "Revanche",
    changePlayers: "Changer de joueurs",
    longest: "Le plus long",
    noJumps: "Aucun saut",
    loading: "Chargement…",
    loadError: "Le jeu n’a pas pu être chargé. Avec une connexion Internet, tu peux réessayer.",
  },
  competition: {
    kinds: { individual: "Individuelle", team: "Par équipes" },
    teams: "Équipes",
    teamName: (number) => `Équipe ${number}`,
    lastTeam: "La compétition demande au moins une équipe.",
    teamControl: "Toute l'équipe",
    teamControls: { player: "joueurs", cpu: "ordinateur", mixed: "mixte" },
    memberControls: { player: "joueur", cpu: "ordinateur" },
    country: "Pays",
    noCountry: "aucun",
    controlLabel: (who) => `Contrôle\u00a0: ${who}`,
    memberNameLabel: (who) => `Nom du sauteur\u00a0: ${who}`,
    defaultColours: "Couleurs par défaut",
    defaultColoursOf: (team) => `Couleurs par défaut\u00a0: ${team}`,
    swatchOf: (who, part, colour) => `${who}, ${part}\u00a0: ${colour}`,
    previewOf: (who) => `Aperçu du sauteur dans la tenue choisie\u00a0: ${who}`,
    teamWatchCpu: "Regarder les sauts de l'ordinateur",
    teamSummary: (count) => competitions(count),
    secondRound: "Deuxième manche",
    secondRounds: {
      fis: "dernière d'abord (FIS)",
      original: "comme en 1re manche (DSJ2)",
    },
    hills: "Tremplins",
    ownHills: "Tremplins du jeu",
    originalHills: "De DSJ2",
    selectAllHills: "Tout cocher",
    clearHills: "Tout décocher",
    noHill: "La compétition demande au moins un tremplin.",
    doubleCup: "Double Coupe",
    doubleCupNote: (on) =>
      on
        ? "Chaque tremplin coché accueille deux concours\u00a0: d'abord tous les tremplins à la suite, puis une seconde fois dans le même ordre."
        : "Chaque tremplin coché accueille un concours. Avec la Double Coupe, il y en a deux, dans le même ordre des tremplins.",
    summary: (count) => competitions(count),
    classification: "Classement",
    toCupEnd: "Résultats finaux",
    cupTitle: "Coupe du monde",
    teamCupTitle: "Coupe par équipes",
    cupAfter: (n, of) => `Après ${n} concours sur ${of}`,
    eventCount: (count) => competitions(count),
    cupNext: "Concours suivant",
    cupPoints: "Points",
    cupLastPoints: "Dernier",
    cupGained: (points) => (points === 0 ? "0" : `+${points}`),
    leader: "leader",
    repeat: "Recommencer la compétition",
    cupTableName: "Classement de la Coupe",
    teamCupTableName: "Classement des équipes",
    skippedPlaces: "places omises",
    yourRow: "ta ligne",
    wholeTable: "Tableau entier",
    less: "Moins",
    wholeStandings: "Classement complet",
    placeNamed: (place) => `Rang ${place}.`,
    teamJumps: "Sauts de l\u2019équipe",
    podium: "Le podium",
    podiumEntry: (place, name, points, won) => `${ordinal(place)} place\u00a0: ${name}, ${points} pts, ${wins(won)}`,
    podiumWins: (won) => `${won} vict.`,
    cupPointsText: (points) => `${points} pts`,
    players: "Joueurs",
    playerName: (number) => `Joueur ${number}`,
    cpus: "Adversaires",
    levels: ["très faible", "faible", "moyen", "bon", "super", "au hasard"],
    levelLabel: (name) => `Niveau\u00a0: ${name}`,
    takesPart: (name) => `${name} participe`,
    watchCpu: "Regarder les sauts des adversaires",
    disqualificationRule: "Disqualification",
    disqualificationRules: {
      original: "points de pénalité (DSJ2)",
      fis: "0 point pour la manche (FIS)",
    },
    rivalLanding: "Réception des adversaires",
    rivalLandings: {
      original: "comme dans DSJ2",
      improved: "améliorée",
    },
    start: "Lancer",
    nobody: "La compétition demande au moins un sauteur.",
    boardTitle: "Concours",
    round: (round) => `${ordinal(round)} manche`,
    teamRound: (round) => `manche ${round}`,
    afterRoundShort: (round) => `Après la manche ${round}`,
    afterRound: (round) => `Résultats après la ${ordinal(round)} manche`,
    finalTitle: "Classement final",
    next: (name) => `Suite\u00a0: au tour de ${name}`,
    nextRound: "Manche suivante",
    menu: "Menu",
    leaveJump: "Quitter la compétition",

    abandonQuestion: "Quitter la compétition\u00a0?",
    abandonLeave: "Quitter",
    abandonEnd: "Terminer la compétition",
    abandonBack: "Retour à la compétition",
    keptLine: (parts) => parts.join(" · "),
    keptCompetition: (n, of) => `concours ${n} sur ${of}`,
    keptStandings: (n, of) => `classement après ${n} sur ${of}`,
    keptOver: "résultats finaux",
    keptFinal: "classement final",
    keptTeams: "par équipes",
    keptUnreadable: "impossible à lire dans cette version du jeu",
    originalHillsByNumber: (numbers) =>
      numbers.length === 1 ? `tremplin DSJ2 n° ${numbers.join("")}` : `tremplins DSJ2 n° ${numbers.join(", ")}`,
    missingHills: (hills, originalOnly) =>
      `Il manque des tremplins à cette compétition\u00a0: ${hills}. ${
        originalOnly
          ? "Les tremplins de DSJ2 apparaîtront après le chargement des fichiers DSJ2 sur l'écran «\u00a0Plus\u00a0»\u00a0; la compétition enregistrée attendra."
          : "Les tremplins du jeu de cette liste n'existent pas dans cette version du jeu, la compétition ne peut donc pas être terminée ici."
      }`,
    replaceQuestion: (kept) => `Compétition sauvegardée : ${kept}. Une nouvelle la remplacera.`,
    replaceYes: "Lancer la nouvelle",
    replaceNo: "Retour à la sauvegarde",
    saveToFile: "Enregistrer dans un fichier",
    fileTitle: "Compétition du jeu Telemark",
    fileSaved: {
      shared: "Fichier de la compétition partagé.",
      downloaded:
        "Le fichier de la compétition est prêt\u00a0: le navigateur va l'enregistrer ou demander où l'enregistrer.",
      cancelled: "",
    },
    loadFromFile: "Charger depuis un fichier",
    fileRefused: {
      notContest: "Ce n'est pas un fichier de compétition Telemark.",
      newer: "Ce fichier a été enregistré par une version plus récente du jeu.",
      damaged: "Le fichier de compétition est endommagé ou incomplet.",
    },
    startList: "Liste de départ",
    duringRound: (round) => `Résultats pendant la ${ordinal(round)} manche`,
    columns: {
      place: "Place",
      placeShort: "Pl.",
      startNumber: "Dossard",
      startNumberShort: "N°",
      name: "Sauteur",
      team: "Équipe",
      jump: (round) => `Saut ${round}`,
      jumper: "Sauteur",
      loss: "Écart",
      distance: "Longueur",
      jumps: "Sauts (m)",
      series: (round) => `Manche ${round}`,
      rounds: "Manches 1 et 2",
      wins: "Victoires",
    },
    cupTieRule:
      "À égalité de points, le sauteur qui a le plus de victoires est devant, puis celui qui a le plus de deuxièmes places et ainsi de suite\u00a0; en cas d'égalité parfaite, le tirage au sort décide.",
    teamCupTieRule:
      "À égalité de points, l'équipe qui a le plus de victoires est devant, puis celle qui a le plus de deuxièmes places et ainsi de suite\u00a0; en cas d'égalité parfaite, le tirage au sort décide.",
    distance: (distance) => `${distance}\u00a0m`,
    pointsUnit: "pts",
    fell: "chute",
    disqualifiedShort: "disq.",
    disqualified: "disqualification",
    // A bare number under "Pl.": "1re" would take from the name beside it on a phone.
    place: (place) => `${place}`,
    startNumberSpoken: (n) => `dossard ${n}`,
    noJump: "-",
    nextJumper: "saute maintenant",
    nextJumperShort: "saute",
    hillRecord: (distance, holder) => `Record : ${distance}\u00a0m${holder === undefined ? "" : `, ${holder}`}`,
    noHillRecord: "Record : -",
    nextWithPlace: (name, place) => `Suite\u00a0: au tour de ${name} (${ordinal(place)})`,
    hudName: (name, round) => `${name.toUpperCase()} · MANCHE ${round}`,
    skip: "Passer",
    skipKey: " (Entrée)",
    soloSubtitle: "Nouvelle Coupe du monde",
    teamSubtitle: "Nouvelle Coupe par équipes",
    soloNote: "Un concours sur chaque tremplin coché. L’ordinateur pilote les adversaires.",
    teamNote: "Un concours sur chaque tremplin coché.",
    rules: "Règles",
    remainingHills: "Autres tremplins",
    remainingRivals: "Autres adversaires",
    rivalTitle: "Adversaire",
    teamTitle: "Équipe",
    personName: "Nom",
    teamNameField: "Nom de l’équipe",
    done: "Terminé",
    changeOutfit: "Changer la tenue",
    resume: "Reprendre",
    newCompetition: "Nouvelle compétition",
    newCompetitionNote: "la sauvegarde disparaît seulement au départ",
    replaceTitle: "Lancer une nouvelle compétition\u00a0?",
    replaceDelete: (saved) => `la compétition sauvegardée (${saved}) sera supprimée`,
    levelTitle: "Niveau",
    members: "Sauteurs",
    colours: "Couleurs",
    teamOpenNote: "Choisir une équipe ouvre son nom, ses sauteurs et ses couleurs.",
    abandonLeaveNote: "la compétition sera enregistrée",
    abandonEndNote: "la sauvegarde sera supprimée",
  },

  size: {
    kb: (amount) => `${amount}\u00a0ko`,
    mb: (amount) => `${amount}\u00a0Mo`,
  },

  nowPlaying: {
    training: (hillLabel) => `Entraînement\u00a0: ${hillLabel}`,
    challenge: (hillLabel: string) => `Défi du jour\u00a0: ${hillLabel}`,
  },

  challenge: {
    title: "Défi du jour",
    intro:
      "Un tremplin et le même vent pour tous. Le meilleur essai entre dans le tableau, et un essai compte seulement après l’envol.",
    today: "Aujourd’hui",
    dayHeading: (day: string, hillLabel: string) => `${day}\u00a0: ${hillLabel}`,
    calendar: "Calendrier",
    firstDay: "Premier",
    previousDay: "Précédent",
    nextDay: "Suivant",
    dayPast: "Cette journée est terminée. Tu peux consulter le tableau et regarder les sauts.",
    noAttempts: "Les essais d’aujourd’hui sont épuisés.",
    name: "Nom au tableau",
    nameMissing: "Pour sauter, il faut un nom pour le tableau.",
    badName: "Ce nom ne peut pas figurer dans le tableau\u00a0: il en faut un autre.",
    changeName: "Changer le nom",
    nameChanged: "Le nom dans le tableau est changé.",
    jump: "Sauter",
    asking: "Demande au serveur…",
    loading: "Chargement du tableau…",
    retry: "Réessayer",
    errors: {
      offline: "Pas de connexion au serveur. Le reste du jeu fonctionne sans réseau.",
      tooMany: "Trop de demandes en peu de temps\u00a0: tu pourras réessayer dans un instant.",

      failed: "Le serveur n’a pas répondu correctement. Tu pourras réessayer dans un instant.",
      otherRevision:
        "Cette version du jeu est plus ancienne que le défi. Le défi s’ouvrira après la mise à jour du jeu.",
      dayFull: "Le serveur n’accepte plus de nouveaux essais aujourd’hui.",
      dayOver: "Cette journée est terminée\u00a0: le nouveau tremplin est ci-dessous.",
    },
    tableName: "Tableau",
    placeName: (place: number, name: string) => `${place}. ${name}`,
    points: (points: string) => `${points}\u00a0pts`,
    empty: "Le tableau est encore vide.",
    watch: "Regarder",
    watchJump: (name: string) => `Regarder le saut\u00a0: ${name}`,
    keeps: (days: number) =>
      `Le serveur garde pendant ${dayCount(days)} après le jour du saut le nom, le saut avec son résultat, les heures de son début et de son envoi, et un code créé sur cet appareil. Tout le monde voit le nom et le résultat dans le tableau, avec trois caractères tirés du code si le nom se répète, et peut regarder le saut une fois la journée terminée. Pendant la journée, le serveur compte les essais utilisés avec ce code. Il ne demande ni e-mail ni mot de passe.`,
    forget: "Supprimer mes résultats",
    confirmForget: "Vraiment supprimer tes résultats\u00a0?",
    confirmForgetNote:
      "La suppression se fait quand tu choisis encore une fois «\u00a0Vraiment supprimer tes résultats\u00a0?\u00a0».",
    forgetting: "Suppression…",
    forgotten: "Les résultats sont supprimés. Les essais utilisés aujourd’hui restent utilisés.",
    forgetFailed: "Tous les résultats n’ont pas pu être supprimés\u00a0: tu peux réessayer.",
    yourJump: (result: string) => `Ton saut\u00a0: ${result}`,
    place: (place: number) => `Place au tableau\u00a0: ${place}.`,
    sending: "Envoi du saut…",
    waiting: {
      kept: (minutes: number) =>
        `Le saut attend d’être envoyé. Le serveur l’accepte pendant ${minuteCount(minutes)} à partir du début de l’essai.`,
    },
    resend: "Renvoyer",
    pendingFirst: "Le saut précédent doit d’abord arriver.",
    lapsed:
      "Le saut n’a pas commencé\u00a0: l’attente sur la barre a été si longue que le serveur ne l’accepterait plus. Aucun essai n’est utilisé.",
    dropped: {
      expired: (minutes: number) =>
        `Le saut n’a pas pu être enregistré\u00a0: plus de ${minuteCount(minutes)} se sont écoulées depuis le début de l’essai.`,
      alreadySent: "Cet essai a déjà un saut enregistré.",
      otherRevision:
        "Le saut n’a pas pu être enregistré\u00a0: il vient d’une autre version du jeu que le défi actuel.",
      badName: "Le saut n’a pas pu être enregistré\u00a0: ce nom ne peut pas figurer dans le tableau.",
      other: "Le serveur n’a pas accepté le saut.",
    },
    backToChallenge: "Retour au défi du jour",
    leave: {
      free: "Quitter avant l’envol ne coûte aucun essai.",
      used: "L’essai est utilisé\u00a0: en quittant, tu perds ce saut.",
      scored: "Le résultat du saut compte.",
    },
    todayButton: "Aujourd’hui",
    attemptOf: (number: number, all: number) => `essai ${number} sur ${all}`,
    bestJump: "Meilleur saut",
    attemptsTitle: "Essais",
    attemptColumn: "Essai",
    attemptBest: (number: number) => `${number} meil\u00adleur`,
    resultNote: (day: string, left: number) =>
      left === 0 ? `${day}, les essais du jour sont épuisés` : `${day}, essais restants : ${left}`,
    resultPlace: (place: number) => `${ordinal(place)} place`,
    copyResult: "Copier le résultat",
    resultCopied: "Le résultat est copié.",
    copyFailed: "Le résultat n’a pas pu être copié : tu peux réessayer.",
    offlineTitle: "Pas de connexion",
    offlineNote: "Le reste du jeu fonctionne sans réseau.",
    watchAfter: (minutes: number) =>
      `Les sauts de ce jour pourront être regardés ${minuteCount(minutes)} après la fin de la journée.`,
    tableOfDay: "Tableau de la journée",
    jumperColumn: "Sauteur",
    distanceColumn: "Longueur",
    replay: "Replay",
    keptData: "Tes données",
    beganOn: (day: string) => `Le défi a commencé le ${day} : il n’y a pas de jours précédents.`,
    tableCount: (count: number) =>
      `Tableau, ${count} ${plural(count, { one: "sauteur", many: "de sauteurs", other: "sauteurs" })}`,
    myPlace: "Ma place",
    fromTop: "Depuis le début",
  },

  replays: {
    title: "Replays",
    load: "Charger les replays",
    needsGame:
      "Les replays de DSJ2 de|man|dent les trem|plins de DSJ2, qui ap|pa|raî|tront après le char|ge|ment des fi|chiers DSJ2 sur l'é|cran «\u00a0Plus\u00a0».",
    notReplay: "Ce n'est pas un fi|chier de replay DSJ2 (.rpl).",
    damaged: "Le fi|chier de replay est en|dom|ma|gé~: la somme de con|trô|le ne cor|res|pond pas.",
    badValues: "Le replay con|tient des don|nées in|cor|rec|tes et ne peut pas être re|cons|ti|tué.",
    noHill: (hillNumber) => `Le Dsj.exe char|gé n'a pas le trem|plin n° ${hillNumber}, ce|lui de ce replay.`,
    groups: { record: "Records des tremplins", kept: "Gardés", recent: "Derniers sauts", loaded: "Chargés" },
    empty: "Rien ici pour l’instant",
    row: (distance, points, date, size) => `${distance} · ${points}\u00a0pts · ${date} · ${size}`,
    when: (day, time) => `${day}\u00a0${time}`,
    distance: (metres, fell) => (fell ? `${metres}\u00a0m (chute)` : `${metres}\u00a0m`),
    watch: "Regarder",
    keep: "Garder",
    remove: "Supprimer",
    removeOldest: "Supprimer les plus anciens",
    removeOldestCount: "Nombre de replays les plus anciens à supprimer (les records restent)",
    removed: (count) => `Re|plays sup|pri|més~: ${count}.`,
    keptFull:
      "La pla|ce pour les replays gar|dés (100) est plei|ne. Pour en gar|der de nou|veaux, il suf|fit d'en sup|pri|mer d'an|ciens.",
    loadedFull:
      "La pla|ce pour les replays char|gés (100) est plei|ne. Pour en char|ger de nou|veaux, il suf|fit d'en sup|pri|mer d'an|ciens.",
    alreadyKept: "Ce saut est déjà gardé.",
    keptDone: "Saut gar|dé.",
    cleanedAway: "Non gar|dé. La rè|gle de sup|pres|sion des replays des ré|gla|ges l'au|rait sup|pri|mé aus|si|tôt.",
    olderRemoved: (count) =>
      `La rè|gle de sup|pres|sion des replays des ré|gla|ges a sup|pri|mé des replays plus an|ciens~: ${count}.`,
    notReady: "Les replays sont encore en cours de chargement\u00a0; tu peux réessayer dans un instant.",
    select: (replay) => `Cocher\u00a0: ${replay}`,
    rowAction: (action, replay) => `${action}\u00a0: ${replay}`,
    foldedSelected: (count) => `Cochés\u00a0: ${count}`,
    selectAll: "Tout cocher",
    selectNone: "Tout décocher",
    exportSelected: "Exporter",
    exportTitle: "Replays du jeu Telemark",
    exported: {
      shared: "Fi|chier de replays par|ta|gé.",
      downloaded:
        "Le fi|chier de replays est prêt~: le na|vi|ga|teur va l'en|re|gis|trer ou de|man|der où l'en|re|gis|trer.",
      cancelled: "",
    },
    imported: (added, already) =>
      already === 0 ? `Re|plays char|gés~: ${added}.` : `Re|plays char|gés~: ${added}~; déjà gar|dés~: ${already}.`,
    importUnreadable: (count) => `Re|plays il|li|si|bles~: ${count}.`,
    importSkipped: (count) => `Fi|chiers igno|rés, car ce ne sont pas des replays~: ${count}.`,
    importUnplaceable: (count, reasons) => `Re|plays de DSJ2 non ajou|tés~: ${count}. ${reasons.join(" ")}`,
    importCleanedAway: (count) =>
      `Igno|rés, car la rè|gle de sup|pres|sion des replays des ré|gla|ges les au|rait sup|pri|més aus|si|tôt~: ${count}.`,
    importUntrue: (count) =>
      `Igno|rés, car ils ne cor|res|pon|dent pas au ré|sul|tat ins|crit dans le fi|chier~: ${count}.`,
    notReplayFile: "Ce n'est ni un fi|chier de replay DSJ2 (.rpl) ni un fi|chier de replays de ce jeu.",
    onlyForVisit:
      "Ce navigateur ne permet pas d'enregistrer durablement les replays\u00a0: ils disparaîtront à la fermeture de la page.",
    budgetFull:
      "Les replays oc|cu|pent déjà tou|te la pla|ce pré|vue. Pour en en|re|gis|trer de nou|veaux, il suf|fit d'en sup|pri|mer d'an|ciens.",
    notTrue:
      "Ce replay ne cor|res|pond pas à cet|te ver|sion du jeu ou il est en|dom|ma|gé, il est donc im|pos|si|ble de le re|gar|der.",
    hillMissing:
      "Le trem|plin de ce replay n'est pas dans le jeu~: les trem|plins de DSJ2 ap|pa|raî|tront après le char|ge|ment des fi|chiers DSJ2 sur l'é|cran «\u00a0Plus\u00a0».",
    hillRetired:
      "Ce saut a été fait sur une an|cien|ne for|me de ce trem|plin, que le jeu n'a plus, le replay ne peut donc pas être re|gar|dé. Tu peux le sup|pri|mer.",
    retiredHill: (hillLabel) => `${hillLabel} (ancienne forme)`,
    rplExport: "Exporter en .rpl",
    rplTitle: "Replay pour DSJ2",
    rplApproximate:
      "Dans DSJ2, ce saut don|ne|ra le même ré|sul|tat, mais les mou|ve|ments du sau|teur (par exem|ple après une chu|te) pour|ront être un peu dif|fé|rents.",
    rplCheckingMany: (done, all) => `Vé|ri|fi|ca|tion des sauts pour les fi|chiers DSJ2~: ${done} sur ${all}…`,
    rplExportedMany: (files, outcome, counts) =>
      [
        `${outcome === "shared" ? "Fi|chiers .rpl par|ta|gés" : "Fi|chiers .rpl prêts"}~: ${files}${files > 1 ? " (dans une ar|chi|ve .zip)" : ""}.${outcome === "shared" ? "" : " Le na|vi|ga|teur va les en|re|gis|trer ou de|man|der où les en|re|gis|trer."}`,
        counts.approximate > 0
          ? `Avec une pe|ti|te dif|fé|ren|ce dans les mou|ve|ments du sau|teur, pour le même ré|sul|tat~: ${counts.approximate}.`
          : "",
        counts.unfit > 0 ? `Im|pos|si|bles à en|re|gis|trer~: ${counts.unfit}.` : "",
        counts.ownHills > 0 ? `Igno|rés, car faits sur des trem|plins du jeu~: ${counts.ownHills}.` : "",
        "Tu pour|ras les ou|vrir dans DSJ2 quand ils se|ront dans le dos|sier du jeu.",
      ]
        .filter((part) => part !== "")
        .join(" "),
    rplNoneFit: (unfit, ownHills) =>
      [
        "Au|cun des sauts co|chés ne peut être en|re|gis|tré en .rpl.",
        unfit > 0 ? `Ne tien|nent pas dans un fi|chier DSJ2~: ${unfit}.` : "",
        ownHills > 0 ? `Faits sur des trem|plins du jeu, in|con|nus de DSJ2~: ${ownHills}.` : "",
      ]
        .filter((part) => part !== "")
        .join(" "),
    keepForGood: "Garder pour de bon",
    rplExported: {
      shared: "Fi|chier .rpl par|ta|gé. Tu pour|ras l'ou|vrir dans DSJ2 quand il sera dans le dos|sier du jeu.",
      downloaded:
        "Le fi|chier .rpl est prêt~: le na|vi|ga|teur va l'en|re|gis|trer ou de|man|der où l'en|re|gis|trer. Tu pour|ras l'ou|vrir dans DSJ2 quand il sera dans le dos|sier du jeu.",
      cancelled: "",
    },
    rplUnfit:
      "Ce saut ne peut pas être en|re|gis|tré en .rpl~: un fi|chier DSJ2 ne peut pas con|te|nir tous les ap|puis aux|quels le saut a ré|agi (par exem|ple une im|pul|sion avec le seul bou|ton droit ou avec deux ap|puis sé|pa|rés).",
    rplUnfitMotion:
      "Ce saut ne peut pas être en|re|gis|tré en .rpl. Un fi|chier DSJ2 con|tient en|vi|ron 15 s d'in|cli|nai|son (à la sou|ris, au doigt ou en pen|chant le té|lé|pho|ne), et elle a duré plus long|temps dans ce saut, par exem|ple après une chu|te.",
    rplUnfitDiffers: "Ce saut ne peut pas être en|re|gis|tré en .rpl~: le fi|chier DSJ2 re|joue|rait un au|tre saut.",
    emptyNote: "Le record du tremplin s’enregistre tout seul. Tu peux garder un autre saut après l’atterrissage.",
    tidy: "Ranger",
    deleteTitle: (count: number, records: boolean) =>
      `Supprimer ${replaysCounted(count)}${records ? (count === 1 ? " d'un record" : " de records") : ""} ?`,
    deleteNote: "Les replays de ces sauts vont disparaître. On ne pourra pas les récupérer.",
    toDelete: "À supprimer",
    leave: "Laisser",
    oldestSummary: (count: number) => `${replaysCounted(count)}, sans records`,
    noSpaceTitle: "Plus de place",
    noSpaceNote: (used: string, budget: string) =>
      `Les replays occupent ${used} sur ${budget}. Ce saut n’est pas enregistré. Supprime des replays plus anciens ou enregistre-les dans un fichier.`,
    dontSave: "Ne pas enregistrer",
    listTitle: "Liste",
  },

  gameFiles: {
    datOnly: "Dsj.dat chargé. Les tremplins sont dans Dsj.exe\u00a0: il suffit de choisir aussi ce fichier.",
    noExe: "Dsj.exe ne figure pas parmi les fichiers choisis.",
    loaded: (count) => `Tremplins chargés\u00a0: ${count}.`,
    loadedWithNames: (count) => `Tremplins chargés\u00a0: ${count}.`,
    loadedWithoutDat: (count) => `Tremplins chargés\u00a0: ${count}. Le Dsj.dat choisi n'a pas été utilisé.`,
    unreadable:
      "Impossible de lire les fichiers\u00a0: ce ne sont pas des fichiers DSJ2 version 2.10P, ou ils sont endommagés.",
  },

  hills: {
    title: "Choisir un tremplin d'entraînement",
    own: "Tremplins du jeu",
    original: "Tremplins de DSJ2",
    kPoint: (kPointM) => `K${kPointM}`,
    recordWord: "record",
    recordShort: "R.",
    watchRecord: "Replay",
    watchRecordLabel: (hillLabel) => `Replay du record\u00a0: ${hillLabel}`,
    choose: "Choisir un tremplin",
    columnHill: "Tremplin",
    kPointLabel: "Point K",
    noRecord: "Pas encore de record",
    recordReplay: "Replay du record",
    previous: "Précédente",
    next: "Suivante",
    pages: "Pages des tremplins",
    selected: "Tremplin choisi",
  },

  flags: {
    unknownCountry: "Pays inconnu",
    // oxfmt-ignore
    countryName: {
      AT: "Autriche", AU: "Australie", BE: "Belgique", BY: "Biélorussie", CA: "Canada", CH: "Suisse", CN: "Chine",
      CZ: "Tchéquie", DE: "Allemagne", DK: "Danemark", EE: "Estonie", ENG: "Angleterre", FI: "Finlande", FR: "France",
      GB: "Royaume-Uni", HU: "Hongrie", IE: "Irlande", IS: "Islande", IT: "Italie", JP: "Japon", KR: "Corée",
      KZ: "Kazakhstan", LT: "Lituanie", LV: "Lettonie", NL: "Pays-Bas", NO: "Norvège", PL: "Pologne", RU: "Russie",
      SE: "Suède", SI: "Slovénie", SK: "Slovaquie", UA: "Ukraine", US: "États-Unis",
    },
  },

  settings: {
    title: "Réglages",
    sections: {
      steering: "Commandes",
      picture: "Image",
      sound: "Son",
      results: "Résultats",
      replays: "Replays",
      game: "Jeu",
    },
    labels: {
      sensitivity: "Sensibilité",
      hints: "Aides",
      shortcuts: (keys: readonly string[]) => `Touches ${keys.join(", ")}`,
      soundSet: "Jeu",
      precision: "Précision du saut",
      points: "Points pour la distance",
      recent: "Sauts récents",
      maxAge: "Supprimer après",
      maxSize: "Limite d’espace",
      visits: "Compter les visites",
      daysUnit: "jours",
    },
    never: "jamais",
    language: "Langue",
    languageAuto: "celle du navigateur",
    languageFailed: "Cette langue n'a pas pu être téléchargée. En ligne, recharger la page devrait aider.",
    signFont: "Police des caractères",
    signFontName: { pixel: "en pixels", system: "celle de l'appareil" },
    leanTilt: "Inclinaison\u00a0: téléphone",
    leanFinger: "Inclinaison\u00a0: au doigt",
    touchAreaZones: "Tactile\u00a0: deux zones",
    touchAreaScreen: "Tactile\u00a0: tout l'écran",
    sensitivityGroup: "Sensibilité des commandes",
    sensitivityDown: "Moins sensible",
    sensitivityUp: "Plus sensible",
    replays: {
      recent: (count) =>
        count === 0 ? "Enregistrer les derniers sauts\u00a0: non" : `Enregistrer les derniers sauts\u00a0: ${count}`,
      recordsStay:
        "Les deux règles suppriment les replays gardés et chargés ainsi que les derniers sauts\u00a0; l'âge se compte à partir du jour du saut. Elles ne suppriment pas les records de tremplin.",
      sliderOn: "Curseur de replay\u00a0: oui",
      sliderOff: "Curseur de replay\u00a0: non",
      sliderNote: "Le curseur sous l'image du replay permet d'aller à n'importe quel moment.",
      ghostOn: "Fantôme du record\u00a0: oui",
      ghostOff: "Fantôme du record\u00a0: non",
      ghostNote:
        "À l'entraînement, un fantôme à demi transparent saute à côté de ton sauteur et refait le record du tremplin enregistré sur cet appareil.",
    },
    sensitivity: "Sensibilité\u00a0",
    scenery: "Moment de la journée",
    sceneryName: { varied: "variable", day: "jour", dusk: "crépuscule", night: "nuit" },
    weather: "Météo",
    weatherName: {
      varied: "variable",
      clear: "temps sec",
      snow: "neige",
      fog: "brouillard",
      snowFog: "neige et brouillard",
    },
    soundOn: "Son\u00a0: oui",
    soundOff: "Son\u00a0: non",
    soundSetName: { own: "nouveaux", original: "d'origine" },
    originalNeedsDat: (loadButton) =>
      `Les sons d'origine sont dans le fichier Dsj.dat, à charger sur l'écran «\u00a0Plus\u00a0» («\u00a0${loadButton}\u00a0»). Sans lui, ce sont les nouveaux qui jouent.`,
    originalDatIncomplete:
      "Le Dsj.dat chargé ne contient pas tous les sons d'origine. Sans eux, ce sont les nouveaux qui jouent.",
    ownVolumeGroup: "Volume des nouveaux sons",
    originalVolumeGroup: "Volume des sons d'origine",
    volumeDown: "Moins fort",
    volumeUp: "Plus fort",
    volume: (volume) => `Volume ${volume}\u00a0%`,
    volumeTest: "Tester le volume",
    originalImprovedOn: "Sons d'origine améliorés\u00a0: oui",
    originalImprovedOff: "Sons d'origine améliorés\u00a0: non",
    originalImprovedNote:
      "On entend le clignotement du feu vert à la barre de départ, et les chutes sont plus fortes et s'entendent dès le choc avec le sol. Le bruit de la glisse et du vol est plus net. Sans cette option, le jeu sonne comme DSJ2.",
    hintsOn: "Aides sur le tremplin\u00a0: oui",
    hintsOff: "Aides sur le tremplin\u00a0: non",
    shortcuts: (keys, on) =>
      `Touches ${keys.slice(0, -1).join(", ")} et ${keys.at(-1) ?? ""} pendant le saut\u00a0: ${on ? "oui" : "non"}`,
    fullscreenOn: "Plein écran\u00a0: oui",
    fullscreenOff: "Plein écran\u00a0: non",
    vibrationOn: "Vibrations\u00a0: oui",
    vibrationOff: "Vibrations\u00a0: non",
    distancePrecisionName: { cm: "0,01 m", half: "0,5 m, comme dans DSJ2" },
    halfMetresNote:
      "Exemple\u00a0: un saut de 100,37 m. Avec 0,01 m, la barre du saut et le tableau de la compétition affichent 100,37 m\u00a0; avec 0,5 m, ils affichent 100,0 m. Les records et la liste des replays donnent toujours les centimètres.",
    pointsRuleName: { centimetre: "au centimètre", dsj2: "au demi-mètre, comme DSJ2" },
    pointsRuleNote:
      "Exemple\u00a0: un saut de 100,37 m sur un tremplin K90. Au centimètre, la distance vaut 80,74 points\u00a0; au demi-mètre, comme dans DSJ2, elle vaut 80,0 points. Une compétition en cours garde le calcul avec lequel elle a commencé.",
    countVisitsOn: "Compter mes visites\u00a0: oui",
    countVisitsOff: "Compter mes visites\u00a0: non",
    countVisitsNote:
      "Le changement agit au prochain chargement du jeu. Détails\u00a0: «\u00a0Confidentialité\u00a0» sur l'écran «\u00a0Plus\u00a0».",
    reportsOn: "Envoyer les rapports d'erreur\u00a0: oui",
    reportsOff: "Envoyer les rapports d'erreur\u00a0: non",
    reportsNote:
      "Si c'est oui, le jeu envoie à Sentry de courts rapports sur les erreurs. Le changement agit tout de suite. Détails\u00a0: «\u00a0Confidentialité\u00a0» sur l'écran «\u00a0Plus\u00a0».",
    tiltRefused: "Accès au capteur de mouvement refusé\u00a0: tu inclines le sauteur au doigt.",
    browserFullscreen: "Ce plein écran vient du navigateur. Tu peux le quitter avec la touche F11.",
  },

  outfit: {
    title: "Tenue",
    colourOf: (part: string) => `Couleur: ${part}`,
    savedNote: "La modification est enregistrée tout de suite.",
    part: { pants: "Pantalon", sleeves: "Manches", gloves: "Gants", helmet: "Casque", skis: "Skis" },
    swatch: [
      "noir",
      "gris",
      "olive",
      "orange",
      "brun",
      "rouge",
      "cramoisi",
      "pourpre",
      "violet",
      "bleu",
      "turquoise",
      "vert",
    ],
    preview: "Aperçu du sauteur dans la tenue choisie",
  },

  consent: {
    label: "Tes choix sur les données",
    summary: "Chacune de ces choses n'arrive qu'après ton oui. Avec un non, le jeu fonctionne pareil.",
    underAge: "Si tu as moins de 16 ans, c'est un parent ou ton tuteur qui décide.",
    details: "Ce qui est envoyé, à qui et pour combien de temps",
    reports: {
      question: "Envoyer les rapports d'erreur\u00a0?",
      summary:
        "Quand quelque chose casse, l'entreprise Sentry reçoit une courte description de l'erreur, sans sauvegardes, noms ni fichiers.",
    },
    visits: {
      question: "Compter tes visites\u00a0?",
      summary:
        "Un script de Cloudflare envoie l'adresse de la page, les temps de chargement et les noms du navigateur et du système. On voit ainsi combien de personnes jouent.",
    },
    yes: "Oui",
    no: "Non",
  },

  about: {
    title: "À propos du jeu",
    sections: [
      {
        title: "Qu'est-ce que Telemark",
        text: "Telemark est un jeu de saut à ski dans le navigateur. La physique du saut reproduit fidèlement Deluxe Ski Jump~2 (version 2.10P pour DOS, 2001)~: elle vient de l'analyse du jeu d'origine et elle est comparée avec lui image par image. Les graphismes, l'interface et le son sont nouveaux, dans l'esprit de l'original.",
      },
      {
        title: "Remerciements",
        text: "Ce jeu n'existerait pas sans Deluxe Ski Jump. Jussi Koskela a créé un jeu où quelques gestes de souris suffisent pour sentir le vol, et où chaque mètre se gagne. Toute une génération de joueurs a grandi sur ses tremplins, notamment en Pologne. Merci.",
      },
      {
        title: "Deluxe Ski Jump 2",
        text: "Jeu~: Jussi Koskela (Mediamond). Photos~: Kalevi Koskela. Traduction polonaise de la version 2.10P~: Piotr «~V-\u2060car~» Wikarek.",
      },
      {
        title: "Telemark",
        text: "Maciej Budzyński. Code sous licence GPL-3.0-or-later~; polices Silkscreen et Fusion Pixel sous licence SIL Open Font License 1.1.",
      },
      {
        title: "Projet indépendant",
        text: "Telemark est un projet indépendant, sans lien avec les auteurs ou les éditeurs de Deluxe Ski Jump. Les fichiers DSJ2 ne font pas partie de Telemark~: le jeu lit les tremplins de DSJ2 dans la copie du joueur.",
      },
    ],
    privacy: {
      title: "Confidentialité",
      paragraphs: [
        "Maciej Budzyński est responsable des données décrites ici (responsable du traitement). Pour toute question ou demande, écris à visvaya@disroot.org.",
        "Les réglages, les records, les replays et les fichiers DSJ2 restent dans le navigateur et ne sont envoyés nulle part. Tes réponses sur les rapports d'erreur et le comptage des visites y sont aussi gardées, avec la date et la version de ce texte.",
        "Les rapports d'erreur et le comptage des visites n'existent que dans le jeu publié en ligne, et seulement après que tu as dit oui à chacun d'eux. Leur base légale est ce consentement (article 6, paragraphe 1, point a, du RGPD). Tu n'es pas obligé de le donner\u00a0: sans lui, le jeu fonctionne pareil. Si tu as moins de 16 ans, c'est un parent ou ton tuteur qui décide.",
        "Un rapport d'erreur aide à trouver et corriger une erreur. Il contient l'erreur et l'endroit du code où elle s'est produite, la version du jeu, le nom et la version du navigateur et du système, l'écran qui était ouvert et l'heure. Il ne contient ni sauvegardes, ni réglages, ni noms, ni replays, ni fichiers, aucun cookie et aucune trace de ce que tu fais. Le jeu n'y met aucune adresse IP et demande à Sentry de ne pas la prendre de la connexion\u00a0; mais comme tout serveur, Sentry voit de quelle adresse vient un rapport.",
        "Les rapports vont à Sentry\u00a0: Functional Software, Inc., 45 Fremont Street, San Francisco, États-Unis, qui les traite pour le compte du responsable. Ils sont conservés dans l'Union européenne (Francfort, Allemagne) pendant 30 jours. Sentry et ses sous-traitants peuvent aussi les traiter aux États-Unis\u00a0; ils s'appuient alors sur le cadre de protection des données UE-États-Unis et, quand il ne s'applique pas, sur les clauses contractuelles types de la Commission européenne. L'accord de traitement des données\u00a0: https://sentry.io/legal/dpa/",
        "Les visites sont comptées avec Cloudflare Web Analytics, pour voir combien de personnes jouent. À chaque chargement du jeu, un script de Cloudflare lit dans le navigateur l'adresse de la page et de la page d'où tu viens (sans ce qui suit un point d'interrogation), les temps de chargement ainsi que le nom et la version du navigateur et du système, puis les envoie à Cloudflare, Inc. aux États-Unis\u00a0; Cloudflare déduit le pays de l'adresse IP. Le script n'enregistre rien sur l'appareil, et Cloudflare déclare ne pas suivre les visiteurs d'un site à l'autre. Les données complètes sont conservées 7 jours et un échantillon jusqu'à six mois. Cloudflare peut les traiter hors de l'Espace économique européen, sur la base du cadre de protection des données ou des clauses contractuelles types\u00a0: https://www.cloudflare.com/cloudflare-customer-dpa/",
        "Tu peux retirer un oui à tout moment dans les réglages. Les rapports s'arrêtent aussitôt, le comptage au prochain chargement du jeu\u00a0; ce qui a été envoyé avant reste licite. Tu peux demander l'accès à tes données, leur rectification ou leur effacement, la limitation de leur traitement ou une copie à emporter ailleurs. Un rapport ne nomme personne\u00a0: pour retrouver le tien, indique à peu près quand l'erreur s'est produite et laquelle c'était. Tu peux déposer une réclamation auprès du président de l'office polonais de protection des données personnelles\u00a0: Prezes Urzędu Ochrony Danych Osobowych, ul. Stanisława Moniuszki 1A, 00-014 Warszawa (uodo.gov.pl). Aucune décision te concernant n'est prise automatiquement et il n'y a aucun profilage.",
        "Un salon garde sur le serveur ton nom, tes sauts avec leurs résultats et les empreintes d’un code créé sur l’appareil et de l’adresse réseau. Il garde aussi les personnes bannies ou réduites au silence. Tout est supprimé quand le salon se termine, au plus tard environ 30 minutes après la dernière activité dans le salon. Tout le monde dans le salon voit les noms, les résultats et la discussion. La liste des salons montre à tout le monde le nom d’un salon, son meneur, le tremplin et le nombre de joueurs\u00a0; un salon caché n’y figure pas. La discussion n’est pas enregistrée\u00a0: elle reste seulement dans la mémoire du serveur tant que le salon dure. Quand tu signales un message, ton propre programme de messagerie s’ouvre et tu envoies le courriel toi-même. L’adresse réseau sert à limiter le nombre de demandes et à empêcher les joueurs bannis d’entrer. L’adresse elle-même n’est pas conservée, et son empreinte pour la limite quotidienne est supprimée après la fin du jour (UTC).",
        "Le défi du jour garde sur son serveur le nom au tableau, le saut avec son résultat, les heures de son début et de son envoi, et un code créé sur l’appareil pendant 30 jours après le jour du saut\u00a0; «\u00a0Supprimer mes résultats\u00a0» sur l’écran du défi les efface plus tôt. Tout le monde voit le nom et le résultat dans le tableau, avec trois caractères tirés du code si le nom se répète, et peut regarder le saut une fois la journée terminée. Pendant la journée, le serveur compte les essais utilisés avec ce code. L’adresse réseau sert seulement à limiter le nombre de demandes et n’est pas conservée. Le serveur ne demande ni e-mail ni mot de passe.",
      ],
    },
  },

  install: {
    title: "Le jeu en application",
    intro: "Telemark peut être ajouté à l'écran d'accueil du téléphone ou installé sur l'ordinateur.",
    steps: [
      {
        title: "iPhone et iPad",
        text: "Ouvre le jeu dans Safari, touche le bouton Partager (un carré avec une flèche vers le haut), choisis «\u00a0Sur l'écran d'accueil\u00a0» et confirme avec «\u00a0Ajouter\u00a0».",
      },
      {
        title: "Android",
        text: "Ouvre le menu de Chrome (trois points) et choisis «\u00a0Ajouter à l'écran d'accueil\u00a0» ou «\u00a0Installer l'application\u00a0».",
      },
      {
        title: "Ordinateur\u00a0: Chrome",
        text: "Clique sur l'icône d'installation dans la barre d'adresse, ou ouvre le menu du navigateur, choisis «\u00a0Caster, enregistrer et partager\u00a0», puis «\u00a0Installer la page en tant qu'application…\u00a0».",
      },
      {
        title: "Ordinateur\u00a0: Edge",
        text: "Ouvre «\u00a0Paramètres et plus\u00a0», choisis «\u00a0Autres outils\u00a0», puis «\u00a0Applications\u00a0» et «\u00a0Installer ce site en tant qu'application\u00a0».",
      },
      {
        title: "Ordinateur\u00a0: Brave",
        text: "Clique sur l'icône d'installation dans la barre d'adresse.",
      },
      {
        title:
          "Ordinateur\u00a0: Firefox (Windows\u00a0: à partir de la version 143, version du Microsoft Store à partir de la 150)",
        text: "Clique sur l'icône des applications web dans la barre d'adresse et ajoute le jeu à la barre des tâches.",
      },
      {
        title: "Ordinateur\u00a0: Safari (Mac, à partir de macOS 14)",
        text: "Choisis le menu «\u00a0Fichier\u00a0», puis «\u00a0Ajouter au Dock\u00a0».",
      },
      {
        title: "Ordinateur\u00a0: autres navigateurs",
        text: "Tous les navigateurs sur ordinateur n'installent pas les sites\u00a0: Opera, par exemple, ne le permet pas. Le jeu fonctionne aussi dans un onglet ordinaire, sans installation.",
      },
      {
        title: "Après l'installation",
        text: "Le jeu se lance depuis sa propre icône, sans barre d'adresse, et fonctionne sans internet. La première fois, il a besoin d'une connexion pour se télécharger en entier.",
      },
    ],
    storageTitle: "Espace sur l'appareil",
    storageUsed: (size) =>
      `Le jeu, avec les records, les replays et les fichiers chargés, occupe maintenant environ ${size} (d'après le navigateur).`,
    storageUnknown: "Ce navigateur n'indique pas la place occupée par le jeu.",
    storageChecking: "Vérification…",
    removalTitle: "Suppression du jeu",
    removal: [
      {
        title: "iPhone et iPad",
        text: "Maintiens le doigt sur l'icône du jeu sur l'écran d'accueil et supprime-le.",
      },
      {
        title: "Android",
        text: "Maintiens le doigt sur l'icône du jeu et désinstalle-le.",
      },
      {
        title: "Ordinateur\u00a0: Chrome",
        text: "Ouvre le menu dans la fenêtre du jeu, choisis «\u00a0Désinstaller Telemark\u00a0», puis «\u00a0Supprimer\u00a0».",
      },
      {
        title: "Ordinateur\u00a0: Edge",
        text: "Ouvre l'adresse edge://apps, choisis «\u00a0Détails\u00a0» à côté du jeu, puis «\u00a0Désinstaller\u00a0».",
      },
      {
        title: "Ordinateur\u00a0: Brave",
        text: "Ouvre le menu dans la fenêtre du jeu et désinstalle l'application, ou ouvre l'adresse brave://apps et désinstalle le jeu depuis là.",
      },
      {
        title: "Ordinateur\u00a0: Firefox",
        text: "Dans la dernière fenêtre ouverte du jeu, clique sur l'icône des applications web dans la barre d'adresse\u00a0: le jeu revient dans un onglet ordinaire de Firefox et quitte la barre des tâches.",
      },
      {
        title: "Ordinateur\u00a0: Mac",
        text: "Supprime Telemark du dossier Applications de ton dossier de départ (dans le Finder\u00a0: «\u00a0Aller\u00a0», «\u00a0Départ\u00a0»).",
      },
      {
        title: "Records et replays",
        text: "Après la suppression de l'application, les records, les replays et les fichiers DSJ2 chargés peuvent rester. Ils disparaissent quand tu supprimes les données de ce site dans les réglages du navigateur.",
      },
    ],
  },

  howTo: {
    title: "Comment sauter",
    try: "Essayer",
    steering: "Commandes",
    steeringName: {
      mouse: "souris et clavier",
      touch: "zones G et D",
      screen: "tout l'écran",
      tilt: "en penchant le téléphone",
    },
    stepTitles: ["Départ", "Impulsion", "Vol", "Télémark", "Réception sur les deux pieds", "Saut suivant", "Menu"],
    steps: {
      mouse: mouseSteps(true),
      touch: [
        "Quand le vent te convient, tu touches la zone G et le sauteur s'élance. Tu as 16 secondes pour partir.",
        "Juste avant le bout de la table, tu touches les zones G et D en même temps et tu lèves les doigts après l'impulsion. Une seule zone donne une impulsion plus faible.",
        "Tu fais glisser le doigt vers le haut et le bas dans la zone G, et le sauteur s'incline. Le doigt peut y rester pendant tout le vol\u00a0; tu peux aussi le lever et le reposer.",
        `${TELEMARK} Juste avant de toucher le sol, tu touches la zone D, de préférence environ 0,4 seconde avant la réception. Un second toucher de D tout de suite après le premier donne un télémark serré\u00a0; plus l'intervalle est long, plus le télémark est large.`,
        "Si tu touches les zones G et D en même temps, le sauteur se réceptionne sur les deux pieds. C'est plus sûr après un très long saut, mais les notes de style sont plus basses.",
        "Quand les notes apparaissent, tu touches la zone G pour passer au saut suivant.",
        "Le bouton pause dans le coin de l'écran ouvre le menu avec les réglages et cette aide\u00a0; le jeu s'arrête alors.",
      ],
      tilt: [
        "Quand le vent te convient, tu touches l'écran et le sauteur s'élance. Tu as 16 secondes pour partir.",
        "Juste avant le bout de la table, tu touches l'écran avec les deux pouces en même temps et tu les lèves après l'impulsion. Un seul pouce donne une impulsion plus faible.",
        "Tu fais basculer le téléphone vers toi ou loin de toi, et le sauteur s'incline d'autant. Si le téléphone ne bouge plus, le sauteur garde cette inclinaison.",
        `${TELEMARK} Juste avant de toucher le sol, tu touches l'écran avec un pouce, de préférence environ 0,4 seconde avant la réception. L'autre pouce posé tout de suite après le premier donne un télémark serré\u00a0; plus l'intervalle est long, plus le télémark est large.`,
        "Si tu poses les deux pouces en même temps, le sauteur se réceptionne sur les deux pieds. C'est plus sûr après un très long saut, mais les notes de style sont plus basses.",
        "Quand les notes apparaissent, tu touches l'écran pour passer au saut suivant.",
        "Le bouton pause dans le coin de l'écran ouvre le menu avec les réglages et cette aide\u00a0; le jeu s'arrête alors.",
      ],
    },
    mouseWithoutLetters: mouseSteps(false),
    wholeScreen: {
      flight:
        "Tu fais glisser un pouce vers le haut et le bas n'importe où sur l'écran, et le sauteur s'incline. Le pouce peut y rester pendant tout le vol\u00a0; tu peux aussi le lever et le reposer. Un pouce seul ne fait qu'incliner le sauteur en vol.",
      telemark: `${TELEMARK} Tu gardes un pouce sur l'écran et, juste avant de toucher le sol, tu touches l'écran avec l'autre pouce, de préférence environ 0,4 seconde avant la réception. Un second toucher de ce pouce tout de suite après le premier donne un télémark serré\u00a0; plus l'intervalle est long, plus le télémark est large.`,
    },
    competition: [
      {
        title: "Concours",
        text: "Deux manches. Dans la seconde, l'ordre de départ est l'inverse du classement de la première\u00a0: le premier du classement saute en dernier.",
      },
      {
        title: "Coupe du monde",
        text: "Plusieurs concours sur les tremplins cochés. La place dans un concours donne des points de Coupe\u00a0: 100, 80, 60, 50, 45, 40 et ainsi de suite, jusqu'à 15 points pour la 16e place. Au premier concours, l'ordre de départ est tiré au sort\u00a0; ensuite, c'est l'inverse du classement de la Coupe\u00a0: le leader part en dernier et saute avec un dossard jaune.",
      },
      {
        title: "Coupe par équipes",
        text: "Plusieurs concours par équipes sur les tremplins cochés. La place d'une équipe donne des points de Coupe\u00a0: 200, 160, 120 et 100. Sur le premier tremplin, l'ordre des équipes est tiré au sort\u00a0; sur les suivants, c'est l'inverse du classement de la Coupe, et les sauteurs de l'équipe en tête portent un dossard jaune.",
      },
      {
        title: "Équipes",
        text: "Dans une compétition par équipes, chacune des quatre équipes peut recevoir un nom, ses quatre sauteurs aussi, et des couleurs\u00a0: chacune des cinq parties de la tenue parmi douze teintes, avec un aperçu du sauteur. Un nom compte au plus 16 caractères que le jeu sait dessiner\u00a0; les autres sont ignorés, et un nom vide reprend le nom par défaut. Une compétition commencée garde les noms et les couleurs du moment du départ\u00a0; l'équipe d'un joueur sans couleurs à elle saute avec la tenue du joueur.",
      },
      {
        title: "Égalité de points en Coupe",
        text: "Le sauteur ou l'équipe qui a le plus de victoires est devant, puis celui qui a le plus de deuxièmes places et ainsi de suite\u00a0; en cas d'égalité parfaite, le tirage au sort décide, comme dans les règles de la FIS. Pendant la Coupe, les ex æquo partagent la place\u00a0; au classement final, chacun a la sienne.",
      },
      {
        title: "Réception des adversaires",
        text: "Dans les réglages de la compétition\u00a0: avec «\u00a0comme dans DSJ2\u00a0», les adversaires préparent leur réception tôt, comme dans l'original, et chutent donc plus souvent. Avec «\u00a0améliorée\u00a0», ils se réceptionnent plus tard, comme un bon joueur\u00a0: ils chutent moins et sautent un peu plus loin.",
      },
    ],
  },

  offline: {
    readiness: {
      preparing: "Je prépare le jeu pour fonctionner sans internet.",
      ready: "Prêt à jouer sans internet.",
      unavailable: "Le jeu sans internet n'est pas encore prêt.",
    },
    cause: {
      "registration-refused":
        "Le navigateur n'a pas permis d'enregistrer le jeu (fenêtre privée ou réglage du navigateur, peut-être).",
      "install-failed":
        "Impossible d'enregistrer les fichiers du jeu. La connexion ou la place sur le disque manque peut-être.",
      "no-answer": "Le navigateur n'a pas dit à temps si le jeu est enregistré.",
      incomplete:
        "Une partie des fichiers du jeu manque dans la mémoire du navigateur (la place sur le disque manque peut-être, ou les données du site ont été effacées).",
    },
    retry: {
      button: "Réessayer",
      checking: "Vérification…",
      ready: "C'est réussi.",
      unavailable: "Toujours pas prêt.",
    },
    reinstall: {
      button: "Réinstaller le jeu",
      explanation: "La page se rechargera. La sauvegarde, les records, les replays et les fichiers DSJ2 resteront.",
      reinstalling: "Je réinstalle le jeu…",
      failed: "Impossible de réinstaller le jeu\u00a0: tu peux essayer à nouveau.",
    },
    detail: (detail) => `Détails\u00a0: ${detail}`,
    updateWaiting: (version) =>
      `${version === null ? "Une nou|vel|le ver|sion du jeu est là." : `Une nou|vel|le ver|sion du jeu est là~: ${version}.`} Elle s'ins|tal|le|ra quand tu au|ras fer|mé com|plè|te|ment le jeu (tou|tes les fe|nê|tres, et sur té|lé|pho|ne aus|si l'ap|pli|ca|tion dans le sé|lec|teur d'ap|pli|ca|tions) puis que tu l'au|ras re|lan|cé.`,
    updateFound: (version) =>
      version === null
        ? "Une nou|vel|le ver|sion du jeu est là."
        : `Une nou|vel|le ver|sion du jeu est là~: ${version}.`,
    slowWay: "Tu peux aus|si fer|mer tou|tes les fe|nê|tres du jeu et le re|lan|cer.",
    updatedElsewhere:
      "Le jeu a été mis à jour dans une au|tre fe|nê|tre~: ici, la nou|vel|le ver|sion arrivera après le re|char|ge|ment.",
    reload: "Recharger",
    installNow: "Installer maintenant",
    installing: "Ins|tal|la|tion…",
    installFailed: "L'ins|tal|la|tion a échoué~: tu peux es|sayer à nou|veau.",
    check: {
      normalLabel: (version: string) => `Rechercher une mise à jour : version ${version}`,
      currentText: (version: string) => `${version}, à jour`,
      currentLabel: (version: string) => `Vérifier à nouveau : la version ${version} est la dernière`,
      waitingText: (version: string | null) => (version === null ? "nouvelle version" : `nouvelle ${version}`),
      waitingLabel: (version: string | null) =>
        version === null
          ? "Ouvrir : une nouvelle version du jeu est disponible"
          : `Ouvrir : la nouvelle version ${version} est disponible`,
      checking: "Vérification…",
      found: "Une nouvelle version du jeu est là. Je la télécharge.",
      downloadFailed: "Impossible de télécharger la nouvelle version : tu peux essayer plus tard.",
      saving: "Le jeu est encore en cours d'enregistrement.",
      unreachable: "Pas de connexion : vérification impossible pour le moment.",
      unsaved: "Le jeu n'est pas encore enregistré : d'abord « Réessayer ».",
      unavailable: "Ce navigateur ne permet pas de vérifier.",
    },
    updateDialog: {
      title: "Nouvelle version",
      body: (current: string) =>
        `Tu as ${current}. Le jeu va se recharger. Les sauvegardes, les records et les replays seront conservés.`,
      installButton: "Mettre à jour",
      whatsNew: "Nouveautés",
      later: "Plus tard",
      close: "Fermer",
    },
  },

  jumpScreen: {
    pause: "Pause et réglages",
    pauseTitle: "Pause",
    menuName: "Menu du saut",
    pauseKey: "esc: pause",
    pauseKeyName: "esc: pause, pause et réglages",
    canvas: (hillLabel, controls, contest = false, letters = true) => {
      const next = contest ? "suite" : "encore une fois";
      const how = {
        mouse: `Bouton gauche de la souris${letters ? " ou Z" : ""}\u00a0: départ\u00a0; les deux boutons${letters ? " ou Z et X" : ""}\u00a0: impulsion\u00a0; souris ou flèches\u00a0: inclinaison\u00a0; un bouton juste avant le sol\u00a0: télémark\u00a0; vite l'autre bouton\u00a0: télémark serré\u00a0; les deux à la fois\u00a0: réception sur les deux pieds\u00a0; après le saut, bouton gauche${contest || !letters ? "" : " ou R"}\u00a0: ${next}${letters ? "\u00a0; P\u00a0: replay\u00a0; S\u00a0: garder le saut" : ""}\u00a0; pendant le replay, Espace ou un clic\u00a0: pause\u00a0; Esc\u00a0: menu avec les réglages et l'aide.`,
        touch: `Zone G\u00a0: départ et inclinaison en faisant glisser le doigt\u00a0; zones G et D à la fois\u00a0: impulsion\u00a0; zone D juste avant le sol\u00a0: télémark\u00a0; vite D encore\u00a0: télémark serré\u00a0; zones G et D à la fois\u00a0: réception sur les deux pieds\u00a0; après le saut, zone G\u00a0: ${next}\u00a0; pendant le replay, toucher l'image\u00a0: pause\u00a0; bouton pause\u00a0: menu avec les réglages et l'aide.`,
        screen: `Toucher l'écran\u00a0: départ\u00a0; deux pouces à la fois\u00a0: impulsion\u00a0; glisser un pouce\u00a0: inclinaison\u00a0; un pouce sur l'écran et l'autre juste avant le sol\u00a0: télémark\u00a0; vite un second toucher\u00a0: télémark serré\u00a0; deux pouces à la fois\u00a0: réception sur les deux pieds\u00a0; après le saut, toucher l'écran\u00a0: ${next}\u00a0; pendant le replay, toucher l'image\u00a0: pause\u00a0; bouton pause\u00a0: menu avec les réglages et l'aide.`,
        tilt: `Toucher l'écran\u00a0: départ\u00a0; deux pouces à la fois\u00a0: impulsion\u00a0; pencher le téléphone\u00a0: inclinaison\u00a0; un pouce juste avant le sol\u00a0: télémark\u00a0; vite l'autre pouce\u00a0: télémark serré\u00a0; deux pouces à la fois\u00a0: réception sur les deux pieds\u00a0; après le saut, toucher l'écran\u00a0: ${next}\u00a0; pendant le replay, toucher l'image\u00a0: pause\u00a0; bouton pause\u00a0: menu avec les réglages et l'aide.`,
      };
      return `Saut sur le tremplin ${hillLabel}. ${how[controls]}`;
    },
    resume: "Revenir au jeu",
    continue: "Continuer",
    held: (touch) => `Pause. ${touch ? "Touche l'écran" : "Clique"} pour continuer.`,
    resumeKey: " (Esc)",
    again: "Encore",
    againKey: " (R)",
    watchKey: " (P)",
    keepKey: " (S)",
    changeHill: "Changer de tremplin",
    scenery: "Décor",
    exit: "Menu principal",
    replay: {
      watch: "Revoir le dernier saut",
      speed: (speed) => `Vitesse\u00a0: ${speed}`,
      fromStart: "Depuis le début",
      end: "Revenir aux sauts",
      resume: "Revenir au replay",
      other: "Revenir aux replays",
      jumpHere: "Sauter sur ce tremplin",
      keepLast: "Garder le dernier saut",
      notYet: "Tu pourras revoir et garder le saut quand le sauteur s'arrêtera dans la zone de dégagement.",
      position: "Moment du replay",
      positionValue: (now, total) => `${now} s sur ${total} s`,
      positionAt: (seconds) => `${seconds} s`,
      keptLast: "Le dernier saut est gardé sur l'écran «\u00a0Replays\u00a0».",
      alreadyKept: "Ce saut est déjà gardé.",
    },
    tiltQuestion:
      "Incliner le sauteur en penchant le téléphone\u00a0? Le navigateur demandera l'accès au capteur de mouvement.",
    tiltYes: "Oui, en penchant",
    tiltNo: "Non, au doigt",
    tiltNoSensor: "Le téléphone ne donne pas l'inclinaison\u00a0: cette fois, tu inclines au doigt.",
    turnLandscape: "En tournant le téléphone à l'horizontale, tu auras plus de place pour le saut.",
    padKey: { left: "G", right: "D" },
    padName: (label, shown) => `${label}. ${shown.join(", ")}`,
    leftPadHints: ["Incliner", "glisser le doigt"],
    rightPadHints: ["Atterrir", "1 : télémark, 2 boutons : 2 pieds"],
    gatePadHint: "après l’impulsion",
    startPad: "Départ",
    leftPadTilt:
      "Moitié gauche de l'écran\u00a0: le premier pouce posé est le bouton gauche, le second le bouton droit",
    leftPad: "Bouton gauche\u00a0: départ et impulsion\u00a0; en vol, glisser verticalement incline le sauteur",
    rightPadTilt:
      "Moitié droite de l'écran\u00a0: le premier pouce posé est le bouton gauche, le second le bouton droit",
    rightPad:
      "Bouton droit\u00a0: impulsion avec le gauche\u00a0; en vol, télémark, et avec le gauche, réception sur les deux pieds",
    resumeJump: "Retour au saut",
  },

  announcement: {
    jumpStarted: "Saut commencé.",
    replayStarted: "Replay du saut. Clic ou toucher sur l'image\u00a0: pause, Esc\u00a0: menu.",
    replayOver: {
      own: "Fin du replay. Clic ou toucher sur l'image\u00a0: nouveau saut.",
      original: "Fin du replay. Clic ou toucher sur l'image\u00a0: menu.",
    },
    replayReady: {
      mouse: "Tu peux revoir le saut avec la touche P et le garder avec la touche S.",
      touch: "Tu peux revoir et garder le saut depuis le menu.",
      tilt: "Tu peux revoir et garder le saut depuis le menu.",
    },
    nextJump: {
      mouse: "Bouton gauche ou R\u00a0: encore une fois.",
      mouseWithoutLetters: "Bouton gauche\u00a0: encore une fois.",
      touch: "Zone G\u00a0: encore une fois.",
      tilt: "Toucher l'écran\u00a0: encore une fois.",
    },
    contestNext: {
      mouse: "Bouton gauche\u00a0: suite.",
      touch: "Zone G\u00a0: suite.",
      tilt: "Toucher l'écran\u00a0: suite.",
    },
    contestOver: "Clic ou toucher sur l'image\u00a0: suite.",
    record: "Nouveau record sur cet appareil.",
    disqualified: (reason) => `Disqualification\u00a0: ${reason}`,
    distance: (distance) => `${distance} mètres`,
    landing: (distance) => `Réception\u00a0: ${distance}`,
    fall: (distance) => `Chute\u00a0: ${distance}`,
    notes: (notes) => `Notes\u00a0: ${notes}.`,
    points: (points) => `Résultat\u00a0: ${points} points.`,
  },

  hud: {
    playerName: "JOUEUR 1",
    newRecord: "NOUVEAU RECORD SUR CET APPAREIL !",
    recordOld: (distance, author) =>
      author !== undefined && author !== "" ? `ANCIEN : ${distance}\u00a0m, ${author}` : `ANCIEN : ${distance}\u00a0m`,
    recordSave: {
      saving: "ENREGISTREMENT...",
      saved: "ENREGISTRÉ",
      visit: "PERDU À LA FERMETURE DE LA PAGE",
      failed: "ÉCHEC DE L'ENREGISTREMENT",
    },
    startIn: (seconds) => `Départ : ${seconds} s`,
    neededToLead: (points, distance) => `POUR MENER : ${points} ｐｔ (= ${distance} ｍ)`,
    contestFirst: (distance, points) => `Saut 1 : ${distance}, ${points}`,
    contestSum: (points) => `Total ${points} pts`,
    contestPlace: (place, jumps) => `${place}e place après ${jumps} ${jumps === 1 ? "saut" : "sauts"}`,
    contestTotal: (points, place) => `${points} (${place})`,
    disqualified: (reason) => `DISQ. ${reason}`,
    distance: (distance) => `${distance}\u2009ｍ`,
    speed: (speed) => `${speed}\u2009ｋｍ／ｈ`,
    points: (points) => `${points}\u2009ｐｔ`,
    replay: (speed) => `REPLAY ${speed}`,
    replayPaused: (speed) => `REPLAY ${speed} : PAUSE`,
    phase: {
      crash: "CHUTE",
      gate: "BARRE",
      inrun: "ÉLAN",
      takeoff: "IMPULSION",
      flight: "VOL",
      landing: "RÉCEPTION",
      outrun: "DÉGAGEMENT",
    },
    prompts: {
      mouse: {
        replay: "CLIC : PAUSE   ESC : MENU",
        replayMenu: "CLIC : MENU",
        nextJump: "CLIC : ENCORE UNE FOIS   ESC : MENU",
        onward: "CLIC : SUITE   ESC : MENU",
        start: "BOUTON GAUCHE : DÉPART",
        takeoff: "LES DEUX BOUTONS AU BOUT DE LA TABLE",
        lean: "SOURIS : INCLINAISON",
        telemark: "BOUTON JUSTE AVANT LE SOL : TÉLÉMARK",
        width: "VITE L'AUTRE BOUTON : TÉLÉMARK SERRÉ",
        twoFeet: "LES DEUX : SUR LES DEUX PIEDS",
      },
      touch: {
        replay: "TOUCHE L'IMAGE : PAUSE",
        replayMenu: "TOUCHE L'IMAGE : MENU",
        nextJump: "G : ENCORE UNE FOIS",
        onward: "G : SUITE",
        start: "Tu peux partir",
        takeoff: "G+D À LA TABLE : IMPULSION",
        lean: "GLISSE DANS LA ZONE G : INCLINAISON",
        telemark: "D JUSTE AVANT LE SOL : TÉLÉMARK",
        width: "VITE ENCORE D : TÉLÉMARK SERRÉ",
        twoFeet: "G+D : SUR LES DEUX PIEDS",
      },
      screen: {
        lean: "GLISSE UN POUCE : INCLINAISON",
        telemark: "2E POUCE AVANT LE SOL : TÉLÉMARK",
        width: "VITE ENCORE : TÉLÉMARK SERRÉ",
      },
      tilt: {
        replay: "TOUCHE L'IMAGE : PAUSE",
        replayMenu: "TOUCHE L'IMAGE : MENU",
        nextJump: "TOUCHE L'ÉCRAN : ENCORE UNE FOIS",
        onward: "TOUCHE L'ÉCRAN : SUITE",
        start: "Tu peux partir",
        takeoff: "DEUX POUCES À LA TABLE : IMPULSION",
        lean: "PENCHE LE TÉLÉPHONE : INCLINAISON",
        telemark: "POUCE JUSTE AVANT LE SOL : TÉLÉMARK",
        width: "VITE L'AUTRE : TÉLÉMARK SERRÉ",
        twoFeet: "DEUX POUCES : SUR LES DEUX PIEDS",
      },
    },
  },

  diagnostics: {
    rate: (framesPerS, versionLabel) => `${framesPerS} img/s · ${versionLabel}`,
    interval: (spread) => `image ${spread} ms`,
    cost: (sim, draw) => `sim. ${sim} · dessin ${draw} ms`,
    losses: (dropped, long) => `pas perdus ${dropped} · images longues ${long}`,
  },
};
