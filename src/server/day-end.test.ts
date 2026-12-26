import { describe, expect, it } from "vitest";
import { DAY_MS } from "../challenge/challenge-day";
import { dayEnds, endDay } from "./day-end";

const START_MS = Date.UTC(2027, 0, 5);
const { lastJumpMs, deleteAtMs } = dayEnds(START_MS);
const HOUR_MS = 60 * 60 * 1000;

/** Rings the alarm of a day; the steps named fail. Gives what was done, in order. */
async function ring(nowMs: number, failing: readonly string[] = []): Promise<string[]> {
  const done: string[] = [];
  const step = (name: string) => {
    if (failing.includes(name)) throw new Error(name);
    done.push(name);
  };
  const later = (name: string) =>
    new Promise<void>((resolve) => {
      step(name);
      resolve();
    });
  await endDay(START_MS, {
    nowMs,
    dropEmptyAttempts: () => {
      step("drop");
    },
    deleteAll: () => later("delete all"),
    setAlarm: (atMs) => later(`alarm ${atMs}`),
    report: (error) => done.push(`report ${String(error)}`),
  });
  return done;
}

describe("the end of a day", () => {
  it("comes 15 minutes after midnight for its last jump and 30 days later for the whole day", () => {
    expect(lastJumpMs).toBe(START_MS + DAY_MS + HOUR_MS / 4);
    expect(deleteAtMs).toBe(START_MS + 31 * DAY_MS);
  });

  it("drops the attempts without a jump, then waits for the deletion", async () => {
    expect(await ring(lastJumpMs)).toEqual(["drop", `alarm ${deleteAtMs}`]);
  });

  it("deletes the day when its time is over, also when the first alarm comes that late", async () => {
    expect(await ring(deleteAtMs)).toEqual(["delete all"]);
  });

  it("is tried again after a failure, so no day stays for good", async () => {
    expect(await ring(lastJumpMs, ["drop"])).toEqual(["report Error: drop", `alarm ${lastJumpMs + HOUR_MS}`]);
    expect(await ring(lastJumpMs, [`alarm ${deleteAtMs}`])).toEqual([
      "drop",
      `report Error: alarm ${deleteAtMs}`,
      `alarm ${lastJumpMs + HOUR_MS}`,
    ]);
    expect(await ring(deleteAtMs, ["delete all"])).toEqual([
      "report Error: delete all",
      `alarm ${deleteAtMs + HOUR_MS}`,
    ]);
  });
});
