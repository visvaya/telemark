import { describe, expect, it } from "vitest";
import type { Messages } from "./messages";
import { messages as polish } from "./locales/pl";
import { rooms as polishRooms } from "./rooms/pl";
import type { RoomsMessages } from "./rooms-messages";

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

/** Whether one type may stand for another. Written as a type so that a refusal needs no suppressed error. */
type Assignable<From, To> = [From] extends [To] ? true : false;

describe("the shape of a translation of the rooms", () => {
  it("takes other words and keeps the Polish room catalog valid", () => {
    const other: RoomsMessages = { ...polishRooms, players: "Players" };
    expect(other.players).toBe("Players");
  });

  it("refuses a missing and an extra key", () => {
    const withoutPlayers: Omit<typeof polishRooms, "players"> = polishRooms;
    const missingAccepted: Assignable<typeof withoutPlayers, RoomsMessages> = false;
    const extraAccepted: "forward" extends keyof RoomsMessages ? true : false = false;
    const nestedExtraAccepted: "frozen" extends keyof RoomsMessages["state"] ? true : false = false;
    expect([missingAccepted, extraAccepted, nestedExtraAccepted]).toHaveLength(3);
  });

  it("keeps the parameters of a text function", () => {
    const readyCount: RoomsMessages["room"]["readyCount"] = polishRooms.room.readyCount;
    const numbersAccepted: Parameters<typeof readyCount> extends [number, number]
      ? [number, number] extends Parameters<typeof readyCount>
        ? true
        : false
      : false = true;
    const stringsAccepted: [string, string] extends Parameters<typeof readyCount> ? true : false = false;
    expect(readyCount(1, 2)).toBe("Gotowość 1 z 2");
    expect([numbersAccepted, stringsAccepted]).toEqual([true, false]);
  });
});
