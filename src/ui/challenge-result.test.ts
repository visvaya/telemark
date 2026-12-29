import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DayTable } from "../challenge/protocol";
import { UI_TEXT } from "../text/ui-text";
import { ChallengeResult } from "./challenge-result";
import { challenge, DAY } from "./test-support/challenge-fixture";
import { lastOn } from "./use-challenge";

const jump = { day: DAY, result: { distanceM: 97.25, points: 118.5, fell: false }, seed: 1, inputs: [], name: "Ala" };

function result(change: Partial<Parameters<typeof ChallengeResult>[0]> = {}): string {
  return renderToStaticMarkup(
    createElement(ChallengeResult, {
      challenge: challenge({ last: jump }),
      table: null,
      day: DAY,
      halfMetres: false,
      outcomeId: "outcome",
      tableSection: null,
      onJump: () => undefined,
      canStart: true,
      onReloadTable: () => undefined,
      onDismiss: () => undefined,
      onTable: () => undefined,
      onWatch: () => undefined,
      onMenu: () => undefined,
      ...change,
    }),
  );
}

describe("the result of a challenge jump", () => {
  it("shows the distance and points measured on the device when the table did not load", () => {
    const shown = result();
    expect(shown).toContain("97,25\u00a0m");
    expect(shown).toContain("118,50");
    expect(shown).toContain(UI_TEXT.challenge.bestJump);
  });

  it("keeps the status region for copying in place before its note arrives", () => {
    const shown = result();
    expect(shown).toContain('<p class="note" role="status"></p>');
  });

  it("offers the next jump as its main action, with the attempt number, while attempts are left", () => {
    const shown = result();
    expect(shown).toMatch(
      /<button[^>]*class="row pixel-button main-action"[^>]*>.*?Skacz.*?próba 2 z 3.*?<\/button>/su,
    );
    expect(shown).toContain(UI_TEXT.challenge.tableOfDay);
    expect(shown).toContain(UI_TEXT.challenge.backToChallenge);
  });

  it("shows the distance alone large and the fall with the points and the place in the line under it", () => {
    const fell = { distanceM: 97.25, points: 118.5, fell: true };
    const shown = result({
      challenge: challenge({
        last: { ...jump, result: fell },
        sending: { at: "sent", day: DAY, result: { ...fell, place: 2, attemptsLeft: 2 } },
      }),
    });
    const distance = /<p class="challenge-best-distance">([^<]*)<\/p>/u.exec(shown)?.[1];
    const line = /<p class="challenge-result-line">([^<]*)<\/p>/u.exec(shown)?.[1];
    expect(distance).toBe("97,25\u00a0m");
    expect(line).toBe("upadek, 118,50\u00a0pkt, 2. miejsce");
    expect(shown).toContain("<td>upadek</td>");
    expect(shown).not.toContain("(upadek)");
  });

  it("shows the lower count when the table knows of fewer attempts left than the sent jump", () => {
    const table: DayTable = {
      day: DAY,
      firstDay: DAY,
      endsAtMs: 0,
      replaysFromMs: 0,
      hillId: "own-3",
      attemptsLeft: 0,
      playerCount: 1,
      rows: [],
    };
    const shown = result({
      table,
      challenge: challenge({
        last: jump,
        sending: {
          at: "sent",
          day: DAY,
          result: { distanceM: 97.25, points: 118.5, fell: false, place: 1, attemptsLeft: 2 },
        },
      }),
    });
    expect(shown).toContain("dzisiejsze próby są już wykorzystane");
    expect(shown).not.toContain(">Skacz<");
  });

  it("offers the table as the main action once no attempt is left", () => {
    const shown = result({
      challenge: challenge({
        last: jump,
        sending: {
          at: "sent",
          day: DAY,
          result: { distanceM: 97.25, points: 118.5, fell: false, place: 2, attemptsLeft: 0 },
        },
      }),
    });
    expect(shown).not.toContain(">Skacz<");
    expect(shown).toMatch(
      new RegExp(`<button[^>]*class="row pixel-button main-action"[^>]*>${UI_TEXT.challenge.tableOfDay}`, "u"),
    );
  });
});

describe("the last jump of a day", () => {
  it("is shown only on its own day", () => {
    const today = challenge({ last: jump });
    expect(lastOn(today, DAY)).toBe(today.last);
    expect(lastOn(today, "2027-01-14")).toBeNull();
    expect(lastOn(challenge({ last: null }), DAY)).toBeNull();
  });
});
