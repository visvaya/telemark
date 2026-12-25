import { createHash } from "node:crypto";
import { expect, it } from "vitest";

import { OWN_HILL_SPECS } from "../hills/own-hills";
import { CHALLENGE_REVISION } from "./challenge-rules";
import { pilotJump } from "./test-support/pilot-jump";

/** What the jumps of each revision come to. A new revision gets a new line; a released line never changes. */
const JUMPS_OF_REVISION: Readonly<Record<number, string>> = {
  1: "5fe65e787c96ed73035b571ff8638c7dc3ee553c4ffd874b3b8a7b05f187a85c",
};

it("jumps as its revision says: raise CHALLENGE_REVISION when a jump comes out otherwise", () => {
  const results = OWN_HILL_SPECS.flatMap(({ id }, i) =>
    [1, 4].map((level) => {
      const { inputs, logic } = pilotJump(id, 1000 + i, level, level);
      return [id, level, inputs.length, logic.distanceM, logic.points, logic.fallType];
    }),
  );
  const digest = createHash("sha256").update(JSON.stringify(results)).digest("hex");
  expect(digest).toBe(JUMPS_OF_REVISION[CHALLENGE_REVISION]);
});
