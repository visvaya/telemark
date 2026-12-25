import { createHash } from "node:crypto";
import { expect, it } from "vitest";

import { OWN_HILL_SPECS } from "../hills/own-hills";
import { CHALLENGE_REVISION } from "./challenge-rules";
import { pilotJump } from "./test-support/pilot-jump";

/** What the jumps of each revision come to. A new revision gets a new line; a released line never changes. */
const JUMPS_OF_REVISION: Readonly<Record<number, string>> = {
  1: "dec9d40711e59a1763ba99a1396aae85e91d8e2fdeecb8dac25f96105cd45075",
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
