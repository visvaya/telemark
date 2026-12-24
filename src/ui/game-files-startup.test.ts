import { describe, expect, it } from "vitest";
import { ORIGINAL_SOUND_ID } from "../audio/original-sound";
import { buildImage, mzExecutable } from "../original/test-support/hill-table-image";
import { resourceFile } from "../original/test-support/resource-file";
import { memoryGameFilesStore, withFallback, type GameFiles, type GameFilesStore } from "../storage/game-files-store";
import { UI_TEXT } from "../text/ui-text";
import { importGameFiles, restoreGameFiles } from "./game-files-startup";

const unreadableExe = new Uint8Array([1, 2, 3]);
const dat = new Uint8Array([4, 5]);
const goodPair: GameFiles = { exe: new Uint8Array([77, 90, 9]), dat: new Uint8Array([6, 7]) };
const gameExe = mzExecutable(buildImage([{ k: 105, takeoff: 52.3 }], false));
const brokenDat = new Uint8Array(16);
const soundDat = resourceFile(
  new Map(Object.values(ORIGINAL_SOUND_ID).map((id): [number, Uint8Array] => [id, new Uint8Array(32)])),
  415,
);

/** For an import whose files the player does not remove meanwhile. */
const wanted = () => true;

/** A lasting store, so other windows share it, whose load gives way to `meanwhile` before it answers. */
function storeWithLoadMeanwhile(inner: GameFilesStore, meanwhile: () => Promise<unknown>): GameFilesStore {
  return {
    ...inner,
    name: "indexedDB",
    load: async () => {
      const loaded = await inner.load();
      await meanwhile();
      return loaded;
    },
  };
}

describe("a choice without Dsj.exe or Dsj.dat", () => {
  it("is refused also while a Dsj.exe is stored", async () => {
    const store = memoryGameFilesStore();
    await store.save({ exe: gameExe });
    expect(await importGameFiles(store, {}, { exe: gameExe }, wanted)).toEqual({
      files: null,
      hills: null,
      message: { text: UI_TEXT.gameFiles.noExe, error: true },
    });
  });
});

describe("game files kept from an earlier visit", () => {
  it("forgets only the Dsj.exe that failed to read and keeps the Dsj.dat", async () => {
    const store = memoryGameFilesStore();
    await store.save({ exe: unreadableExe, dat });
    expect(await restoreGameFiles(store, () => true)).toEqual({ kind: "dropped", files: { dat } });
    expect(await store.load()).toEqual({ dat });
  });

  it("leaves the pair another tab stored meanwhile, which loads on the next visit", async () => {
    const inner = memoryGameFilesStore();
    await inner.save({ exe: unreadableExe, dat });
    const store = storeWithLoadMeanwhile(inner, () => inner.save(goodPair));
    expect(await restoreGameFiles(store, () => true)).toEqual({ kind: "dropped", files: { dat } });
    expect(await inner.load()).toEqual(goodPair);
  });

  it("does not fail when the record was already removed", async () => {
    const inner = memoryGameFilesStore();
    await inner.save({ exe: unreadableExe });
    const store = storeWithLoadMeanwhile(inner, () => inner.clear());
    expect(await restoreGameFiles(store, () => true)).toEqual({ kind: "dropped", files: {} });
    expect(await inner.load()).toEqual({});
  });

  it("loads the hills without a stored Dsj.dat that cannot be read, and shows it as stored", async () => {
    const store = memoryGameFilesStore();
    await store.save({ exe: gameExe, dat: brokenDat });
    const restored = await restoreGameFiles(store, () => true);
    expect(restored.kind).toBe("loaded");
    if (restored.kind !== "loaded") throw new Error("not loaded");
    expect(restored.files).toEqual({ exe: gameExe, dat: brokenDat });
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
      forgetExeIfStill: () => Promise.reject(new Error("blocked")),
    };
    const store = withFallback(failing);
    expect(await restoreGameFiles(store, () => true)).toEqual({ kind: "dropped", files: {} });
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

describe("game files chosen by the player", () => {
  const newerExe = mzExecutable(buildImage([{ k: 120, takeoff: 60 }], false));
  const otherSoundDat = resourceFile(
    new Map(Object.values(ORIGINAL_SOUND_ID).map((id): [number, Uint8Array] => [id, new Uint8Array(33)])),
    415,
  );

  // The window holds nothing: the stored files have not loaded yet, or another window stored them since.
  it("join the stored files, though the window does not hold them yet", async () => {
    const store = memoryGameFilesStore();
    await store.save({ exe: gameExe, dat: soundDat });
    const taken = await importGameFiles(store, { exe: newerExe }, {}, wanted);
    expect(taken?.files).toEqual({ exe: newerExe, dat: soundDat });
    expect(taken?.hills?.map((hill) => hill.kPointM)).toEqual([120]);
    expect(await store.load()).toEqual({ exe: newerExe, dat: soundDat });
  });

  it("leave a newer Dsj.dat of another window stored, over the one this window holds", async () => {
    const store = memoryGameFilesStore();
    await store.save({ exe: gameExe, dat: otherSoundDat });
    const taken = await importGameFiles(store, { exe: newerExe }, { exe: gameExe, dat: soundDat }, wanted);
    expect(taken?.files).toEqual({ exe: newerExe, dat: otherSoundDat });
    expect(await store.load()).toEqual({ exe: newerExe, dat: otherSoundDat });
  });

  it("write only what was chosen, when another window stores meanwhile", async () => {
    const inner = memoryGameFilesStore();
    await inner.save({ exe: gameExe, dat: soundDat });
    const store = storeWithLoadMeanwhile(inner, () => inner.save({ dat: otherSoundDat }));
    await importGameFiles(store, { exe: newerExe }, {}, wanted);
    expect(await inner.load()).toEqual({ exe: newerExe, dat: otherSoundDat });
  });

  it("are told with the Dsj.dat another window stored meanwhile, as that is what is kept", async () => {
    const inner = memoryGameFilesStore();
    await inner.save({ exe: gameExe, dat: soundDat });
    const store = storeWithLoadMeanwhile(inner, () => inner.save({ dat: otherSoundDat }));
    const taken = await importGameFiles(store, { exe: newerExe }, {}, wanted);
    expect(taken?.files).toEqual({ exe: newerExe, dat: otherSoundDat });
  });

  it("claim no hills when another window removed the Dsj.exe meanwhile", async () => {
    const inner = memoryGameFilesStore();
    await inner.save({ exe: gameExe });
    const store = storeWithLoadMeanwhile(inner, () => inner.clear());
    const taken = await importGameFiles(store, { dat: soundDat }, {}, wanted);
    expect(taken?.files).toEqual({ dat: soundDat });
    expect(taken?.hills).toBeNull();
    expect(taken?.message).toEqual({ text: UI_TEXT.gameFiles.datOnly, error: false });
  });

  it("chosen one after another while the first is still read, end with both and their hills", async () => {
    const inner = memoryGameFilesStore();
    const reading = Promise.withResolvers<void>();
    const store = storeWithLoadMeanwhile(inner, () => reading.promise);
    const first = importGameFiles(store, { exe: gameExe }, {}, wanted);
    const second = importGameFiles(store, { dat: soundDat }, {}, wanted);
    reading.resolve();
    await first;
    const taken = await second;
    expect(taken?.files).toEqual({ exe: gameExe, dat: soundDat });
    expect(taken?.hills?.map((hill) => hill.kPointM)).toEqual([105]);
  });

  it("are not brought back when the player removed the files while they were being read", async () => {
    const inner = memoryGameFilesStore();
    let kept = true;
    const store = storeWithLoadMeanwhile(inner, async () => {
      await inner.clear();
      kept = false;
    });
    expect(await importGameFiles(store, { exe: gameExe }, {}, () => kept)).toBeNull();
    expect(await inner.load()).toEqual({});
  });

  it("are not shown when the player removed the files while they were being written", async () => {
    const inner = memoryGameFilesStore();
    let kept = true;
    const store: GameFilesStore = {
      ...inner,
      save: async (files) => {
        const stored = await inner.save(files);
        await inner.clear();
        kept = false;
        return stored;
      },
    };
    expect(await importGameFiles(store, { exe: gameExe }, {}, () => kept)).toBeNull();
  });

  it("do not write a chosen Dsj.dat that gives nothing", async () => {
    const store = memoryGameFilesStore();
    await store.save({ exe: gameExe, dat: soundDat });
    const taken = await importGameFiles(store, { dat: brokenDat }, {}, wanted);
    expect(taken?.files).toEqual({ exe: gameExe, dat: soundDat });
    expect(await store.load()).toEqual({ exe: gameExe, dat: soundDat });
  });

  it("change nothing when they cannot be read", async () => {
    const store = memoryGameFilesStore();
    await store.save({ exe: gameExe, dat: soundDat });
    const taken = await importGameFiles(store, { exe: unreadableExe }, {}, wanted);
    expect(taken?.files).toBeNull();
    expect(taken?.hills).toBeNull();
    expect(taken?.message.error).toBe(true);
    expect(await store.load()).toEqual({ exe: gameExe, dat: soundDat });
  });

  it("are taken although the stored Dsj.exe cannot be read", async () => {
    const store = memoryGameFilesStore();
    await store.save({ exe: unreadableExe });
    const taken = await importGameFiles(store, { dat: soundDat }, {}, wanted);
    expect(taken?.files).toEqual({ dat: soundDat });
    expect(await store.load()).toEqual({ dat: soundDat });
  });

  it("join those the window holds when the store has fallen back to memory", async () => {
    const store = withFallback({
      name: "indexedDB",
      load: () => Promise.reject(new Error("blocked")),
      save: () => Promise.reject(new Error("blocked")),
      clear: () => Promise.reject(new Error("blocked")),
      forgetExeIfStill: () => Promise.reject(new Error("blocked")),
    });
    const taken = await importGameFiles(store, { dat: soundDat }, { exe: gameExe }, wanted);
    expect(taken?.files).toEqual({ exe: gameExe, dat: soundDat });
    expect(taken?.hills?.map((hill) => hill.kPointM)).toEqual([105]);
  });
});
