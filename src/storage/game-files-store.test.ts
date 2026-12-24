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

  it("keeps the stored file that a save does not give", async () => {
    const store = memoryGameFilesStore();
    const exe = new Uint8Array([77, 90, 1]);
    const dat = new Uint8Array([9, 8]);
    await store.save({ exe, dat });
    const newer = new Uint8Array([77, 90, 2]);
    await store.save({ exe: newer });
    expect(await store.load()).toEqual({ exe: newer, dat });
    const newerDat = new Uint8Array([9, 7]);
    await store.save({ dat: newerDat });
    expect(await store.load()).toEqual({ exe: newer, dat: newerDat });
  });

  it("forgets the stored Dsj.exe only while it is still the one given, byte for byte, and keeps Dsj.dat", async () => {
    const store = memoryGameFilesStore();
    const exe = new Uint8Array([77, 90, 1]);
    const dat = new Uint8Array([9, 8]);
    await store.save({ exe, dat });
    await store.forgetExeIfStill(new Uint8Array([77, 90, 2]));
    await store.forgetExeIfStill(new Uint8Array([77, 90]));
    expect(await store.load()).toEqual({ exe, dat });
    await store.forgetExeIfStill(new Uint8Array(exe));
    expect(await store.load()).toEqual({ dat });
    // Nothing left to forget is no error.
    await store.forgetExeIfStill(exe);
    expect(await store.load()).toEqual({ dat });
    await store.clear();
    await store.save({ exe });
    await store.forgetExeIfStill(exe);
    expect(await store.load()).toEqual({});
  });

  it("falls back to memory when the browser store fails", async () => {
    const failing: GameFilesStore = {
      name: "indexedDB",
      load: () => Promise.reject(new Error("blocked")),
      save: () => Promise.reject(new Error("blocked")),
      clear: () => Promise.reject(new Error("blocked")),
      forgetExeIfStill: () => Promise.reject(new Error("blocked")),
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
      forgetExeIfStill: () => Promise.reject(new Error("blocked")),
    };
    const store = withFallback(failing);
    const exe = new Uint8Array([7]);
    await expect(store.forgetExeIfStill(exe)).resolves.toBeUndefined();
    expect(store.name).toBe("memory");
    await store.save({ exe });
    expect(await store.load()).toEqual({ exe });
  });
});

describe("removing the files for good", () => {
  const working = memoryGameFilesStore();

  it("says so when the stored record is gone", async () => {
    await expect(withFallback(working).clear()).resolves.toBe(true);
  });

  it("says when the browser store could not remove it, though the visit goes on without the files", async () => {
    const store = withFallback({ ...working, clear: () => Promise.reject(new Error("blocked")) });
    await store.save({ exe: new Uint8Array([7]) });
    await expect(store.clear()).resolves.toBe(false);
    expect(await store.load()).toEqual({});
  });
});
