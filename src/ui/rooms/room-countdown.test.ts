import { describe, expect, it } from "vitest";
import { viewOf } from "./test-support/views";
import { countdownFor, waitingBar } from "./room-countdown";

const toEnd = (endAtMs: number) => viewOf({ phase: "round", round: 1, roundEndsAtMs: endAtMs });

describe("the countdown of a room", () => {
  it("counts whole seconds left and never goes below zero", () => {
    expect(countdownFor(toEnd(14_000), 0)).toBe("14 s");
    expect(countdownFor(toEnd(14_000), 1)).toBe("14 s");
    expect(countdownFor(toEnd(14_000), 1_000)).toBe("13 s");
    expect(countdownFor(toEnd(14_000), 14_000)).toBe("za chwilę");
    expect(countdownFor(toEnd(14_000), 99_000)).toBe("za chwilę");
    expect(countdownFor(toEnd(Number.NaN), 10)).toBe("za chwilę");
  });

  it("says the seconds left and, at zero, that it is in a moment", () => {
    expect(countdownFor(toEnd(20_000), 6_000)).toBe("14 s");
    expect(countdownFor(toEnd(20_000), 20_000)).toBe("za chwilę");
    expect(countdownFor(toEnd(20_000), 50_000)).toBe("za chwilę");
  });

  it("shows no time when the deadline of the view is missing", () => {
    expect(countdownFor(viewOf({ phase: "round", round: 1, roundEndsAtMs: null }), 1_000)).toBeNull();
    expect(countdownFor(viewOf({ phase: "round", round: 1, roundEndsAtMs: 15_000 }), 1_000)).toBe("14 s");
    expect(countdownFor(viewOf({ phase: "between", round: 1, nextRoundAtMs: null }), 1_000)).toBeNull();
    expect(countdownFor(viewOf({ phase: "between", round: 1, nextRoundAtMs: 15_000 }), 1_000)).toBe("14 s");
    expect(countdownFor(viewOf({ phase: "finished", round: 2 }), 1_000)).toBeNull();
  });
});

const people = (count: number) => Array.from({ length: count }, () => ({ computer: false }));

describe("the bar while waiting", () => {
  it("names those still jumping beside the time left", () => {
    expect(waitingBar(people(2), "14 s")).toBe("2 graczy, 14 s");
    expect(waitingBar(people(1), "14 s")).toBe("1 gracza, 14 s");
  });

  it("counts jumpers and not players while a computer is among them", () => {
    expect(waitingBar([{ computer: false }, { computer: true }], "14 s")).toBe("2 skoczków, 14 s");
    expect(waitingBar([{ computer: true }], null)).toBe("1 skoczka");
  });

  it("shows only the time left when nobody is waited for and never counts zero players", () => {
    expect(waitingBar([], "14 s")).toBe("14 s");
    expect(waitingBar([], "za chwilę")).toBe("za chwilę");
    expect(waitingBar([], null)).toBe("");
    expect(waitingBar([], "14 s")).not.toContain("0");
  });
});
