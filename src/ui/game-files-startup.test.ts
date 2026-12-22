import { describe, expect, it } from "vitest";
import { ORIGINAL_SOUND_ID } from "../audio/original-sound";
import { buildImage, mzExecutable } from "../original/test-support/hill-table-image";
import { resourceFile } from "../original/test-support/resource-file";
import { memoryGameFilesStore, withFallback, type GameFiles, type GameFilesStore } from "../storage/game-files-store";
import { restoreGameFiles } from "./game-files-startup";

const unreadableExe = new Uint8Array([1, 2, 3]);
const dat = new Uint8Array([4, 5]);
const goodPair: GameFiles = { exe: new Uint8Array([77, 90, 9]), dat: new Uint8Array([6, 7]) };
const gameExe = mzExecutable(buildImage([{ k: 105, takeoff: 52.3 }], false));
const brokenDat = new Uint8Array(16);
const soundDat = resourceFile(
  new Map(Object.values(ORIGINAL_SOUND_ID).map((id): [number, Uint8Array] => [id, new Uint8Array(32)])),
  415,
);

/** A memory store whose load gives way to `meanwhile` before it answers. */
function storeWithLoadMeanwhile(inner: GameFilesStore, meanwhile: () => Promise<void>): GameFilesStore {
  return {
    ...inner,
    load: async () => {
      const loaded = await inner.load();
      await meanwhile();
      return loaded;
    },
  };
}

describe("game files kept from an earlier visit", () => {
  it("forgets them when they are still the files that failed to read", async () => {
    const store = memoryGameFilesStore();
    await store.save({ exe: unreadableExe, dat });
    expect(await restoreGameFiles(store, () => true)).toEqual({ kind: "dropped" });
    expect(await store.load()).toEqual({});
  });

  it("leaves the pair another tab stored meanwhile, which loads on the next visit", async () => {
    const inner = memoryGameFilesStore();
    await inner.save({ exe: unreadableExe, dat });
    const store = storeWithLoadMeanwhile(inner, () => inner.save(goodPair));
    expect(await restoreGameFiles(store, () => true)).toEqual({ kind: "dropped" });
    expect(await inner.load()).toEqual(goodPair);
  });

  it("does not fail when the record was already removed", async () => {
    const inner = memoryGameFilesStore();
    await inner.save({ exe: unreadableExe });
    const store = storeWithLoadMeanwhile(inner, () => inner.clear());
    expect(await restoreGameFiles(store, () => true)).toEqual({ kind: "dropped" });
    expect(await inner.load()).toEqual({});
  });

  it("loads a valid stored Dsj.exe alone when the stored Dsj.dat cannot be read", async () => {
    const store = memoryGameFilesStore();
    await store.save({ exe: gameExe, dat: brokenDat });
    const restored = await restoreGameFiles(store, () => true);
    expect(restored.kind).toBe("loaded");
    if (restored.kind !== "loaded") throw new Error("not loaded");
    expect(restored.files).toEqual({ exe: gameExe });
    expect(restored.hills.map((hill) => hill.kPointM)).toEqual([105]);
    expect(await store.load()).toEqual({ exe: gameExe, dat: brokenDat });
  });

  it("keeps a stored Dsj.dat with sounds but no texts and loads its hills", async () => {
    const store = memoryGameFilesStore();
    await store.save({ exe: gameExe, dat: soundDat });
    const restored = await restoreGameFiles(store, () => true);
    expect(restored.kind).toBe("loaded");
    if (restored.kind !== "loaded") throw new Error("not loaded");
    expect(restored.files).toEqual({ exe: gameExe, dat: soundDat });
    expect(restored.hills.map((hill) => hill.kPointM)).toEqual([105]);
    expect(await store.load()).toEqual({ exe: gameExe, dat: soundDat });
  });

  it("returns a lone Dsj.dat kept from an earlier visit as loaded with no hills", async () => {
    const store = memoryGameFilesStore();
    await store.save({ dat: soundDat });
    expect(await restoreGameFiles(store, () => true)).toEqual({
      kind: "loaded",
      files: { dat: soundDat },
      hills: [],
    });
    expect(await store.load()).toEqual({ dat: soundDat });
  });

  it("goes on in memory when the store fails to forget the files", async () => {
    const failing: GameFilesStore = {
      name: "indexedDB",
      load: () => Promise.resolve({ exe: unreadableExe }),
      save: () => Promise.reject(new Error("blocked")),
      clear: () => Promise.reject(new Error("blocked")),
      forgetIfStill: () => Promise.reject(new Error("blocked")),
    };
    const store = withFallback(failing);
    expect(await restoreGameFiles(store, () => true)).toEqual({ kind: "dropped" });
    expect(store.name).toBe("memory");
    await store.save(goodPair);
    expect(await store.load()).toEqual(goodPair);
  });

  it("forgets nothing and says nothing when the tab closed before the files loaded", async () => {
    const inner = memoryGameFilesStore();
    await inner.save({ exe: unreadableExe });
    const loading = Promise.withResolvers<void>();
    const store: GameFilesStore = {
      ...inner,
      load: async () => {
        await loading.promise;
        return inner.load();
      },
    };
    let open = true;
    const restored = restoreGameFiles(store, () => open);
    open = false;
    loading.resolve();
    expect(await restored).toEqual({ kind: "none" });
    expect(await inner.load()).toEqual({ exe: unreadableExe });
  });
});
