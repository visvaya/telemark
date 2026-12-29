import { describe, expect, it } from "vitest";

import { failureDetail } from "./failure-detail";

describe("the log of a failed event", () => {
  it("keeps the places and no line of the message, also one that looks like a place", () => {
    const text = failureDetail(new TypeError("failed\n    at SECRET"), true).join("\n");
    expect(text).toContain("TypeError");
    expect(text).toContain("failure-detail.test");
    expect(text).not.toContain("SECRET");
  });

  it("keeps no stack when the message changed after the error was made", () => {
    const error = new Error("first\n    at SECRET");
    // Reading the stack fixes its text; a later message is not in it.
    expect(error.stack).toContain("first");
    error.message = "second";
    expect(failureDetail(error, true).join("\n")).not.toContain("SECRET");
  });
});
