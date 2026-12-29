import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UI_TEXT } from "../text/ui-text";
import { ChallengeResult } from "./challenge-result";
import { lastOn, type Challenge } from "./use-challenge";

const DAY = "2027-01-15";

const jump = { day: DAY, result: { distanceM: 97.25, points: 118.5, fell: false }, seed: 1, inputs: [], name: "Ala" };

const ignore = () => undefined;

function challenge(changes: Partial<Challenge> = {}): Challenge {
  return {
    saved: { key: "k".repeat(43), name: "Ala", days: [DAY], pending: null },
    revision: 0,
    day: null,
    setDay: ignore,
    serverToday: DAY,
    setServerToday: ignore,
    folded: { calendar: false, table: false, data: true },
    setFolded: ignore,
    name: "Ala",
    setName: ignore,
    last: jump,
    resultLeft: false,
    dismissResult: ignore,
    attempts: {},
    lapsed: false,
    sending: { at: "idle" },
    resend: () => Promise.resolve({ at: "idle" }),
    asking: null,
    start: () => Promise.resolve({ ok: false, error: "failed" }),
    rename: () => Promise.resolve(null),
    jumpHooks: () => ({
      seed: 1,
      nowMs: Date.now,
      lastStartMs: 0,
      onLapsed: ignore,
      onUsed: ignore,
      onScored: ignore,
    }),
    replaySource: () => null,
    forgetState: "idle",
    forget: () => Promise.resolve(),
    ...changes,
  };
}

function result(change: Partial<Parameters<typeof ChallengeResult>[0]> = {}): string {
  return renderToStaticMarkup(
    createElement(ChallengeResult, {
      challenge: challenge(),
      table: null,
      day: DAY,
      halfMetres: false,
      outcomeId: "outcome",
      tableSection: null,
      onJump: () => undefined,
      canStart: true,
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

  it("offers the table as the main action once no attempt is left", () => {
    const shown = result({
      challenge: challenge({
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
    const today = challenge();
    expect(lastOn(today, DAY)).toBe(today.last);
    expect(lastOn(today, "2027-01-14")).toBeNull();
    expect(lastOn(challenge({ last: null }), DAY)).toBeNull();
  });
});
