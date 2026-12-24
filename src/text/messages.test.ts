import { describe, expect, it } from "vitest";
import type { Messages } from "./messages";
import { messages as polish } from "./locales/pl";

// The proofs are the @ts-expect-error lines: `typecheck` fails when a line under one of them starts to compile.
describe("the shape of a translation", () => {
  it("takes other words and keeps the Polish catalog valid", () => {
    const other: Messages = { ...polish, back: "Back", version: (version) => `version ${version}` };
    expect(other.version("1.0.0")).toBe("version 1.0.0");
  });

  it("refuses a missing and an extra key", () => {
    const withoutBack: Omit<typeof polish, "back"> = polish;
    // @ts-expect-error a key is missing
    const missing: Messages = withoutBack;
    // @ts-expect-error a key too many
    const extra: Messages = { ...polish, forward: "Forward" };
    // @ts-expect-error a key too many in a nested object
    const nested: Messages = { ...polish, size: { ...polish.size, gb: (amount: string) => amount } };
    expect([missing, extra, nested]).toHaveLength(3);
  });

  it("keeps the length of a tuple and the parameters of a text function", () => {
    // @ts-expect-error a tuple of another length
    const short: Messages["howTo"]["stepTitles"] = ["Start"];
    const version: Messages["version"] = polish.version;
    // @ts-expect-error the version is a string
    const wrong = version(1);
    expect([short.length, wrong]).toEqual([1, "wersja 1"]);
  });
});
