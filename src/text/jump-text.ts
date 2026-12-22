/** Texts of the jump picture and what a screen reader hears during a jump. */

/** What a screen reader hears during a jump. */
export const announcement = {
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
export const hud = {
  playerName: "GRACZ 1",
  newRecord: "NOWY REKORD NA TYM URZĄDZENIU!",
  /** Under the line about a new record, as the original writes them: the new distance and the one it beat. */
  recordNew: (distance: string) => `NOWY: ${distance} ｍ`,
  recordOld: (distance: string) => `STARY: ${distance} ｍ`,
  /** Under the distances: whether the record is stored on the device. */
  recordSave: {
    saving: "ZAPISUJĘ...",
    saved: "ZAPISANY",
    visit: "ZNIKNIE PO ZAMKNIĘCIU STRONY",
    failed: "NIE UDAŁO SIĘ GO ZAPISAĆ",
  },
  /** In a competition, on the gate: the points that would equal the leader, and the distance they take. */
  neededToLead: (points: string, distance: string) => `DO PROWADZENIA: ${points} ｐｋｔ (= ${distance} ｍ)`,
  /** In a competition, after the jump: the total so far and the place after this jump. */
  contestTotal: (points: string, place: number) => `${points} (${place})`,
  /** The bar's word for a disqualified jump: why, and in a competition what it counts. */
  disqualified: (reason: string, points: string | null) =>
    points === null ? `DYSKW. ${reason}` : `DYSKW. ${reason} · ${points}`,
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
      /** Under the prompt for the next jump, once the jumper stands still and the jump can be watched and kept. */
      replayReady: "P: OBEJRZYJ · S: ZACHOWAJ",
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
      replayReady: "W MENU: OBEJRZYJ ALBO ZACHOWAJ SKOK",
      start: "L: START",
      takeoff: "L+P NA PROGU: WYBICIE",
      lean: "PRZECIĄGAJ W POLU L: POCHYLENIE",
      telemark: "P TUŻ NAD ZIEMIĄ: TELEMARK",
      width: "SZYBKO ZNOWU P: WĄSKI TELEMARK",
      twoFeet: "L+P: NA DWIE NOGI",
    },
    tilt: {
      replay: "DOTKNIJ OBRAZU: PAUZA",
      replayMenu: "DOTKNIJ OBRAZU: MENU",
      nextJump: "DOTKNIJ EKRANU: JESZCZE RAZ",
      replayReady: "W MENU: OBEJRZYJ LUB ZACHOWAJ SKOK",
      start: "DOTKNIJ EKRANU: START",
      takeoff: "DWA KCIUKI NA PROGU: WYBICIE",
      lean: "PRZECHYLAJ TELEFON: POCHYLENIE",
      telemark: "KCIUK TUŻ NAD ZIEMIĄ: TELEMARK",
      width: "SZYBKO DRUGI: WĄSKI TELEMARK",
      twoFeet: "DWA KCIUKI NARAZ: NA DWIE NOGI",
    },
  },
} as const;
