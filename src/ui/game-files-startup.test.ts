import { describe, expect, it } from "vitest";
import { memoryGameFilesStore, withFallback, type GameFiles, type GameFilesStore } from "../storage/game-files-store";
import { restoreGameFiles } from "./game-files-startup";

const unreadableExe = new Uint8Array([1, 2, 3]);
const dat = new Uint8Array([4, 5]);
const goodPair: GameFiles = { exe: new Uint8Array([77, 90, 9]), dat: new Uint8Array([6, 7]) };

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

  it("does nothing for a lone Dsj.dat kept from an earlier visit", async () => {
    const store = memoryGameFilesStore();
    await store.save({ dat });
    expect(await restoreGameFiles(store, () => true)).toEqual({ kind: "none" });
    expect(await store.load()).toEqual({ dat });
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
