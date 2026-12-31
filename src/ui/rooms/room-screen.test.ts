import { describe, expect, it } from "vitest";
import { ROOMS_TEXT } from "../../text/ui-text";
import { roomResults } from "./room-results";
import { stageBottom } from "./room-screen";
import { playerOf, viewOf } from "./test-support/views";

describe("the bar of a stage screen", () => {
  const scored = { distanceM: 90, points: 50, fell: false };

  it("says the round is over when nobody is left to wait for", () => {
    const view = viewOf({
      phase: "round",
      round: 1,
      seed: 7,
      players: [playerOf({ id: "me", own: true, host: true, scores: [scored, null] })],
    });
    expect(stageBottom(view, roomResults(view), "14 s", false)).toEqual({
      name: ROOMS_TEXT.wait.barEnd,
      value: "14 s",
    });
  });

  it("names those still jumping while someone is left to wait for", () => {
    const view = viewOf({
      phase: "round",
      round: 1,
      seed: 7,
      players: [
        playerOf({ id: "me", own: true, host: true, scores: [scored, null] }),
        playerOf({ id: "ola", name: "Ola", phase: "gate", scores: [null, null] }),
      ],
    });
    expect(stageBottom(view, roomResults(view), "14 s", false)).toEqual({
      name: ROOMS_TEXT.wait.barName,
      value: "1 gracza, 14 s",
    });
  });

  it("names the longest jump with both decimals, or with one as DSJ2 does with its setting", () => {
    const view = viewOf({
      phase: "finished",
      round: 2,
      players: [playerOf({ id: "me", name: "Ala", own: true, host: true, scores: [scored, null] })],
    });
    const longest = (halfMetres: boolean) => stageBottom(view, roomResults(view), null, halfMetres).value;
    expect(longest(false)).toContain("90,00\u00a0m");
    expect(longest(true)).toContain("90,0\u00a0m");
  });
});
