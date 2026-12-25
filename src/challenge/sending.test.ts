import { describe, expect, it } from "vitest";
import type { JumpResult } from "./protocol";
import { sendingAfter, reportRetryDelayMs } from "./sending";

const RESULT: JumpResult = { distanceM: 20, points: 100, fell: false, place: 1, attemptsLeft: 2 };

describe("sending a jump", () => {
  it("is done when the server gives its result", () => {
    expect(sendingAfter({ ok: true, value: RESULT })).toEqual({ at: "sent", result: RESULT });
  });

  it.each(["offline", "tooMany", "failed"] as const)("keeps waiting after %s", (error) => {
    expect(sendingAfter({ ok: false, error })).toEqual({ at: "waiting", error });
  });

  it.each(["expired", "alreadySent", "otherRevision", "unknownAttempt", "badInputs", "tooFast"] as const)(
    "is given up after %s",
    (error) => {
      expect(sendingAfter({ ok: false, error })).toEqual({ at: "dropped", error });
    },
  );
});

describe("telling that an attempt is used", () => {
  it("is tried again a few times while the failure can pass", () => {
    const offline = { ok: false, error: "offline" } as const;
    const delays = [0, 1, 2, 3].map((failures) => reportRetryDelayMs(offline, failures));
    expect(delays).toEqual([2000, 5000, 15_000, null]);
  });

  it("is over once the server answers", () => {
    expect(reportRetryDelayMs({ ok: true, value: { attemptsLeft: 2 } }, 0)).toBeNull();
    expect(reportRetryDelayMs({ ok: false, error: "unknownAttempt" }, 0)).toBeNull();
    expect(reportRetryDelayMs({ ok: false, error: "expired" }, 0)).toBeNull();
  });
});
