import { describe, expect, it } from "vitest";
import { parseRoomHash } from "../rooms-loader";

describe("a link to a room", () => {
  it("reads the code from the fragment in small letters and with spaces", () => {
    expect(parseRoomHash("#room=ACDEFG")).toBe("ACDEFG");
    expect(parseRoomHash("#room=ac%20de-fg")).toBe("ACDEFG");
  });

  it("ignores a fragment that is not a room code, so the game opens as always", () => {
    for (const hash of ["", "#", "#room=", "#room=nope", "#room=ACD0FG", "#room=ACDEFGH", "#other=ACDEFG"]) {
      expect(parseRoomHash(hash)).toBeNull();
    }
    expect(parseRoomHash("#room=%ZZ")).toBeNull();
  });
});
