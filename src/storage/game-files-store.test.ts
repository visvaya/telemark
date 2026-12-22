import { describe, expect, it } from "vitest";
import {
  GAME_FILES_SCHEMA_VERSION,
  memoryGameFilesStore,
  parseStoredGameFiles,
  withFallback,
  type GameFilesStore,
} from "./game-files-store";

describe("game files store", () => {
  it("round-trips the files and forgets them", async () => {
    const store = memoryGameFilesStore();
    expect(await store.load()).toEqual({});
    const exe = new Uint8Array([77, 90, 1]);
    const dat = new Uint8Array([9, 8]);
    await store.save({ exe, dat });
    expect(await store.load()).toEqual({ exe, dat });
    await store.clear();
    expect(await store.load()).toEqual({});
  });

  it("reads stored buffers and ignores unknown or damaged records", () => {
    const exe = new Uint8Array([1, 2, 3]);
    expect(parseStoredGameFiles({ schemaVersion: GAME_FILES_SCHEMA_VERSION, exe: exe.buffer })).toEqual({ exe });
    expect(parseStoredGameFiles({ schemaVersion: 99, exe })).toEqual({});
    expect(parseStoredGameFiles({ schemaVersion: GAME_FILES_SCHEMA_VERSION, exe: "MZ", dat: 5 })).toEqual({});
    expect(parseStoredGameFiles(null)).toEqual({});
  });

  it("forgets the stored files only while they are still the files given, byte for byte", async () => {
    const store = memoryGameFilesStore();
    const exe = new Uint8Array([77, 90, 1]);
    const dat = new Uint8Array([9, 8]);
    await store.save({ exe, dat });
    await store.forgetIfStill({ exe: new Uint8Array([77, 90, 2]), dat });
    await store.forgetIfStill({ exe, dat: new Uint8Array([9, 7]) });
    await store.forgetIfStill({ exe });
    await store.forgetIfStill({ exe, dat: new Uint8Array([9]) });
    expect(await store.load()).toEqual({ exe, dat });
    await store.forgetIfStill({ exe: new Uint8Array(exe), dat: new Uint8Array(dat) });
    expect(await store.load()).toEqual({});
    // Nothing left to forget is no error.
    await store.forgetIfStill({ exe, dat });
    expect(await store.load()).toEqual({});
    // A missing dat matches only a missing dat.
    await store.save({ exe });
    await store.forgetIfStill({ exe, dat });
    expect(await store.load()).toEqual({ exe });
    await store.forgetIfStill({ exe });
    expect(await store.load()).toEqual({});
  });

  it("falls back to memory when the browser store fails", async () => {
    const failing: GameFilesStore = {
      name: "indexedDB",
      load: () => Promise.reject(new Error("blocked")),
      save: () => Promise.reject(new Error("blocked")),
      clear: () => Promise.reject(new Error("blocked")),
      forgetIfStill: () => Promise.reject(new Error("blocked")),
    };
    const store = withFallback(failing);
    const exe = new Uint8Array([7]);
    await store.save({ exe });
    expect(store.name).toBe("memory");
    expect(await store.load()).toEqual({ exe });
  });

  it("falls back to memory when the browser store fails to forget the files", async () => {
    const failing: GameFilesStore = {
      name: "indexedDB",
      load: () => Promise.resolve({ exe: new Uint8Array([1]) }),
      save: () => Promise.reject(new Error("blocked")),
      clear: () => Promise.reject(new Error("blocked")),
      forgetIfStill: () => Promise.reject(new Error("blocked")),
    };
    const store = withFallback(failing);
    const exe = new Uint8Array([7]);
    await expect(store.forgetIfStill({ exe })).resolves.toBeUndefined();
    expect(store.name).toBe("memory");
    await store.save({ exe });
    expect(await store.load()).toEqual({ exe });
  });
});
