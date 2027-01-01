import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS, currentJumper, type JumpScore } from "../../game/competition";
import { competitionOf, startRun, withNextRound, withScore, type CompetitionRun } from "../../game/competition-run";
import { OWN_HILLS } from "../../game/hill-choice";
import { UI_TEXT } from "../../text/ui-text";
import { SharedDeviceApp } from "./shared-device-entry";

const hill = OWN_HILLS[0];
const nothing = () => undefined;

/** A finished competition of two players against `rivals` computer jumpers, each jump as `jump` says. */
function finished(rivals: number, jump: (competitor: number) => JumpScore): CompetitionRun {
  if (!hill) throw new Error("no hill");
  const D = DEFAULT_COMPETITION_SETTINGS;
  const settings = {
    ...D,
    players: D.players.map((_on, slot) => slot < 2),
    cpus: D.cpus.map((cpu, slot) => ({ ...cpu, on: slot < rivals })),
    watchCpu: true,
  };
  let run = startRun([hill], settings, 7, () => 1, "centimetre");
  if (run === null) throw new Error("no run");
  while (!competitionOf(run).finished) {
    run = withScore(withNextRound(run), jump(currentJumper(competitionOf(run)) ?? 0));
  }
  return run;
}

const resultMarkup = (run: CompetitionRun): string =>
  renderToStaticMarkup(
    createElement(SharedDeviceApp, {
      stage: "result",
      run,
      halfMetres: false,
      focusOnEntry: false,
      focusId: null,
      onFocusReturned: nothing,
      onJump: nothing,
      onOpenTable: nothing,
      onLeave: nothing,
      onAgain: nothing,
      onChangePlayers: nothing,
      onChangeHill: nothing,
      onMenu: nothing,
      onBack: nothing,
    }),
  );

const winnerOf = (markup: string) => /<h2 class="contest-result-winner"[^>]*>(.*?)<\/h2>/u.exec(markup)?.[1];
const markedRows = (markup: string) => markup.split('class="contest-row contest-player"').length - 1;

describe("the result of a competition of players who share a device", () => {
  // The button that saves to a file asks what kind of pointer the device has.
  beforeAll(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: nothing, removeEventListener: nothing }));
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it("names nobody under the winner when everybody is disqualified, and says there were no jumps", () => {
    const markup = resultMarkup(finished(0, () => ({ distanceM: 0, points: 0, fell: false })));
    expect(winnerOf(markup)).toBe(UI_TEXT.sharedDevice.noJumps);
  });

  it("holds the rivals in its table and marks the players among them", () => {
    const markup = resultMarkup(finished(8, (competitor) => ({ distanceM: 90, points: competitor, fell: false })));
    expect(markup.split('<th role="rowheader"').length - 1).toBe(10);
    expect(markedRows(markup)).toBe(2);
  });

  it("marks no row where everybody is a player, and keeps the way to save the contest to a file", () => {
    const markup = resultMarkup(finished(0, () => ({ distanceM: 90, points: 100, fell: false })));
    expect(markedRows(markup)).toBe(0);
    expect(markup).toContain(UI_TEXT.competition.saveToFile);
  });
});
