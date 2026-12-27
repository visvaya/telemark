import { afterEach, describe, expect, it } from "vitest";
import { PHASE } from "../sim/jump-logic";
import { messages as ja } from "../text/locales/ja";
import { messages as pl } from "../text/locales/pl";
import { setTexts } from "../text/ui-text";
import { replayOverAnnouncement, resultAnnouncement, touchdownAnnouncement } from "./jump-announcement";

const judges = [16, 16.5, 16, 15.5, 16].map((note) => ({ note, counted: true, showFrame: 0 }));
const clean = { distanceM: 67.37999725341797, fallType: 0, points: 62, judges, phase: PHASE.flight };
const mouse = { newRecord: false, controls: "mouse", pointsRule: "dsj2" } as const;

describe("jump announcements", () => {
  afterEach(() => {
    setTexts("pl", pl);
  });

  it("joins the parts with the punctuation of the language shown", () => {
    setTexts("ja", ja);
    const { notes, sentenceEnd, sentenceGap } = ja.punctuation;
    const marks = ["16.0", "16.5", "16.0", "15.5", "16.0"].join(notes);
    expect(resultAnnouncement(clean, mouse)).toBe(
      [
        `${ja.announcement.landing(ja.announcement.distance("67.38"))}${sentenceEnd}`,
        ja.announcement.notes(marks),
        ja.announcement.points("62.0"),
        ja.announcement.replayReady.mouse,
        ja.announcement.nextJump.mouse,
      ].join(sentenceGap),
    );
  });

  it("announces a clean landing with its distance", () => {
    expect(touchdownAnnouncement(clean)).toBe("Lądowanie: 67,38 metra.");
  });

  it("announces a new hill record together with the distance", () => {
    expect(touchdownAnnouncement(clean, true)).toBe("Lądowanie: 67,38 metra. Nowy rekord na tym urządzeniu.");
    expect(touchdownAnnouncement(clean, false)).toBe("Lądowanie: 67,38 metra.");
  });

  it("announces a fall with its distance", () => {
    expect(touchdownAnnouncement({ distanceM: 67.31, fallType: 4, phase: PHASE.flight })).toBe("Upadek: 67,31 metra.");
  });

  it("announces a disqualification when there is no distance, with why it happened", () => {
    expect(touchdownAnnouncement({ distanceM: 0, fallType: 0, phase: PHASE.gate })).toBe(
      "Dyskwalifikacja: minął czas na start.",
    );
    expect(touchdownAnnouncement({ distanceM: 0, fallType: 2, phase: PHASE.gate })).toBe(
      "Dyskwalifikacja: minął czas na start.",
    );
    expect(touchdownAnnouncement({ distanceM: 0, fallType: 2, phase: PHASE.crash })).toBe(
      "Dyskwalifikacja: za wczesne wybicie.",
    );
  });

  it("reads the outcome, the notes, the points and the way to jump again", () => {
    expect(resultAnnouncement(clean, mouse)).toBe(
      "Lądowanie: 67,38 metra. Noty: 16,0; 16,5; 16,0; 15,5; 16,0. Wynik: 62,0 punktu. Skok obejrzysz klawiszem P i zachowasz klawiszem S. Lewy przycisk albo R: jeszcze raz.",
    );
  });

  it("names no letter key once the shortcuts are off, and sends to the menu instead", () => {
    expect(resultAnnouncement(clean, { ...mouse, letterShortcuts: false })).toBe(
      "Lądowanie: 67,38 metra. Noty: 16,0; 16,5; 16,0; 15,5; 16,0. Wynik: 62,0 punktu. Skok obejrzysz i zachowasz w menu. Lewy przycisk: jeszcze raz.",
    );
    expect(resultAnnouncement(clean, { ...mouse, letterShortcuts: true })).toBe(resultAnnouncement(clean, mouse));
  });

  it("mentions a new record and names the touch zone on touch screens", () => {
    expect(resultAnnouncement(clean, { newRecord: true, controls: "touch", pointsRule: "dsj2" })).toBe(
      "Lądowanie: 67,38 metra. Noty: 16,0; 16,5; 16,0; 15,5; 16,0. Wynik: 62,0 punktu. Nowy rekord na tym urządzeniu. Skok obejrzysz i zachowasz w menu. Pole L: jeszcze raz.",
    );
    // With tilt steering there are no zones to name.
    expect(resultAnnouncement(clean, { newRecord: false, controls: "tilt", pointsRule: "dsj2" })).toBe(
      "Lądowanie: 67,38 metra. Noty: 16,0; 16,5; 16,0; 15,5; 16,0. Wynik: 62,0 punktu. Skok obejrzysz i zachowasz w menu. Dotknięcie ekranu: jeszcze raz.",
    );
  });

  it("reads a fall with the lowered notes", () => {
    const fallen = { ...clean, fallType: 4, points: 23.5, judges: judges.map((judge) => ({ ...judge, note: 2.5 })) };
    expect(resultAnnouncement(fallen, mouse)).toBe(
      "Upadek: 67,38 metra. Noty: 2,5; 2,5; 2,5; 2,5; 2,5. Wynik: 23,5 punktu. Skok obejrzysz klawiszem P i zachowasz klawiszem S. Lewy przycisk albo R: jeszcze raz.",
    );
  });

  it("reads a replay that is over with the result it had and what a press of the picture does now", () => {
    expect(replayOverAnnouncement(clean, true, "own", "dsj2")).toBe(
      "Lądowanie: 67,38 metra. Noty: 16,0; 16,5; 16,0; 15,5; 16,0. Wynik: 62,0 punktu. Nowy rekord na tym urządzeniu. Koniec powtórki. Kliknięcie albo dotknięcie obrazu: nowy skok.",
    );
    expect(replayOverAnnouncement(clean, false, "original", "dsj2")).toBe(
      "Lądowanie: 67,38 metra. Noty: 16,0; 16,5; 16,0; 15,5; 16,0. Wynik: 62,0 punktu. Koniec powtórki. Kliknięcie albo dotknięcie obrazu: menu.",
    );
  });

  it("tells in a competition that a press goes on to the next jumper", () => {
    expect(resultAnnouncement(clean, { ...mouse, contest: true })).toBe(
      "Lądowanie: 67,38 metra. Noty: 16,0; 16,5; 16,0; 15,5; 16,0. Wynik: 62,0 punktu. Skok obejrzysz klawiszem P i zachowasz klawiszem S. Lewy przycisk: dalej.",
    );
    expect(replayOverAnnouncement(clean, false, "contest", "dsj2")).toBe(
      "Lądowanie: 67,38 metra. Noty: 16,0; 16,5; 16,0; 15,5; 16,0. Wynik: 62,0 punktu. Kliknięcie albo dotknięcie obrazu: dalej.",
    );
  });

  it("reads the points to the hundredth where the jump counts them so", () => {
    const exact = { ...clean, points: Math.fround(101.53) };
    expect(resultAnnouncement(exact, { ...mouse, pointsRule: "centimetre" })).toContain("Wynik: 101,53 punktu.");
    expect(replayOverAnnouncement(exact, false, "own", "centimetre")).toContain("Wynik: 101,53 punktu.");
  });

  it("leaves the notes out of a disqualification and says why", () => {
    const timedOut = { ...clean, distanceM: 0, points: -120, phase: PHASE.gate };
    expect(resultAnnouncement(timedOut, mouse)).toBe(
      "Dyskwalifikacja: minął czas na start. Wynik: -120,0 punktu. Skok obejrzysz klawiszem P i zachowasz klawiszem S. Lewy przycisk albo R: jeszcze raz.",
    );
    expect(resultAnnouncement({ ...timedOut, phase: PHASE.outrun }, mouse)).toContain(
      "Dyskwalifikacja: za wczesne wybicie.",
    );
  });

  it("announces 0 points for a disqualified competition jump under the fis rule", () => {
    const timedOut = { ...clean, distanceM: 0, points: -120, phase: PHASE.gate };
    expect(resultAnnouncement(timedOut, { ...mouse, contest: true, disqualification: "fis" })).toBe(
      "Dyskwalifikacja: minął czas na start. Wynik: 0,0 punktu. Skok obejrzysz klawiszem P i zachowasz klawiszem S. Lewy przycisk: dalej.",
    );
  });

  it("announces no negative points for a short jump under the fis rule, and keeps them in training", () => {
    const short = { ...clean, distanceM: 22.5, points: -41.5 };
    expect(resultAnnouncement(short, { ...mouse, contest: true, disqualification: "fis" })).toContain(
      "Wynik: 0,0 punktu.",
    );
    expect(resultAnnouncement(short, { ...mouse, contest: true, disqualification: "original" })).toContain(
      "Wynik: -41,5 punktu.",
    );
    expect(resultAnnouncement(short, mouse)).toContain("Wynik: -41,5 punktu.");
  });

  it("names a tap on the screen for the next jump when a finger steers on the whole screen", () => {
    const screen = { ...mouse, controls: "screen" } as const;
    expect(resultAnnouncement(clean, screen)).toContain("Dotknięcie ekranu: jeszcze raz.");
    expect(resultAnnouncement(clean, { ...screen, contest: true })).toContain("Dotknięcie ekranu: dalej.");
  });
});
