import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DayTable, TableRow } from "../challenge/protocol";
import { UI_TEXT } from "../text/ui-text";
import { asServerKeeps, withAttempt, withoutAttempt } from "./challenge-attempts";
import { ChallengeResult } from "./challenge-result";
import { formatDistance } from "./number-text";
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

const tableOf = (rows: readonly TableRow[], attemptsLeft = 2): DayTable => ({
  day: DAY,
  firstDay: DAY,
  endsAtMs: 0,
  replaysFromMs: 0,
  hillId: "own-3",
  attemptsLeft,
  playerCount: rows.length,
  rows,
});

const ownRow = (place: number, distanceM = 97.25, points = 118.5): TableRow => ({
  id: 1,
  place,
  name: "Ala",
  tag: null,
  distanceM,
  points,
  fell: false,
  own: true,
});

const distanceText = (metres: number): string => UI_TEXT.replays.distance(formatDistance(metres, false), false);

describe("the place of a challenge result", () => {
  const sent = {
    at: "sent" as const,
    day: DAY,
    atMs: 200,
    result: { distanceM: 97.25, points: 118.5, fell: false, place: 2, attemptsLeft: 2 },
  };

  it("comes from the server's answer while the table is older", () => {
    const shown = result({
      challenge: challenge({ last: jump, sending: sent }),
      table: tableOf([ownRow(5)]),
      tableAtMs: 100,
    });
    expect(shown).toContain(UI_TEXT.challenge.resultPlace(2));
    expect(shown).not.toContain(UI_TEXT.challenge.resultPlace(5));
  });

  it("comes from the table when the table loaded after the answer, and no place when it knows none", () => {
    const afterTable = result({
      challenge: challenge({ last: jump, sending: sent }),
      table: tableOf([ownRow(5)]),
      tableAtMs: 300,
    });
    expect(afterTable).toContain(UI_TEXT.challenge.resultPlace(5));
    expect(afterTable).not.toContain(UI_TEXT.challenge.resultPlace(2));
    const withoutOwn = result({
      challenge: challenge({ last: jump, sending: sent }),
      table: tableOf([]),
      tableAtMs: 300,
    });
    expect(withoutOwn).not.toContain(UI_TEXT.challenge.resultPlace(2));
  });
});

describe("the attempts of the day", () => {
  it("take the number the server gave when the attempt started after one was left before its end", () => {
    const offlineJump = { ...jump, result: { distanceM: 96, points: 115, fell: false } };
    const shown = result({
      challenge: challenge({
        last: offlineJump,
        attempts: { [DAY]: [{ attempt: "a", number: 2, result: offlineJump.result }] },
        sending: { at: "waiting", day: DAY, error: "offline" },
      }),
      table: tableOf([], 2),
    });
    expect(shown).toContain(UI_TEXT.challenge.attemptBest(2));
    expect(shown).toMatch(/próba 3 z 3/u);
    expect(shown).toContain(`pozostało prób: 1`);
    expect(shown).not.toContain("próba 2 z 3");
  });

  it("take the number the server gave when the attempt started after a reload", () => {
    const offlineJump = { ...jump, result: { distanceM: 96, points: 115, fell: false } };
    const shown = result({
      challenge: challenge({
        last: offlineJump,
        attempts: { [DAY]: [{ attempt: "a", number: 3, result: offlineJump.result }] },
        sending: { at: "waiting", day: DAY, error: "offline" },
      }),
      table: tableOf([], 1),
    });
    expect(shown).toContain(UI_TEXT.challenge.attemptBest(3));
    expect(shown).toContain("dzisiejsze próby są już wykorzystane");
    expect(shown).not.toContain(">Skacz<");
  });
});

describe("a jump scored on the device in single precision", () => {
  const scored = { distanceM: Math.fround(85.36), points: Math.fround(108.22), fell: false };
  const accepted = { distanceM: 85.36, points: 108.22, fell: false };
  const answer = (place: number) => ({
    at: "sent" as const,
    day: DAY,
    atMs: 200,
    result: { ...accepted, place, attemptsLeft: 2 },
  });
  const ref = { day: DAY, attempt: "a" };
  const kept = asServerKeeps(scored);

  it("has the place and the mark of the best that the server's hundredths give it", () => {
    expect(scored.points).not.toBe(accepted.points);
    expect(kept).toEqual(accepted);
    const shown = result({
      challenge: challenge({
        last: { ...jump, result: kept },
        attempts: withAttempt({}, ref, 3, kept),
        sending: answer(2),
      }),
    });
    expect(shown).toContain(UI_TEXT.challenge.resultPlace(2));
    expect(shown).toContain(UI_TEXT.challenge.attemptBest(1));
  });

  it("keeps the place of the day's best jump after a worse one", () => {
    const first = { distanceM: 97.25, points: 118.5, fell: false };
    const shown = result({
      challenge: challenge({
        last: { ...jump, result: kept },
        attempts: withAttempt(withAttempt({}, { day: DAY, attempt: "b" }, 3, first), ref, 2, kept),
        sending: answer(4),
      }),
    });
    expect(shown).toContain(distanceText(97.25));
    expect(shown).toContain(UI_TEXT.challenge.resultPlace(4));
  });
});

describe("a jump the server refused for good", () => {
  it("is no attempt of the day once the next one is made", () => {
    const refused = { distanceM: 120.5, points: 125, fell: false };
    const after = withoutAttempt(withAttempt({}, { day: DAY, attempt: "a" }, 3, refused), { day: DAY, attempt: "a" });
    const shown = result({
      challenge: challenge({
        last: jump,
        attempts: withAttempt(after, { day: DAY, attempt: "b" }, 2, jump.result),
        sending: { at: "sent", day: DAY, atMs: 200, result: { ...jump.result, place: 2, attemptsLeft: 1 } },
      }),
    });
    expect(shown).not.toContain(distanceText(120.5));
    expect(shown).toContain(UI_TEXT.challenge.attemptBest(2));
    expect(shown).toContain(UI_TEXT.challenge.resultPlace(2));
  });
});

describe("a jump still waiting to be sent", () => {
  it("stays shown, without the place of an older jump in the table", () => {
    const waiting = { distanceM: 120.5, points: 125, fell: false };
    const shown = result({
      challenge: challenge({
        last: { ...jump, result: waiting },
        attempts: { [DAY]: [{ attempt: "a", number: 1, result: waiting }] },
        sending: { at: "waiting", day: DAY, error: "offline" },
      }),
      table: tableOf([ownRow(3)], 2),
    });
    expect(shown).toContain(distanceText(120.5));
    expect(shown).not.toContain(UI_TEXT.challenge.resultPlace(3));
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
