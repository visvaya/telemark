import type { ControlScheme } from "../../render/jump-view-model";
import type { Messages } from "../messages";
import { pluralIn } from "../plural";

const plural = pluralIn("fi");
const competitions = (count: number): string => `${count} ${plural(count, { one: "kilpailu", other: "kilpailua" })}`;
const winsText = (count: number): string => `${count} ${plural(count, { one: "voitto", other: "voittoa" })}`;

/** What a telemark is, said first in the step of the telemark for every way of steering. */
const TELEMARK = "Telemark on alastulo, jossa toinen jalka on toisen edellä.";

/** The steps of a jump with the mouse; `letters`: whether the single-letter keys act, and are named. */
const mouseSteps = (letters: boolean): readonly string[] => [
  `Kun tuuli on sopiva, klikkaat hiiren vasenta painiketta${letters ? " (tai painat Z)" : ""} ja hyppääjä lähtee liikkeelle. Aikaa lähtöön on 16 sekuntia.`,
  `Juuri ennen hyppyrin nokkaa painat hiiren molempia painikkeita yhtä aikaa${letters ? " (tai Z ja X)" : ""} ja vapautat ne ponnistuksen jälkeen. Yhdellä painikkeella ponnistus on heikompi.`,
  "Liikutat hiirtä itseäsi kohti ja itsestäsi poispäin, niin hyppääjän noja muuttuu; samaan käyvät nuolet ylös ja alas.",
  `${TELEMARK} Juuri ennen maata painat vasenta tai oikeaa painiketta, mieluiten noin 0,4 sekuntia ennen alastuloa. Heti perään painettu toinen painike tekee kapean telemarkin; mitä pidempi väli, sitä leveämpi.`,
  "Kun painat molempia painikkeita yhtä aikaa, hyppääjä tulee alas tasajalkaa. Hyvin pitkässä hypyssä se on varmempi tapa, mutta tyylipisteet ovat pienemmät.",
  `Kun pisteet tulevat näkyviin, klikkaat vasenta painiketta${letters ? " (tai painat R)" : ""} ja siirryt seuraavaan hyppyyn. Kun hyppääjä pysähtyy loppuliu'ussa, ${letters ? "P näyttää hypyn uusinnan ja S säilyttää sen" : "voit katsoa ja säilyttää hypyn valikossa"}. Uusinnassa välilyönti tai kuvan klikkaus keskeyttää ja jatkaa sitä.`,
  "Esc avaa valikon, jossa ovat asetukset ja nämä ohjeet; peli on silloin pysähdyksissä. Koko näytön saat valikosta tai selaimen näppäimellä F11.",
];

/** What a replay's remove button asks after its first press; the note of the question names it. */
const CONFIRM_REMOVE = "Poistetaanko varmasti?";

export const messages: Messages = {
  appName: "Telemark",
  version: (version: string) => `versio ${version}`,
  back: "Takaisin",

  screenBar: {
    hillOfDay: "Päivän mäki",
    record: "Ennätys",
    jumper: "Hyppääjä",
    save: "Tallennus",
    onThisDevice: "Tälle laitteelle",
    notStored: "Mitään ei tallenneta",
    used: "Käytössä",
    usedOf: (used: string, budget: string) => `${used} / ${budget}`,
    newHill: "Uusi mäki",
    atMidnight: "keskiyöllä",
    next: "Seuraava",
    winner: "Voittaja",
    version: "Versio",
    event: (n: number, of: number) => `${n} / ${of}`,
    starts: (name: string) => `aloittaa ${name}`,
    nextEvent: (hill: string, n: number, of: number) => `${hill}, ${n} / ${of}`,
  },
  fileNotRead: "Valittua tiedostoa ei voitu lukea. Voit valita sen uudelleen.",
  nameLettersMissing: "Pelissä ei ole tällaisia kirjaimia tai merkkejä: voit kirjoittaa nimen latinalaisin kirjaimin.",
  hillLabel: (name: string, kPointM: number) => `${name} K${kPointM}`,
  fallbackHill: (number: number) => `Mäki ${number}`,
  townHills: ["Zakopane 1", "Zakopane 2", "Karpacz", "Wisła", "Szczyrk"],
  ownHills: {
    "own-3": "Harjoitus",
    "own-14": "Jänis",
    "own-15": "Aho",
    "own-16": "Kanerva",
    "own-17": "Pakkanen",
    "own-18": "Aurinko",
    "own-19": "Iltarusko",
    "own-20": "Jäinen",
    "own-21": "Föhn",
    "own-22": "Haukka",
    "own-23": "Kotka",
    "own-24": "Jalokuusi",
    "own-25": "Harjanne",
    "own-26": "Jyrkänne",
    "own-27": "Gemssi",
    "own-28": "Sola",
    "own-29": "Kuusikko",
    "own-30": "Huippu",
    "own-31": "Lumivyöry",
    "own-32": "Myrsky",
    "own-33": "Jäätikkö",
    "own-34": "Ukkonen",
    "own-35": "Jättiläinen",
  },

  format: { decimalSeparator: ",", dateLocale: "fi-FI" },
  punctuation: { list: ", ", notes: "; ", sentenceEnd: ".", sentenceGap: " ", parts: " · " },
  fileNames: { replay: "uusinta", replays: "uusinnat", contest: "kilpailu" },
  page: {
    loading: "Telemark: peliä ladataan. Jos tämä teksti ei katoa,",
    reload: "lataa sivu uudelleen",
    oldBrowser:
      "Tämä selain on liian vanha Telemark-pelille. Peli toimii Chromessa ja Edgessä versiosta 109, Firefoxissa versiosta 113 ja Safarissa versiosta 16.4 alkaen: päivitä selain tai avaa peli toisessa.",
    noScript: "Telemark tarvitsee JavaScriptin, ja se on tässä selaimessa pois käytöstä.",
  },

  pageTitle: {
    hills: "Mäen valinta",
    outfit: "Asu",
    howTo: "Näin hypätään",
    install: "Peli sovelluksena",
    about: "Tietoja pelistä",
    settings: "Asetukset",
    replays: "Uusinnat",
    more: "Lisää",
    privacy: "Tietosuoja",
    competitionSetup: "Kilpailu",
    competition: (hillLabel: string) => `Kilpailu: ${hillLabel}`,
    cupStandings: "Maailmancup: kokonaistilanne",
    cupEnd: "Maailmancup: lopputulokset",
    teamCupStandings: "Joukkuecup: kokonaistilanne",
    teamCupEnd: "Joukkuecup: lopputulokset",
    jump: (hillLabel: string) => `Hyppy: ${hillLabel}`,
    withApp: (screen: string, app: string) => `${screen} · ${app}`,
  },

  disqualificationReasons: {
    timeout: "lähtöaika umpeutui",
    earlyTakeoff: "liian aikainen ponnistus",
  },

  menu: {
    homage: { before: "Esikuvana ", original: "Deluxe Ski Jump 2", after: " (Mediamond, Jussi Koskela)" },
    navigation: "Päävalikko",
    training: "Harjoittelu",
    challenge: "Päivän haaste",
    replays: "Uusinnat",
    outfit: "Asu",
    settings: "Asetukset",
    howTo: "Näin hypätään",
    install: "Peli sovelluksena",
    about: "Tietoja pelistä",
    more: "Lisää",
    loadFiles: "Tuo DSJ2-tiedostot",
    quit: "Sulje peli",
    quitRefused: (mac: boolean) =>
      `Peli ei voi itse sulkea tätä vä|li|leh|teä. Voit sulkea sen rastista tai näp|päi|mil|lä ${mac ? "Cmd+W" : "Ctrl+W"}, ja koko näytön tilasta pääset pois ${mac ? "näp|päi|mil|lä Ctrl+Cmd+F" : "näp|päi|mel|lä F11"}.`,
    originalCount: (count: number) => `DSJ2:n mäkiä: ${count}. `,
    filesRemembered: (withExe: boolean, withDat: boolean) =>
      `Tiedostot (${[withExe && "Dsj.exe", withDat && "Dsj.dat"].filter(Boolean).join(", ")}) on tallennettu tähän selaimeen.`,
    filesNotRemembered: "Tämä selain ei anna tallentaa niitä: kun sivu on suljettu, ne täytyy valita uudelleen.",
    filesForgotten: "Tallennetut DSJ2-tiedostot poistettiin pelistä.",
    filesNotForgotten:
      "Selain ei poistanut tallennettuja DSJ2-tiedostoja. Kun peli on ladattu uudelleen, voi yrittää uudestaan.",
    forgetFiles: "Poista tallennetut DSJ2-tiedostot pelistä",
    notPersistent: "Selain ei anna tallentaa tietoja: ennätykset häviävät, kun sivu suljetaan.",
    replaysNotStored: "Uusintojen tallennus ei onnistunut: uudet voivat hävitä, kun sivu suljetaan.",
  },

  more: {
    filesHelp:
      "DSJ2:n mäet ovat oman pelikopiosi tiedostossa Dsj.exe. Tiedostot pysyvät selaimessa, mitään ei lähetetä.",
    homage:
      "Telemark pohjautuu peliin Deluxe Ski Jump 2. Jussi Koskela teki pelin, jossa muutama hiiren liike riittää lennon tuntemiseen.",
    dsj2: "DSJ2",
    dsj2Site: "mediamond.fi",
    dsj2Label: "Deluxe Ski Jump 2, Mediamondin sivusto, avautuu selaimessa",
    sourceCode: "Lähdekoodi",
    sourceCodeHost: "GitHub",
    sourceCodeLabel: "Lähdekoodi GitHubissa, avautuu selaimessa",
  },

  competition: {
    setupTitle: "Kilpailu",
    kind: "Kilpailun tyyppi",
    kinds: { individual: "Henkilökilpailu", team: "Joukkuekilpailu" },
    teams: "Joukkueet",
    teamName: (number: number) => `Joukkue ${number}`,
    lastTeam: "Kilpailussa täytyy olla mukana vähintään yksi joukkue.",
    teamControl: "Koko joukkue",
    teamControls: { player: "pelaajat", cpu: "tietokone", mixed: "molemmat" },
    memberControls: { player: "pelaaja", cpu: "tietokone" },
    country: "Maa",
    noCountry: "ei maata",
    controlLabel: (who: string) => `Ohjaus: ${who}`,
    setMembers: "Muokkaa hyppääjiä",
    setMembersOf: (team: string) => `Muokkaa hyppääjiä: ${team}`,
    teamNameLabel: (team: string) => `Joukkueen nimi: ${team}`,
    memberNameLabel: (who: string) => `Hyppääjän nimi: ${who}`,
    editJumper: "Muokkaa hyppääjää",
    editJumperOf: (who: string) => `Muokkaa hyppääjää: ${who}`,
    editTeam: "Joukkueen muokkaus",
    editColours: "Joukkueen värien muokkaus",
    editColoursOf: (team: string) => `Joukkueen värien muokkaus: ${team}`,
    defaultColours: "Oletusvärit",
    defaultColoursOf: (team: string) => `Oletusvärit: ${team}`,
    teamColours: (team: string) => `Joukkueen värit: ${team}`,
    swatchOf: (who: string, part: string, colour: string) => `${who}, ${part}: ${colour}`,
    previewOf: (who: string) => `Esikatselu hyppääjästä valitussa asussa: ${who}`,
    teamWatchCpu: "Katso tietokoneen hypyt",
    teamSummary: (count: number) => (count === 1 ? "1 joukkuekilpailu" : `Joukkuecup: ${competitions(count)}`),
    secondRound: "Järjestys toisella kierroksella",
    secondRounds: {
      fis: "viimeinen ensin (FIS)",
      original: "kuten ensimmäisellä (DSJ2)",
    },
    hills: "Mäet",
    ownHills: "Pelin mäet",
    originalHills: "DSJ2:n",
    selectAllHills: "Valitse kaikki",
    clearHills: "Tyhjennä",
    noHill: "Kilpailuun tarvitaan vähintään yksi mäki.",
    doubleCup: "Tuplacup",
    doubleCupNote: (on: boolean) =>
      on
        ? "Jokaisessa valitussa mäessä käydään kaksi kilpailua: ensin kaikissa vuorollaan, sitten uudelleen samassa järjestyksessä."
        : "Jokaisessa valitussa mäessä käydään yksi kilpailu. Kun Tuplacup on päällä, niitä on kaksi, mäet samassa järjestyksessä.",
    summary: (count: number) => (count === 1 ? "1 kilpailu" : `Maailmancup: ${competitions(count)}`),
    competitionOf: (n: number, of: number) => `Kilpailu ${n}/${of}`,
    toCupStandings: "Seuraavaksi: cupin tilanne",
    toCupEnd: "Lopputulokset",
    cupTitle: "Maailmancup",
    teamCupTitle: "Joukkuecup",
    cupAfter: (n: number, of: number) => `Kokonaistilanne, kilpailuja käyty ${n}/${of}`,
    cupEndSubtitle: (count: number) => `Lopputulokset · ${competitions(count)}`,
    cupNext: (hillLabel: string, n: number, of: number) => `Seuraavaksi: ${hillLabel} (kilpailu ${n}/${of})`,
    cupPoints: "Pisteet",
    cupLastPoints: "Viim.",
    cupGained: (points: number) => `+${points}`,
    leader: "kärjessä",
    repeat: "Kilpaile uudelleen",
    podium: "Palkintokoroke",
    podiumEntry: (place: number, name: string, points: number, wins: number) =>
      `${place}. sija: ${name}, ${points} pist., ${winsText(wins)}`,
    podiumWins: (wins: number) => winsText(wins),
    cupPointsText: (points: number) => `${points} p`,
    players: "Pelaajat",
    playerName: (number: number) => `Pelaaja ${number}`,
    cpus: "Tietokonevastustajat",
    levels: ["heikoin", "heikko", "keskitaso", "hyvä", "super", "satunnainen"],
    levelLabel: (name: string) => `Taso: ${name}`,
    takesPart: (name: string) => `${name} on mukana`,
    watchCpu: "Katso vastustajien hypyt",
    disqualificationRule: "Hylkäys",
    disqualificationRules: {
      original: "rangaistuspisteet (DSJ2)",
      fis: "0 pistettä kierrokselta (FIS)",
    },
    rivalLanding: "Tietokonevastustajien alastulo",
    rivalLandings: {
      original: "kuten DSJ2:ssa",
      improved: "paranneltu",
    },
    start: "Aloita kilpailu",
    nobody: "Kilpailussa täytyy olla mukana vähintään yksi hyppääjä.",
    boardTitle: "Kilpailu",
    round: (round: number) => `${round}. kierros`,
    afterRound: (round: number) => `Tulokset ${round}. kierroksen jälkeen`,
    finalTitle: "Lopulliset sijoitukset",
    next: (name: string) => `Seuraavana hyppää ${name}`,
    nextRound: (round: number) => `Aloita ${round}. kierros`,
    menu: "Valikko",
    abandon: "Keskeytä kilpailu",
    leaveJump: "Poistu kilpailusta",

    abandonQuestion: "Poistutaanko kilpailusta?",
    abandonLeave: "Palaa valikkoon (kilpailu tallennetaan)",
    abandonEnd: "Lopeta kilpailu (tallennus poistetaan)",
    abandonBack: "Palaa",
    keptLine: (parts: readonly string[]) => parts.join(" · "),
    keptCompetition: (n: number, of: number) => `kilpailu ${n}/${of}`,
    keptStandings: (n: number, of: number) => `tilanne, kilpailuja käyty ${n}/${of}`,
    keptOver: "lopputulokset",
    keptFinal: "lopulliset sijoitukset",
    keptTeams: "joukkueet",
    keptUnreadable: "niitä ei voi lukea tässä peliversiossa",
    originalHillsByNumber: (numbers: readonly number[]) =>
      numbers.length === 1 ? `DSJ2:n mäki nro ${numbers.join("")}` : `DSJ2:n mäet nro ${numbers.join(", ")}`,
    missingHills: (hills: string, originalOnly: boolean) =>
      `Tämän kilpailun mäkiä puuttuu: ${hills}. ${
        originalOnly
          ? "DSJ2:n mäet tulevat näkyviin, kun DSJ2-tiedostot on ladattu päävalikossa; tallennettu kilpailu odottaa."
          : "Luettelon omia mäkiä ei ole tässä peliversiossa, joten kilpailua ei voi käydä täällä loppuun."
      }`,
    replaceQuestion: (kept: string) =>
      `Sinulla on tallennettu kilpailu (${kept}). Aloitetaanko uusi? Uusi korvaa tallennetun.`,
    replaceYes: "Kyllä, aloita uusi",
    replaceNo: "Ei, palaa",
    saveToFile: "Tallenna kilpailu tiedostoon",
    fileTitle: "Telemark-pelin kilpailu",
    fileSaved: {
      shared: "Kilpailutiedosto jaettiin.",
      downloaded: "Kilpailutiedosto on valmis: selain tallentaa sen tai kysyy, minne se tallennetaan.",
      cancelled: "",
    },
    loadFromFile: "Tuo kilpailu tiedostosta",
    fileRefused: {
      notContest: "Tämä ei ole Telemarkin kilpailutiedosto.",
      newer: "Tiedoston on tallentanut pelin uudempi versio.",
      damaged: "Kilpailutiedosto on vioittunut tai vajaa.",
    },
    startList: "Lähtöluettelo",
    duringRound: (round: number) => `Tulokset ${round}. kierroksen aikana`,
    columns: {
      place: "Sija",
      placeShort: "S.",
      startNumber: "Lähtönumero",
      startNumberShort: "Nro",
      name: "Hyppääjä",
      team: "Joukkue",
      jump: (round: number) => `${round}. kierr.`,
      total: "Yht.",
      wins: "Voitot",
    },
    cupTieRule:
      "Tasapisteissä edellä on se, jolla on enemmän voittoja, sitten toisia sijoja ja niin edelleen; jos kaikki on tasan, arpa ratkaisee.",
    teamCupTieRule:
      "Tasapisteissä edellä on joukkue, jolla on enemmän voittoja, sitten toisia sijoja ja niin edelleen; jos kaikki on tasan, arpa ratkaisee.",
    cupTieNarrow: "Voitot näkyvät taulukossa leveämmällä näytöllä, esimerkiksi kun käännät puhelimen.",
    distance: (distance: string) => `${distance} m`,
    pointsUnit: "pist.",
    pointsUnitShort: "p",
    fell: "kaatui",
    disqualifiedShort: "hyl.",
    disqualified: "hylätty",
    place: (place: number) => `${place}.`,
    startNumberSpoken: (n: number) => `lähtönumero ${n}`,
    noJump: "-",
    nextJumper: "hyppää nyt",
    nextJumperShort: "hyppää",
    hillRecord: (distance: string, holder: string | undefined) =>
      `Ennätys tällä laitteella: ${distance} m${holder === undefined ? "" : ` · ${holder}`}`,
    noHillRecord: "Ennätys tällä laitteella: -",
    nextWithPlace: (name: string, place: number) => `Seuraavana hyppää ${name} (${place}.)`,
    hudName: (name: string, round: number) => `${name.toUpperCase()} · ${round}. KRS`,
    skip: "Ohita",
    skipKey: " (Enter)",
  },

  size: {
    kb: (amount: string) => `${amount}\u00a0kt`,
    mb: (amount: string) => `${amount}\u00a0Mt`,
  },

  nowPlaying: {
    training: (hillLabel: string) => `Harjoittelu: ${hillLabel}`,
    challenge: (hillLabel: string) => `Päivän haaste: ${hillLabel}`,
  },

  challenge: {
    title: "Päivän haaste",
    intro: (attempts: number) =>
      `Sama mäki ja sama tuuli kaikille. Sinulla on ${attempts} yritystä päivässä, ja paras niistä pääsee taulukkoon. Yritys lasketaan vasta ponnistuksen jälkeen.`,
    today: "Tänään",
    dayHeading: (day: string, hillLabel: string) => `${day}: ${hillLabel}`,
    calendar: "Kalenteri",
    firstDay: "Ensimmäinen päivä",
    previousDay: "Edellinen päivä",
    nextDay: "Seuraava päivä",
    nextHill: (time: string) => `Uusi mäki kello\u00a0${time}.`,
    dayPast: "Tämä päivä on päättynyt. Voit katsoa taulukkoa ja hyppyjä.",
    attemptsLeft: (count: number) => `Yrityksiä jäljellä: ${count}`,
    noAttempts: "Tämän päivän yritykset on käytetty.",
    name: "Nimi taulukossa",
    nameMissing: "Hyppyyn tarvitaan nimi taulukkoa varten.",
    badName: "Tämä nimi ei voi olla taulukossa: tarvitaan toinen.",
    changeName: "Vaihda nimi",
    nameChanged: "Nimi taulukossa on vaihdettu.",
    jump: "Hyppää",
    asking: "Kysytään palvelimelta…",
    loading: "Ladataan taulukkoa…",
    retry: "Yritä uudelleen",
    errors: {
      offline: "Palvelimeen ei saada yhteyttä. Muu peli toimii ilman verkkoa.",
      tooMany: "Liian monta pyyntöä lyhyessä ajassa: voit yrittää hetken kuluttua uudelleen.",

      failed: "Tallennus ei onnistunut",
      otherRevision: "Tämä pelin versio on haastetta vanhempi. Haaste aukeaa, kun peli on päivitetty.",
      dayFull: "Palvelin ei ota tänään enää uusia yrityksiä.",
      dayOver: "Se päivä on päättynyt: alla on uusi mäki.",
    },
    tableName: "Taulukko",
    placeName: (place: number, name: string) => `${place}. ${name}`,
    ownName: (name: string) => `${name} (sinä)`,
    points: (points: string) => `${points}\u00a0p`,
    empty: "Taulukko on vielä tyhjä.",
    watch: "Katso",
    watchJump: (name: string) => `Katso hyppy: ${name}`,
    watchLater: (minutes: number) =>
      `Tämän päivän hypyt voi katsoa ${minutes}\u00a0minuuttia päivän päättymisen jälkeen.`,
    keeps: (days: number) =>
      `Palvelin säilyttää nimen, hypyn tuloksineen, sen alkamis- ja lähetysajan sekä tällä laitteella luodun koodin ${days}\u00a0päivää hyppypäivän jälkeen. Kaikki näkevät nimen ja tuloksen taulukossa, saman nimen toistuessa myös kolme koodista muodostettua merkkiä, ja päivän päätyttyä kuka tahansa voi katsoa hypyn. Päivän aikana palvelin laskee koodilla käytetyt yritykset. Se ei kysy sähköpostia eikä salasanaa.`,
    forget: "Poista tulokseni",
    confirmForget: "Poistetaanko tuloksesi varmasti?",
    confirmForgetNote: "Tulokset poistetaan, kun valitset vielä kerran ”Poistetaanko tuloksesi varmasti?”.",
    forgetting: "Poistetaan…",
    forgotten: "Tulokset on poistettu. Tänään käytetyt yritykset pysyvät käytettyinä.",
    forgetFailed: "Kaikkia tuloksia ei voitu poistaa: voit yrittää uudelleen.",
    yourJump: (result: string) => `Hyppysi: ${result}`,
    place: (place: number) => `Sija taulukossa: ${place}.`,
    sending: "Lähetetään hyppyä…",
    waiting: {
      kept: (minutes: number) =>
        `Hyppy odottaa lähettämistä. Palvelin ottaa sen vastaan ${minutes}\u00a0minuutin ajan yrityksen alusta.`,
    },
    resend: "Lähetä uudelleen",
    pendingFirst: "Edellisen hypyn on ensin päästävä perille.",
    lapsed:
      "Hyppy ei alkanut: odotus puomilla kesti niin kauan, ettei palvelin enää ottaisi sitä vastaan. Yritystä ei käytetty.",
    dropped: {
      expired: (minutes: number) => `Hyppyä ei voitu tallentaa: yrityksen alusta on yli ${minutes} minuuttia.`,
      alreadySent: "Tälle yritykselle on jo tallennettu hyppy.",
      otherRevision: "Hyppyä ei voitu tallentaa: se on tehty eri peliversiolla kuin nykyinen haaste.",
      badName: "Hyppyä ei voitu tallentaa: tämä nimi ei voi olla taulukossa.",
      other: "Palvelin ei hyväksynyt hyppyä.",
    },
    backToChallenge: "Takaisin päivän haasteeseen",
    leave: {
      free: "Poistuminen ennen ponnistusta ei kuluta yritystä.",
      used: "Yritys on jo käytetty: jos poistut, tämä hyppy menetetään.",
      scored: "Hypyn tulos lasketaan.",
    },
  },

  replays: {
    title: "Uusinnat",
    intro:
      "Täällä ovat mäkiennätysten uusinnat, säilytetyt ja viimeisimmät hypyt sekä ladatut uusinnat: DSJ2:n .rpl-tiedostot ja tämän pelin uusintatiedostot. Mäkiennätys tallentuu itsestään; muun hypyn säilytät hypyn tai uusinnan valikossa: ”Säilytä viimeisin hyppy”.",
    load: "Tuo uusintoja (*.rpl, uusintatiedosto *.json tai arkisto *.zip)",
    needsGame:
      "DSJ2-uusinnat tar|vit|se|vat DSJ2:n mäet, ja ne tulevat näkyviin, kun DSJ2-tiedostot on ladattu pää|va|li|kos|sa.",
    notReplay: "Tämä ei ole DSJ2:n uu|sin|ta|tie|dos|to (.rpl).",
    damaged: "Uu|sin|ta|tie|dos|to on vi|oit|tu|nut: tar|kis|tus|sum|ma ei täsmää.",
    badValues: "Uu|sin|nas|sa on vir|heel|li|siä tietoja, eikä sitä voi toistaa.",
    noHill: (hillNumber: number) =>
      `Ladatussa Dsj.exe-tie|dos|tos|sa ei ole mäkeä nro ${hillNumber}, josta tämä uusinta on.`,
    groups: { record: "Mäkiennätykset", kept: "Säilytetyt", recent: "Viimeisimmät hypyt", loaded: "Ladatut" },
    empty: "Tallennettuja uusintoja ei vielä ole.",
    row: (distance: string, points: string, date: string, size: string) =>
      `${distance} · ${points}\u00a0p · ${date} · ${size}`,
    when: (day: string, time: string) => `${day}\u00a0${time}`,
    distance: (metres: string, fell: boolean) => (fell ? `${metres}\u00a0m (kaatui)` : `${metres}\u00a0m`),
    watch: "Katso",
    keep: "Säilytä",
    remove: "Poista",
    confirmRemove: CONFIRM_REMOVE,
    confirmRemoveRow: (replay: string) => `Poistetaanko varmasti uusinta ${replay}?`,
    usage: (count: number, used: string, budget: string) => `Uusintoja: ${count}; käytössä ${used} / ${budget}.`,
    removeOldest: "Poista vanhimmat",
    removeOldestCount: "Montako vanhinta poistetaan (ennätykset jäävät)",
    removed: (count: number) => `Uusintoja poistettu: ${count}.`,
    keptFull: "Säi|ly|tet|ty|jen uu|sin|to|jen tila (100) on täynnä. Uusia voit säilyttää, kun poistat vanhempia.",
    loadedFull: "La|dat|tu|jen uu|sin|to|jen tila (100) on täynnä. Uusia voit ladata, kun poistat vanhempia.",
    alreadyKept: "Tämä hyppy on jo säilytetty.",
    keptDone: "Säi|ly|tet|ty.",
    cleanedAway: "Ei säi|ly|tet|ty. Asetusten pois|to|sään|tö poistaisi sen heti.",
    olderRemoved: (count: number) => `Asetusten pois|to|sään|tö poisti vanhempia uusintoja: ${count}.`,
    notReady: "Uusintoja ladataan vielä; voit yrittää hetken päästä uudelleen.",
    removeArmed: `Pois|ta|mi|nen tapahtuu, kun valitset uudelleen ”${CONFIRM_REMOVE}”.`,
    select: (replay: string) => `Valitse: ${replay}`,
    rowAction: (action: string, replay: string) => `${action}: ${replay}`,
    foldedSelected: (count: number) => `Valittuja: ${count}`,
    selectAll: "Valitse kaikki",
    selectNone: "Poista valinnat",
    exportSelected: (count: number) => `Vie valitut (${count})`,
    removeSelected: (count: number) => `Poista valitut (${count})`,
    confirmRemoveSelected: (count: number) =>
      `Poistetaanko varmasti ${count} ${plural(count, { one: "uusinta", other: "uusintaa" })}?`,
    exportTitle: "Telemark-pelin uusinnat",
    exported: {
      shared: "Uu|sin|ta|tie|dos|to jaettiin.",
      downloaded: "Uu|sin|ta|tie|dos|to on valmis: selain tallentaa sen tai kysyy, minne se tal|len|ne|taan.",
      cancelled: "",
    },
    imported: (added: number, already: number) =>
      already === 0 ? `Uusintoja ladattu: ${added}.` : `Uusintoja ladattu: ${added}; jo säi|ly|tet|ty|jä: ${already}.`,
    importUnreadable: (count: number) => `Uusintoja, joita ei voitu lukea: ${count}.`,
    importSkipped: (count: number) => `Ohi|tet|tiin tie|dos|to|ja, jotka eivät ole uusintoja: ${count}.`,
    importUnplaceable: (count: number, reasons: readonly string[]) =>
      `DSJ2-uusintoja, joita ei lisätty: ${count}. ${reasons.join(" ")}`,
    importCleanedAway: (count: number) => `Ohi|tet|tiin, koska asetusten pois|to|sään|tö poistaisi ne heti: ${count}.`,
    importUntrue: (count: number) =>
      `Ohi|tet|tiin, koska ne eivät vastaa tie|dos|toon tal|len|net|tua tulosta: ${count}.`,
    notReplayFile: "Tämä ei ole DSJ2:n uu|sin|ta|tie|dos|to (.rpl) eikä tämän pelin uu|sin|ta|tie|dos|to.",
    onlyForVisit: "Tämä selain ei anna tallentaa uusintoja pysyvästi: ne häviävät, kun sivu suljetaan.",
    budgetFull: "Uusinnat vievät jo koko niille varatun tilan. Uusia voit tallentaa, kun poistat vanhempia.",
    notTrue: "Tämä uusinta ei sovi tähän pe|li|ver|si|oon tai on vi|oit|tu|nut, joten sitä ei voi katsoa.",
    hillMissing:
      "Tämän uusinnan mäkeä ei ole pelissä: DSJ2:n mäet tulevat näkyviin, kun DSJ2-tiedostot on ladattu pää|va|li|kos|sa.",
    hillRetired:
      "Tämä hyppy on hypätty mäen aiemmassa muodossa, jota pelissä ei enää ole, joten uusintaa ei voi katsoa. Voit poistaa sen.",
    retiredHill: (hillLabel: string) => `${hillLabel} (vanha muoto)`,
    rplExport: "Vie .rpl",
    rplExportLabel: (replay: string) => `Vie DSJ2-tiedostoon (.rpl): ${replay}`,
    rplTitle: "Uusinta DSJ2:een",
    rplApproximate:
      "DSJ2:ssa tästä hypystä tulee sama tulos, mutta hyppääjän liikkeet (esi|mer|kik|si kaa|tu|mi|sen jälkeen) voivat näyttää hieman eri|lai|sil|ta.",
    rplExportSelected: (count: number) => `Vie valitut .rpl-muotoon (${count})`,
    rplCheckingMany: (done: number, all: number) => `Tar|kis|te|taan hyppyjä DSJ2-tie|dos|toi|hin: ${done}/${all}…`,
    rplExportedMany: (
      files: number,
      outcome: "shared" | "downloaded",
      counts: { approximate: number; unfit: number; ownHills: number },
    ) =>
      [
        `${outcome === "shared" ? "Jaettuja .rpl-tie|dos|to|ja" : "Valmiita .rpl-tie|dos|to|ja"}: ${files}${files > 1 ? " (.zip-ar|kis|tos|sa)" : ""}.${outcome === "shared" ? "" : " Selain tallentaa ne tai kysyy, minne ne tal|len|ne|taan."}`,
        counts.approximate > 0 ? `Hyppääjän liik|keis|sä on pieniä eroja, tulos on sama: ${counts.approximate}.` : "",
        counts.unfit > 0 ? `Ei voitu tallentaa: ${counts.unfit}.` : "",
        counts.ownHills > 0 ? `Ohi|tet|tiin, koska ne ovat omista mäistä: ${counts.ownHills}.` : "",
        "DSJ2:ssa voit avata ne, kun ne ovat pelin ha|ke|mis|tos|sa.",
      ]
        .filter((part) => part !== "")
        .join(" "),
    rplNoneFit: (unfit: number, ownHills: number) =>
      [
        "Yhtäkään va|li|tuis|ta hypyistä ei voi tallentaa .rpl-muodossa.",
        unfit > 0 ? `Eivät mahdu DSJ2-tie|dos|toon: ${unfit}.` : "",
        ownHills > 0 ? `Omista mäistä, joita DSJ2 ei tunne: ${ownHills}.` : "",
      ]
        .filter((part) => part !== "")
        .join(" "),
    keepForGood: "Säilytä pysyvästi",
    rplExported: {
      shared: ".rpl-tiedosto jaettiin. DSJ2:ssa voit avata sen, kun se on pelin ha|ke|mis|tos|sa.",
      downloaded:
        ".rpl-tiedosto on valmis: selain tallentaa sen tai kysyy, minne se tal|len|ne|taan. DSJ2:ssa voit avata sen, kun se on pelin ha|ke|mis|tos|sa.",
      cancelled: "",
    },
    rplUnfit:
      "Tätä hyppyä ei voi tallentaa .rpl-muodossa: DSJ2-tie|dos|toon eivät mahdu kaikki pai|nal|luk|set, joihin hyppy reagoi (esi|mer|kik|si ponnistus pelkällä oikealla pai|nik|keel|la tai kahdella eril|li|sel|lä pai|nal|luk|sel|la).",
    rplUnfitMotion:
      "Tätä hyppyä ei voi tallentaa .rpl-muodossa. DSJ2-tie|dos|toon mahtuu noin 15 sekuntia nojan säätöä (hiirellä, sormella tai kal|lis|ta|mal|la), ja tässä hypyssä sitä kesti kauemmin, esi|mer|kik|si kaa|tu|mi|sen jälkeen.",
    rplUnfitDiffers: "Tätä hyppyä ei voi tallentaa .rpl-muodossa: DSJ2-tiedosto toistaisi erilaisen hypyn.",
  },

  gameFiles: {
    datOnly: "Dsj.dat ladattiin. Mäet ovat tiedostossa Dsj.exe: voit valita vielä sen.",
    noExe: "Valituissa tiedostoissa ei ole tiedostoa Dsj.exe.",
    loaded: (count: number) => `Mäkiä ladattu: ${count}.`,
    loadedWithNames: (count: number) => `Mäkiä ladattu: ${count}.`,
    loadedWithoutDat: (count: number) => `Mäkiä ladattu: ${count}. Valittua Dsj.dat-tiedostoa ei käytetty.`,
    unreadable: "Tiedostoja ei voitu lukea: ne eivät ole DSJ2:n version 2.10P tiedostoja tai ne ovat vioittuneita.",
  },

  hills: {
    title: "Valitse harjoitusmäki",
    own: "Pelin mäet",
    original: "DSJ2:n mäet",
    kPoint: (kPointM: number) => `K${kPointM}`,
    recordWord: "ennätys",
    recordShort: "E.",
    watchRecord: "Uusinta",
    watchRecordLabel: (hillLabel: string) => `Ennätyksen uusinta: ${hillLabel}`,
  },

  flags: {
    unknownCountry: "Tuntematon maa",
    // oxfmt-ignore
    countryName: {
      AT: "Itävalta", AU: "Australia", BE: "Belgia", BY: "Valko-Venäjä", CA: "Kanada", CH: "Sveitsi", CN: "Kiina",
      CZ: "Tšekki", DE: "Saksa", DK: "Tanska", EE: "Viro", ENG: "Englanti", FI: "Suomi", FR: "Ranska",
      GB: "Iso-Britannia", HU: "Unkari", IE: "Irlanti", IS: "Islanti", IT: "Italia", JP: "Japani", KR: "Korea",
      KZ: "Kazakstan", LT: "Liettua", LV: "Latvia", NL: "Alankomaat", NO: "Norja", PL: "Puola", RU: "Venäjä",
      SE: "Ruotsi", SI: "Slovenia", SK: "Slovakia", UA: "Ukraina", US: "Yhdysvallat",
    },
  },

  settings: {
    title: "Asetukset",
    language: "Kieli",
    languageAuto: "selaimen mukaan",
    languageFailed: "Kielen lataaminen ei onnistunut. Sivun lataaminen uudelleen verkossa auttaa.",
    signFont: "Merkkien fontti",
    signFontName: { pixel: "pikselifontti", system: "laitteen fontti" },
    leanTilt: "Noja: kallistamalla",
    leanFinger: "Noja: sormella",
    touchAreaZones: "Kosketus: kaksi kenttää",
    touchAreaScreen: "Kosketus: koko näyttö",
    sensitivityGroup: "Ohjauksen herkkyys",
    sensitivityDown: "Vähemmän herkkä",
    sensitivityUp: "Herkempi",
    replays: {
      group: "Uusintojen asetukset",
      recent: (count: number) =>
        count === 0 ? "Tallenna viimeisimmät hypyt: pois" : `Tallenna viimeisimmät hypyt: ${count}`,
      maxAge: "Poista uusinnat, jotka ovat vanhempia kuin (päivää)",
      maxSize: "Poista vanhimmat, kun uusinnat vievät yli (Mt)",
      recordsStay:
        "Molemmat säännöt poistavat säilytettyjä ja ladattuja uusintoja sekä viimeisimpiä hyppyjä; ikä lasketaan hyppypäivästä. Mäkiennätyksiä ne eivät poista.",
      sliderOn: "Uusinnan liukusäädin: päällä",
      sliderOff: "Uusinnan liukusäädin: pois",
      sliderNote: "Uusinnan kuvan alla olevalla säätimellä voit siirtyä mihin tahansa hetkeen.",
      ghostOn: "Ennätyshaamu: päällä",
      ghostOff: "Ennätyshaamu: pois",
      ghostNote:
        "Harjoittelussa hyppääjäsi vierellä hyppää puoliläpinäkyvä haamu, joka toistaa tälle laitteelle tallennetun mäkiennätyksen.",
    },
    sensitivity: "Herkkyys: ",
    scenery: "Vuorokaudenaika",
    sceneryName: { varied: "vaihteleva", day: "päivä", dusk: "hämärä", night: "yö" },
    weather: "Sää",
    weatherName: { varied: "vaihteleva", clear: "pouta", snow: "lumisade", fog: "sumu", snowFog: "lumisade ja sumu" },
    soundOn: "Ääni: päällä",
    soundOff: "Ääni: pois",
    soundSet: "Äänet",
    soundSetName: { own: "uudet", original: "alkuperäiset" },
    originalNeedsDat: (loadButton: string) =>
      `Alkuperäiset äänet ovat tiedostossa Dsj.dat, jonka voit ladata päävalikossa (”${loadButton}”). Ilman sitä soivat uudet.`,
    originalDatIncomplete: "Ladatussa Dsj.dat-tiedostossa ei ole kaikkia alkuperäisiä ääniä. Ilman niitä soivat uudet.",
    ownVolumeGroup: "Uusien äänten voimakkuus",
    originalVolumeGroup: "Alkuperäisten äänten voimakkuus",
    volumeDown: "Hiljemmalle",
    volumeUp: "Kovemmalle",
    volume: (volume: number) => `Äänenvoimakkuus: ${volume}%`,
    volumeTest: "Testaa äänenvoimakkuus",
    originalImprovedOn: "Alkuperäisten äänten parannukset: päällä",
    originalImprovedOff: "Alkuperäisten äänten parannukset: pois",
    originalImprovedNote:
      "Puomilla kuuluu vihreän valon vilkkuminen, ja kaatumiset kuuluvat kovempaa maahan osumisesta alkaen. Laskun ja lennon kohina on puhtaampaa. Kun tämä on pois, peli kuulostaa DSJ2:lta.",
    hintsOn: "Vihjeet mäessä: päällä",
    hintsOff: "Vihjeet mäessä: pois",
    shortcuts: (keys: readonly string[], on: boolean) =>
      `Näppäimet ${keys.slice(0, -1).join(", ")} ja ${keys.at(-1) ?? ""} hypyssä: ${on ? "päällä" : "pois"}`,
    fullscreenOn: "Koko näyttö: päällä",
    fullscreenOff: "Koko näyttö: pois",
    vibrationOn: "Värinä: päällä",
    vibrationOff: "Värinä: pois",
    distancePrecision: "Pituuden tarkkuus",
    distancePrecisionName: { cm: "0,01 m", half: "0,5 m, kuten DSJ2:ssa" },
    halfMetresNote:
      "Esimerkki: hyppy 100,37 m. Tarkkuudella 0,01 m hypyn palkki ja kilpailun taulukko näyttävät 100,37 m, tarkkuudella 0,5 m ne näyttävät 100,0 m. Ennätykset ja uusintaluettelo ilmoittavat aina senttimetrit.",
    pointsRule: "Pisteiden laskenta",
    pointsRuleName: { centimetre: "1 cm:n välein", dsj2: "0,5 m:n välein, kuten DSJ2" },
    pointsRuleNote:
      "Esimerkki: hyppy 100,37 m K90-mäessä. 1 cm:n välein laskettuna pituudesta saa 80,74 pistettä, 0,5 m:n välein, kuten DSJ2:ssa, 80,0 pistettä. Kesken oleva kilpailu lasketaan loppuun samalla tavalla kuin se alkoi.",
    countVisitsOn: "Laske käyntini: päällä",
    countVisitsOff: "Laske käyntini: pois",
    countVisitsNote:
      "Muutos tulee voimaan, kun peli ladataan seuraavan kerran. Lisätietoja: ”Tietoja pelistä”, kohta ”Tietosuoja”.",
    reportsOn: "Lähetä virheraportit: päällä",
    reportsOff: "Lähetä virheraportit: pois",
    reportsNote:
      "Kun asetus on päällä, peli lähettää Sentrylle lyhyitä raportteja virheistä. Muutos tulee voimaan heti. Lisätietoja: ”Tietoja pelistä”, kohta ”Tietosuoja”.",
    tiltRefused: "Liiketunnistinta ei sallittu: hyppääjän noja säädetään sormella.",
    browserFullscreen: "Selain avasi tämän koko näytön tilan. Voit poistua siitä näppäimellä F11.",
  },

  outfit: {
    title: "Asu",
    colourOf: (part: string) => `Väri: ${part}`,
    savedNote: "Muutos tallennetaan heti.",
    part: { pants: "Housut", sleeves: "Hihat", gloves: "Käsineet", helmet: "Kypärä", skis: "Sukset" },
    swatch: [
      "musta",
      "harmaa",
      "oliivi",
      "oranssi",
      "ruskea",
      "punainen",
      "karmiini",
      "purppura",
      "violetti",
      "sininen",
      "sinivihreä",
      "vihreä",
    ],
    preview: "Esikatselu hyppääjästä valitussa asussa",
  },

  consent: {
    label: "Valintasi tiedoista",
    summary: "Kumpikin näistä tapahtuu vain, jos vastaat kyllä. Jos vastaat ei, peli toimii samalla tavalla.",
    underAge: "Jos olet alle 16-vuotias, päätöksen tekee vanhempi tai huoltaja.",
    details: "Mitä lähetetään, kenelle ja kuinka pitkäksi ajaksi",
    reports: {
      question: "Lähetetäänkö virheraportit?",
      summary:
        "Kun jokin menee rikki, Sentry-yhtiö saa lyhyen kuvauksen virheestä, ilman tallennuksia, nimiä ja tiedostoja.",
    },
    visits: {
      question: "Lasketaanko käyntisi?",
      summary:
        "Cloudflaren komentosarja lähettää sivun osoitteen, latausajat sekä selaimen ja järjestelmän nimen. Siitä näkee, moniko pelaa.",
    },
    yes: "Kyllä",
    no: "Ei",
  },

  about: {
    title: "Tietoja pelistä",
    sections: [
      {
        title: "Mikä Telemark on",
        text: "Telemark on se|lai|mes|sa toimiva mä|ki|hyp|py|pe|li. Hypyn fysiikka jäl|jit|te|lee us|kol|li|ses|ti Deluxe Ski Jump~2 -peliä (versio 2.10P DOSille, 2001): se perustuu al|ku|pe|räi|sen pelin ana|lyy|siin, ja sitä on verrattu peliin kuva kuvalta. Grafiikka, käyt|tö|liit|ty|mä ja äänet on tehty uudelleen al|ku|pe|räi|sen hengessä.",
      },
      {
        title: "Kiitokset",
        text: "Tätä peliä ei olisi ilman Deluxe Ski Jumpia. Jussi Koskela teki pelin, jossa muutama hiiren liike riittää lennon tuntuun ja jossa jo|kai|ses|ta metristä täytyy taistella. Hänen mäissään on kasvanut ko|ko|nai|nen pe|laa|ja|su|ku|pol|vi, myös Puolassa. Kiitos.",
      },
      {
        title: "Deluxe Ski Jump 2",
        text: "Peli: Jussi Koskela (Mediamond). Valokuvat: Kalevi Koskela. Version 2.10P puo|lan|kie|li|nen käännös: Piotr ”V-\u2060car” Wikarek.",
      },
      {
        title: "Telemark",
        text: "Maciej Budzyński. Koodin lisenssi on GPL-3.0-or-later; Silkscreen- ja Fusion Pixel -fonttien lisenssi on SIL Open Font License 1.1.",
      },
      {
        title: "Itsenäinen hanke",
        text: "Telemark on it|se|näi|nen hanke, joka ei liity Deluxe Ski Jumpin te|ki|jöi|hin eikä jul|kai|si|joi|hin. DSJ2:n tiedostot eivät kuulu Te|le|mar|kiin: peli lukee DSJ2:n mäet pelaajan omasta kopiosta.",
      },
    ],
    privacy: {
      title: "Tietosuoja",
      paragraphs: [
        "Tässä kuvatuista tiedoista vastaa Maciej Budzyński (rekisterinpitäjä). Kaikissa kysymyksissä ja pyynnöissä kirjoita osoitteeseen visvaya@disroot.org.",
        "Asetukset, ennätykset, uusinnat ja DSJ2-tiedostot pysyvät selaimessa, eikä niitä lähetetä minnekään. Siellä säilytetään myös vastauksesi virheraporteista ja käyntien laskemisesta, päivämäärän ja tämän tekstin version kanssa.",
        "Virheraportit ja käyntien laskeminen ovat käytössä vain verkossa julkaistussa pelissä ja vain, kun olet vastannut kumpaankin erikseen kyllä. Niiden oikeusperuste on tämä suostumus (yleisen tietosuoja-asetuksen 6 artiklan 1 kohdan a alakohta). Sitä ei tarvitse antaa: peli toimii ilman sitä samalla tavalla. Jos olet alle 16-vuotias, päätöksen tekee vanhempi tai huoltaja.",
        "Virheraportti auttaa löytämään ja korjaamaan virheen. Siinä on virhe ja kohta koodissa, jossa se tapahtui, pelin versio, selaimen ja järjestelmän nimi ja versio, avoinna ollut näyttö ja aika. Siinä ei ole tallennuksia, asetuksia, nimiä, uusintoja eikä tiedostoja, ei evästeitä eikä tietoja siitä, mitä teet. Peli ei lisää siihen IP-osoitetta ja pyytää Sentryä olemaan ottamatta sitä yhteydestä; kuten mikä tahansa palvelin, Sentry näkee kuitenkin, mistä osoitteesta raportti tulee.",
        "Raportit saa Sentry: Functional Software, Inc., 45 Fremont Street, San Francisco, Yhdysvallat, joka käsittelee niitä rekisterinpitäjän lukuun. Niitä säilytetään Euroopan unionissa (Frankfurt, Saksa) 30 päivää. Sentry ja sen alikäsittelijät voivat käsitellä niitä myös Yhdysvalloissa; silloin ne nojaavat EU:n ja Yhdysvaltain tietosuojakehykseen ja, jos se ei päde, Euroopan komission vakiosopimuslausekkeisiin. Tietojenkäsittelysopimus: https://sentry.io/legal/dpa/",
        "Käynnit laskee Cloudflare Web Analytics, jotta nähdään, moniko pelaa. Aina kun peli ladataan, Cloudflaren komentosarja lukee selaimessa sivun ja edellisen sivun osoitteen (ilman kysymysmerkin jälkeistä osaa), latausajat sekä selaimen ja järjestelmän nimen ja version ja lähettää ne Cloudflare, Inc. -yhtiölle Yhdysvaltoihin; Cloudflare päättelee maan IP-osoitteesta. Komentosarja ei tallenna laitteelle mitään, ja Cloudflare ilmoittaa, ettei se seuraa kävijöitä sivustojen välillä. Kaikki tiedot säilytetään 7 päivää ja otos niistä enintään kuusi kuukautta. Cloudflare voi käsitellä niitä Euroopan talousalueen ulkopuolella tietosuojakehyksen tai vakiosopimuslausekkeiden nojalla: https://www.cloudflare.com/cloudflare-customer-dpa/",
        "Voit perua suostumuksen milloin tahansa asetuksissa. Raporttien lähetys loppuu heti ja käyntien laskeminen seuraavasta latauksesta; aiemmin lähetetty pysyy lainmukaisena. Voit pyytää pääsyä tietoihisi, niiden oikaisemista tai poistamista, käsittelyn rajoittamista tai kopiota siirrettäväksi muualle. Raportti ei nimeä ketään, joten kerro suunnilleen, milloin virhe tapahtui ja mikä se oli, jotta omasi löytyy. Voit valittaa Puolan henkilötietojen suojaviraston johtajalle: Prezes Urzędu Ochrony Danych Osobowych, ul. Stanisława Moniuszki 1A, 00-014 Warszawa (uodo.gov.pl). Sinua koskevia päätöksiä ei tehdä automaattisesti eikä sinua profiloida.",
        "Päivän haaste säilyttää palvelimella taulukon nimen, hypyn tuloksineen, sen alkamis- ja lähetysajan sekä laitteella luodun koodin 30 päivää hyppypäivän jälkeen; haasteen näytön ”Poista tulokseni” poistaa ne aiemmin. Kaikki näkevät nimen ja tuloksen taulukossa, saman nimen toistuessa myös kolme koodista muodostettua merkkiä, ja päivän päätyttyä kuka tahansa voi katsoa hypyn. Päivän aikana palvelin laskee koodilla käytetyt yritykset. Verkko-osoitetta käytetään vain pyyntöjen määrän rajoittamiseen, eikä sitä tallenneta. Palvelin ei kysy sähköpostia eikä salasanaa.",
      ],
    },
  },

  install: {
    title: "Peli sovelluksena",
    intro: "Telemarkin voi lisätä puhelimen aloitusnäytölle tai asentaa tietokoneelle.",
    steps: [
      {
        title: "iPhone ja iPad",
        text: "Avaa peli Safarissa, napauta Jaa-painiketta (neliö ja nuoli ylöspäin), valitse ”Lisää Koti-valikkoon” ja vahvista valitsemalla ”Lisää”.",
      },
      {
        title: "Android",
        text: "Avaa Chromen valikko (kolme pistettä) ja valitse ”Asenna ja luo pikakuvake” ja sitten ”Asenna”.",
      },
      {
        title: "Tietokone: Chrome",
        text: "Klikkaa osoiterivin ”Asenna”-kuvaketta tai avaa selaimen valikko, valitse ”Striimaa, tallenna ja jaa” ja sitten ”Asenna sivu sovelluksena…”.",
      },
      {
        title: "Tietokone: Edge",
        text: "Avaa ”Asetukset ja muuta” -valikko, siirry sovelluksiin ja asenna sivusto sovelluksena.",
      },
      {
        title: "Tietokone: Brave",
        text: "Klikkaa osoiterivin asennuskuvaketta.",
      },
      {
        title: "Tietokone: Firefox (Windows: versiosta 143, Microsoftin kaupan versio 150 alkaen)",
        text: "Klikkaa osoiterivin verkkosovelluskuvaketta ja lisää peli tehtäväpalkkiin.",
      },
      {
        title: "Tietokone: Safari (Mac, macOS 14 alkaen)",
        text: "Valitse valikosta ”Tiedosto” ja sitten ”Lisää Dockiin”.",
      },
      {
        title: "Tietokone: muut selaimet",
        text: "Kaikki tietokoneen selaimet eivät asenna sivuja: esimerkiksi Opera ei tee sitä. Peli toimii myös tavallisessa välilehdessä ilman asennusta.",
      },
      {
        title: "Asennuksen jälkeen",
        text: "Peli käynnistyy omasta kuvakkeestaan ilman osoiteriviä ja toimii ilman internetiä. Ensimmäisellä kerralla se tarvitsee yhteyden, jotta se latautuu kokonaan.",
      },
    ],
    storageTitle: "Tila laitteella",
    storageUsed: (size: string) =>
      `Peli, ennätykset, uusinnat ja ladatut tiedostot vievät nyt yhteensä noin ${size} (selaimen mukaan).`,
    storageUnknown: "Tämä selain ei kerro, paljonko tilaa peli vie.",
    storageChecking: "Tarkistetaan…",
    removalTitle: "Pelin poistaminen",
    removal: [
      {
        title: "iPhone ja iPad",
        text: "Paina pelin kuvaketta aloitusnäytöllä pitkään ja poista se.",
      },
      {
        title: "Android",
        text: "Paina pelin kuvaketta pitkään ja poista sovelluksen asennus.",
      },
      {
        title: "Tietokone: Chrome",
        text: "Avaa valikko pelin ikkunassa, valitse ”Poista Telemark” ja sitten ”Poista”.",
      },
      {
        title: "Tietokone: Edge",
        text: "Avaa osoite edge://apps ja poista pelin asennus sieltä.",
      },
      {
        title: "Tietokone: Brave",
        text: "Avaa valikko pelin ikkunassa ja poista sovelluksen asennus, tai avaa osoite brave://apps ja poista peli sieltä.",
      },
      {
        title: "Tietokone: Firefox",
        text: "Klikkaa pelin viimeisessä avoimessa ikkunassa osoiterivin verkkosovelluskuvaketta: peli palaa tavalliseen Firefox-välilehteen ja häviää tehtäväpalkista.",
      },
      {
        title: "Tietokone: Mac",
        text: "Poista Telemark kotikansiosi sovelluskansiosta (Finderissa kotikansio löytyy Siirry-valikosta).",
      },
      {
        title: "Ennätykset ja uusinnat",
        text: "Ennätykset, uusinnat ja ladatut DSJ2-tiedostot voivat jäädä talteen, kun sovellus poistetaan. Ne häviävät, kun poistat tämän sivuston tiedot selaimen asetuksissa.",
      },
    ],
  },

  howTo: {
    title: "Näin hypätään",
    try: "Kokeile",
    steering: "Ohjaus",
    steeringName: {
      mouse: "hiiri ja näppäimistö",
      touch: "kentät V ja O",
      screen: "koko näyttö",
      tilt: "puhelimen kallistus",
    },
    stepTitles: ["Lähtö", "Ponnistus", "Lento", "Telemark", "Tasajalka-alastulo", "Seuraava hyppy", "Valikko"],
    steps: {
      mouse: mouseSteps(true),
      touch: [
        "Kun tuuli on sopiva, kosketat kenttää V ja hyppääjä lähtee liikkeelle. Aikaa lähtöön on 16 sekuntia.",
        "Juuri ennen hyppyrin nokkaa kosketat kenttiä V ja O yhtä aikaa ja nostat sormet ponnistuksen jälkeen. Yhdellä kentällä ponnistus on heikompi.",
        "Liu'utat sormea kentässä V ylös ja alas, niin hyppääjän noja muuttuu. Sormi voi olla paikallaan koko lennon ajan; voit myös nostaa sen ja laskea uudelleen.",
        `${TELEMARK} Juuri ennen maata kosketat kenttää O, mieluiten noin 0,4 sekuntia ennen alastuloa. Heti perään tehty toinen O-kosketus tekee kapean telemarkin; mitä pidempi väli, sitä leveämpi.`,
        "Kun kosketat kenttiä V ja O yhtä aikaa, hyppääjä tulee alas tasajalkaa. Hyvin pitkässä hypyssä se on varmempi tapa, mutta tyylipisteet ovat pienemmät.",
        "Kun pisteet tulevat näkyviin, kosketat kenttää V ja siirryt seuraavaan hyppyyn.",
        "Näytön kulman taukopainike avaa valikon, jossa ovat asetukset ja nämä ohjeet; peli on silloin pysähdyksissä.",
      ],
      tilt: [
        "Kun tuuli on sopiva, kosketat näyttöä ja hyppääjä lähtee liikkeelle. Aikaa lähtöön on 16 sekuntia.",
        "Juuri ennen hyppyrin nokkaa kosketat näyttöä kahdella peukalolla yhtä aikaa ja nostat ne ponnistuksen jälkeen. Yhdellä peukalolla ponnistus on heikompi.",
        "Kallistat puhelinta itseäsi kohti ja itsestäsi poispäin, ja hyppääjän noja muuttuu yhtä paljon kuin puhelin kääntyy. Kun pidät puhelinta paikallaan, noja pysyy samana.",
        `${TELEMARK} Juuri ennen maata kosketat näyttöä yhdellä peukalolla, mieluiten noin 0,4 sekuntia ennen alastuloa. Heti perään laskettu toinen peukalo tekee kapean telemarkin; mitä pidempi väli, sitä leveämpi.`,
        "Kun lasket näytölle kaksi peukaloa yhtä aikaa, hyppääjä tulee alas tasajalkaa. Hyvin pitkässä hypyssä se on varmempi tapa, mutta tyylipisteet ovat pienemmät.",
        "Kun pisteet tulevat näkyviin, kosketat näyttöä ja siirryt seuraavaan hyppyyn.",
        "Näytön kulman taukopainike avaa valikon, jossa ovat asetukset ja nämä ohjeet; peli on silloin pysähdyksissä.",
      ],
    },
    mouseWithoutLetters: mouseSteps(false),
    wholeScreen: {
      flight:
        "Liu'utat peukaloa ylös ja alas missä tahansa näytöllä, niin hyppääjän noja muuttuu. Peukalo voi olla paikallaan koko lennon ajan; voit myös nostaa sen ja laskea uudelleen. Yksi peukalo yksinään vain muuttaa nojaa lennossa.",
      telemark: `${TELEMARK} Pidät yhden peukalon näytöllä ja juuri ennen maata kosketat näyttöä toisella peukalolla, mieluiten noin 0,4 sekuntia ennen alastuloa. Heti perään tehty toinen kosketus samalla peukalolla tekee kapean telemarkin; mitä pidempi väli, sitä leveämpi.`,
    },
    competitionTitle: "Kilpailut",
    competition: [
      {
        title: "Kilpailu",
        text: "Kaksi kierrosta. Toisella hypätään ensimmäisen kierroksen tuloksiin nähden käänteisessä järjestyksessä, joten johtaja hyppää viimeisenä.",
      },
      {
        title: "Maailmancup",
        text: "Useita kilpailuja valituissa mäissä. Sijoituksesta saa cup-pisteitä: 100, 80, 60, 50, 45, 40 ja niin edelleen, aina 15 pisteeseen 16. sijasta. Ensimmäisessä kilpailussa lähtöjärjestys arvotaan, seuraavissa se on cup-tilanteeseen nähden käänteinen: johtaja lähtee viimeisenä ja hyppää keltaisessa liivissä.",
      },
      {
        title: "Joukkuecup",
        text: "Useita joukkuekilpailuja valituissa mäissä. Joukkueen sijoituksesta saa cup-pisteitä: 200, 160, 120 ja 100. Ensimmäisessä mäessä joukkueiden järjestys arvotaan, seuraavissa se on cup-tilanteeseen nähden käänteinen, ja johtavan joukkueen hyppääjät hyppäävät keltaisissa liiveissä.",
      },
      {
        title: "Joukkueet",
        text: "Joukkuekilpailussa voit nimetä kunkin neljästä joukkueesta, antaa nimet sen neljälle hyppääjälle ja valita asun värit: asun viidelle osalle kahdentoista sävyn joukosta, hyppääjän esikatselun kanssa. Nimessä voi olla enintään 16 merkkiä, jotka peli osaa piirtää; muut merkit jätetään pois, ja tyhjäksi jätetty nimi palaa oletukseen. Aloitettu kilpailu säilyttää lähtöhetken nimet ja värit; pelaajan joukkue, jolla ei ole omia värejä, hyppää pelaajan asussa.",
      },
      {
        title: "Tasapisteet cupissa",
        text: "Edellä on hyppääjä tai joukkue, jolla on enemmän voittoja, sitten toisia sijoja ja niin edelleen; jos kaikki on tasan, arpa ratkaisee, kuten FIS-säännöissä. Cupin aikana tasapisteissä olevat jakavat sijan, lopullisissa sijoituksissa jokaisella on oma.",
      },
      {
        title: "Vastustajien alastulo",
        text: "Kilpailun asetuksissa: asetuksella ”kuten DSJ2:ssa” vastustajat valmistautuvat alastuloon aikaisin, kuten alkuperäisessä, ja kaatuvat siksi useammin. Asetuksella ”paranneltu” he tulevat alas myöhemmin, kuten hyvä pelaaja: he kaatuvat harvemmin ja hyppäävät hieman pidemmälle.",
      },
    ],
  },

  offline: {
    readiness: {
      preparing: "Valmistelen peliä toimimaan ilman internetiä.",
      ready: "Valmis pelattavaksi ilman internetiä.",
      unavailable: "Peli ei vielä toimi ilman internetiä.",
    },
    cause: {
      "registration-refused":
        "Selain ei antanut tallentaa peliä (syynä voi olla yksityinen ikkuna tai selaimen asetus).",
      "install-failed": "Pelin tiedostojen tallennus ei onnistunut. Ehkä yhteys puuttuu tai levytila on lopussa.",
      "no-answer": "Selain ei vastannut ajoissa, onko peli tallennettu.",
      incomplete:
        "Osa pelin tiedostoista puuttuu selaimen muistista (ehkä levytila on lopussa tai sivuston tiedot on tyhjennetty).",
    },
    retry: {
      button: "Yritä uudelleen",
      checking: "Tarkistetaan…",
      ready: "Onnistui.",
      unavailable: "Peli ei ole vieläkään valmis.",
    },
    reinstall: {
      button: "Asenna peli uudelleen",
      explanation: "Sivu latautuu uudelleen. Tallennus, ennätykset, uusinnat ja DSJ2-tiedostot säilyvät.",
      reinstalling: "Asennan peliä uudelleen…",
      failed: "Pelin asennus uudelleen ei onnistunut: voit yrittää vielä kerran.",
    },
    detail: (detail: string) => `Lisätiedot: ${detail}`,
    updateWaiting: (version: string | null) =>
      `${version === null ? "Pelistä on uusi versio." : `Pelistä on uusi versio: ${version}.`} Se asentuu, kun suljet pelin kokonaan (kaikki ikkunat, pu|he|li|mes|sa myös so|vel|luk|sen so|vel|lus|vaih|ta|jas|ta) ja käyn|nis|tät sen uudelleen.`,
    updateFound: (version: string | null) =>
      version === null ? "Pelistä on uusi versio." : `Pelistä on uusi versio: ${version}.`,
    slowWay: "Voit myös sulkea kaikki pelin ikkunat ja käyn|nis|tää sen uudelleen.",
    updatedElsewhere:
      "Peli päivittyi toisessa ikkunassa: tässä ikkunassa uusi versio tulee käyttöön uu|del|leen|la|tauk|sen jälkeen.",
    reload: "Lataa uudelleen",
    installNow: "Asenna nyt",
    installing: "Asen|ne|taan…",
    installFailed: "Asennus ei on|nis|tu|nut: voit yrittää vielä kerran.",
    check: {
      normalLabel: (version: string) => `Tarkista päivitykset: versio ${version}`,
      currentText: (version: string) => `${version}, uusin`,
      currentLabel: (version: string) => `Tarkista uudelleen: versio ${version} on uusin`,
      waitingText: (version: string | null) => (version === null ? "uusi versio" : `uusi ${version}`),
      waitingLabel: (version: string | null) =>
        version === null ? "Avaa: pelistä on uusi versio" : `Avaa: uusi versio ${version} on saatavilla`,
      checking: "Tarkistetaan…",
      found: "Pelistä on uusi versio. Lataan sen.",
      downloadFailed: "Uuden version lataus ei onnistunut: voit yrittää myöhemmin.",
      saving: "Peliä tallennetaan vielä.",
      unreachable: "Ei yhteyttä: tarkistus ei onnistu nyt.",
      unsaved: "Peliä ei ole vielä tallennettu: ensin ”Yritä uudelleen”.",
      unavailable: "Tämä selain ei anna tarkistaa.",
    },
    updateDialog: {
      title: "Uusi versio",
      body: (current: string) =>
        `Sinulla on ${current}. Peli latautuu uudelleen. Tallennukset, ennätykset ja uusinnat säilyvät.`,
      installButton: "Päivitä",
      whatsNew: "Mitä uutta",
      later: "Myöhemmin",
      close: "Sulje",
    },
  },

  jumpScreen: {
    pause: "Tauko ja asetukset",
    pauseTitle: "Tauko",
    menuName: "Hypyn valikko",
    pauseKey: "esc: tauko",
    pauseKeyName: "esc: tauko, tauko ja asetukset",
    canvas: (hillLabel: string, controls: ControlScheme, contest = false, letters = true) => {
      const next = contest ? "jatka" : "uudestaan";
      const how = {
        mouse: `Hiiren vasen painike${letters ? " tai Z" : ""}: lähtö; molemmat painikkeet${letters ? " tai Z ja X" : ""}: ponnistus; hiiri tai nuolet: noja; painike juuri ennen maata: telemark; nopeasti toinen painike: kapea telemark; molemmat yhtä aikaa: tasajalka-alastulo; hypyn jälkeen vasen painike${contest || !letters ? "" : " tai R"}: ${next}${letters ? "; P: uusinta; S: hypyn säilytys" : ""}; uusinnassa välilyönti tai klikkaus: tauko; Esc: valikko, asetukset ja ohjeet.`,
        touch: `Kenttä V: lähtö ja noja sormea liu'uttamalla; kentät V ja O yhtä aikaa: ponnistus; kenttä O juuri ennen maata: telemark; nopeasti toinen O: kapea telemark; kentät V ja O yhtä aikaa: tasajalka-alastulo; hypyn jälkeen kenttä V: ${next}; uusinnassa kuvan kosketus: tauko; taukopainike: valikko, asetukset ja ohjeet.`,
        screen: `Näytön kosketus: lähtö; kaksi peukaloa yhtä aikaa: ponnistus; peukalon liu'utus: noja; yksi peukalo näytöllä ja toinen juuri ennen maata: telemark; nopeasti uusi kosketus: kapea telemark; kaksi peukaloa yhtä aikaa: tasajalka-alastulo; hypyn jälkeen näytön kosketus: ${next}; uusinnassa kuvan kosketus: tauko; taukopainike: valikko, asetukset ja ohjeet.`,
        tilt: `Näytön kosketus: lähtö; kaksi peukaloa yhtä aikaa: ponnistus; puhelimen kallistus: noja; yksi peukalo juuri ennen maata: telemark; nopeasti toinen peukalo: kapea telemark; kaksi peukaloa yhtä aikaa: tasajalka-alastulo; hypyn jälkeen näytön kosketus: ${next}; uusinnassa kuvan kosketus: tauko; taukopainike: valikko, asetukset ja ohjeet.`,
      };
      return `Hyppy, mäki ${hillLabel}. ${how[controls]}`;
    },
    resume: "Palaa peliin",
    continue: "Jatka",
    held: (touch: boolean) => `Tauko. ${touch ? "Kosketuksen" : "Klikkauksen"} jälkeen hyppy jatkuu.`,
    resumeKey: " (Esc)",
    again: "Uudelleen",
    againKey: " (R)",
    watchKey: " (P)",
    keepKey: " (S)",
    changeHill: "Vaihda mäkeä",
    scenery: "Maisema",
    exit: "Päävalikko",
    replay: {
      watch: "Katso viimeisin hyppy",
      speed: (speed: string) => `Nopeus: ${speed}`,
      fromStart: "Alusta",
      end: "Palaa hyppäämään",
      resume: "Palaa uusintaan",
      other: "Palaa uusintoihin",
      jumpHere: "Hyppää tästä mäestä",
      keepLast: "Säilytä viimeisin hyppy",
      notYet: "Voit katsoa ja säilyttää hypyn, kun hyppääjä pysähtyy loppuliu'ussa.",
      position: "Uusinnan kohta",
      positionValue: (now: string, total: string) => `${now} s / ${total} s`,
      positionShort: (now: string, total: string) => `${now} / ${total}\u00a0s`,
      positionAt: (seconds) => `${seconds} s`,
      keptLast: "Viimeisin hyppy on säilytetty näkymässä ”Uusinnat”.",
      alreadyKept: "Tämä hyppy on jo säilytetty.",
    },
    tiltQuestion: "Säädetäänkö hyppääjän nojaa puhelinta kallistamalla? Selain pyytää luvan liiketunnistimeen.",
    tiltYes: "Kyllä, kallistamalla",
    tiltNo: "Ei, sormella",
    tiltNoSensor: "Puhelin ei ilmoita kallistusta: tällä kertaa noja säädetään sormella.",
    turnLandscape: "Kun käännät puhelimen vaakaan, hypylle jää enemmän tilaa.",
    padKey: { left: "V", right: "O" },
    padName: (label: string, shown: readonly string[]) => `${label}. ${shown.join(", ")}`,
    leftPadHints: ["Nojaa", "liu'uta sormea"],
    rightPadHints: ["Laskeudu", "1 sormi: telemark, 2: molemmat jalat"],
    leftPadTilt: "Näytön vasen puoli: ensimmäinen peukalo näytöllä on vasen painike, toinen on oikea",
    leftPad: "Vasen painike: lähtö ja ponnistus; lennossa liu'utus pystysuunnassa säätää hyppääjän nojaa",
    rightPadTilt: "Näytön oikea puoli: ensimmäinen peukalo näytöllä on vasen painike, toinen on oikea",
    rightPad: "Oikea painike: ponnistus yhdessä vasemman kanssa; lennossa telemark, vasemman kanssa tasajalka-alastulo",
  },

  announcement: {
    jumpStarted: "Hyppy alkoi.",
    replayStarted: "Hypyn uusinta. Kuvan klikkaus tai kosketus: tauko, Esc: valikko.",
    replayOver: {
      own: "Uusinta päättyi. Kuvan klikkaus tai kosketus: uusi hyppy.",
      original: "Uusinta päättyi. Kuvan klikkaus tai kosketus: valikko.",
    },
    replayReady: {
      mouse: "Näppäin P näyttää hypyn ja S säilyttää sen.",
      touch: "Voit katsoa ja säilyttää hypyn valikossa.",
      tilt: "Voit katsoa ja säilyttää hypyn valikossa.",
    },
    nextJump: {
      mouse: "Vasen painike tai R: uudestaan.",
      mouseWithoutLetters: "Vasen painike: uudestaan.",
      touch: "Kenttä V: uudestaan.",
      tilt: "Näytön kosketus: uudestaan.",
    },
    contestNext: {
      mouse: "Vasen painike: jatka.",
      touch: "Kenttä V: jatka.",
      tilt: "Näytön kosketus: jatka.",
    },
    contestOver: "Kuvan klikkaus tai kosketus: jatka.",
    record: "Uusi ennätys tällä laitteella.",
    disqualified: (reason: string) => `Hylkäys: ${reason}`,
    distance: (distance: string) => `${distance} metriä`,
    landing: (distance: string) => `Alastulo: ${distance}`,
    fall: (distance: string) => `Kaatuminen: ${distance}`,
    notes: (notes: string) => `Tyylipisteet: ${notes}.`,
    points: (points: string) => `Tulos: ${points} pistettä.`,
  },

  hud: {
    playerName: "PELAAJA 1",
    newRecord: "UUSI ENNÄTYS TÄLLÄ LAITTEELLA!",
    recordNew: (distance: string) => `UUSI: ${distance} ｍ`,
    recordOld: (distance, author) =>
      author !== undefined && author !== "" ? `VANHA: ${distance} m, ${author}` : `VANHA: ${distance} m`,
    recordSave: {
      saving: "TALLENNETAAN...",
      saved: "TALLENNETTU",
      visit: "HÄVIÄÄ, KUN SIVU SULJETAAN",
      failed: "TALLENNUS EI ONNISTUNUT",
    },
    startIn: (seconds) => `Aloitus: ${seconds} s`,
    neededToLead: (points: string, distance: string) => `KÄRKEEN: ${points} ｐ (= ${distance} ｍ)`,
    contestFirst: (distance, points) => `Hyppy 1: ${distance}, ${points}`,
    contestSum: (points) => `Yhteensä ${points} p`,
    contestPlace: (place, jumps) => `${place}. sija ${jumps} hypyn jälkeen`,
    contestTotal: (points: string, place: number) => `${points} (${place})`,
    disqualified: (reason: string) => `HYL. ${reason}`,
    distance: (distance: string) => `${distance}\u2009ｍ`,
    speed: (speed: string) => `${speed}\u2009ｋｍ／ｈ`,
    points: (points: string) => `${points}\u2009ｐ`,
    replay: (speed: string) => `UUSINTA ${speed}`,
    replayPaused: (speed: string) => `UUSINTA ${speed}: TAUKO`,
    phase: {
      crash: "KAATUMINEN",
      gate: "PUOMI",
      inrun: "VAUHTIMÄKI",
      takeoff: "PONNISTUS",
      flight: "LENTO",
      landing: "ALASTULO",
      outrun: "LOPPULIUKU",
    },
    prompts: {
      mouse: {
        replay: "KLIKKAA: TAUKO   ESC: VALIKKO",
        replayMenu: "KLIKKAA: VALIKKO",
        nextJump: "KLIKKAA: UUDESTAAN   ESC: VALIKKO",
        onward: "KLIKKAA: JATKA   ESC: VALIKKO",
        replayReady: "P: KATSO · S: SÄILYTÄ",
        start: "VASEN PAINIKE: LÄHTÖ",
        takeoff: "MOLEMMAT PAINIKKEET NOKALLA",
        lean: "HIIRI: NOJA",
        telemark: "PAINIKE JUURI ENNEN MAATA: TELEMARK",
        width: "NOPEASTI TOINEN PAINIKE: KAPEA TELEMARK",
        twoFeet: "MOLEMMAT YHTÄ AIKAA: TASAJALKA",
      },
      touch: {
        replay: "KOSKETA KUVAA: TAUKO",
        replayMenu: "KOSKETA KUVAA: VALIKKO",
        nextJump: "V: UUDESTAAN",
        onward: "V: JATKA",
        replayReady: "VALIKOSSA: KATSO TAI SÄILYTÄ HYPPY",
        start: "Voit aloittaa",
        takeoff: "V+O NOKALLA: PONNISTUS",
        lean: "LIU'UTA KENTÄSSÄ V: NOJA",
        telemark: "O JUURI ENNEN MAATA: TELEMARK",
        width: "NOPEASTI TAAS O: KAPEA TELEMARK",
        twoFeet: "V+O: TASAJALKA",
      },
      screen: {
        lean: "LIU'UTA PEUKALOA: NOJA",
        telemark: "TOINEN PEUKALO ENNEN MAATA: TELEMARK",
        width: "NOPEASTI UUDESTAAN: KAPEA TELEMARK",
      },
      tilt: {
        replay: "KOSKETA KUVAA: TAUKO",
        replayMenu: "KOSKETA KUVAA: VALIKKO",
        nextJump: "KOSKETA NÄYTTÖÄ: UUDESTAAN",
        onward: "KOSKETA NÄYTTÖÄ: JATKA",
        replayReady: "VALIKOSSA: KATSO TAI SÄILYTÄ HYPPY",
        start: "Voit aloittaa",
        takeoff: "KAKSI PEUKALOA NOKALLA: PONNISTUS",
        lean: "KALLISTA PUHELINTA: NOJA",
        telemark: "PEUKALO JUURI ENNEN MAATA: TELEMARK",
        width: "NOPEASTI TOINEN: KAPEA TELEMARK",
        twoFeet: "KAKSI PEUKALOA YHTÄ AIKAA: TASAJALKA",
      },
    },
  },

  diagnostics: {
    rate: (framesPerS: string, versionLabel: string) => `${framesPerS} r/s · ${versionLabel}`,
    interval: (spread: string) => `ruutu ${spread} ms`,
    cost: (sim: string, draw: string) => `sim. ${sim} · piirto ${draw} ms`,
    losses: (dropped: string, long: number) => `hukatut askeleet ${dropped} · pitkät ruudut ${long}`,
  },
};
