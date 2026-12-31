import { describe, expect, it } from "vitest";
import { settleRoomsLoad, type RoomsLoadState, type RoomsModule } from "./rooms-loading";

const module: RoomsModule = { RoomsApp: () => null };

describe("the state of the rooms load after a try", () => {
  it("keeps a ready room module when a new language fails", () => {
    const ready: RoomsLoadState = { kind: "ready", module };
    expect(settleRoomsLoad(ready, { kind: "failed" })).toBe(ready);
  });

  it("takes a ready module over a loading or failed one", () => {
    const ready: RoomsLoadState = { kind: "ready", module };
    expect(settleRoomsLoad({ kind: "loading" }, ready)).toBe(ready);
    expect(settleRoomsLoad({ kind: "failed" }, ready)).toBe(ready);
  });

  it("stays failed when a try fails again and is still loading", () => {
    expect(settleRoomsLoad({ kind: "failed" }, { kind: "failed" }).kind).toBe("failed");
    expect(settleRoomsLoad({ kind: "loading" }, { kind: "failed" }).kind).toBe("failed");
  });
});
