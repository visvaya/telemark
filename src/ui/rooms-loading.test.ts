import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LanguageId } from "../text/language";
import { rooms as deRooms } from "../text/rooms/de";
import { rooms as enRooms } from "../text/rooms/en";
import { rooms as plRooms } from "../text/rooms/pl";
import type { RoomsMessages } from "../text/rooms-messages";
import {
  loadRooms,
  loadRoomsModule,
  loadRoomsTexts,
  type RoomsLoadState,
  type RoomsLoading,
  type RoomsModule,
} from "./rooms-loading";

const moduleA: RoomsModule = { RoomsApp: () => null };
const moduleB: RoomsModule = { RoomsApp: () => null };

const deferred = <T>() => Promise.withResolvers<T>();

function fakeLoading() {
  const modules: ReturnType<typeof deferred<RoomsModule>>[] = [];
  const texts = new Map<LanguageId, ReturnType<typeof deferred<RoomsMessages>>[]>();
  const moduleCalls = { count: 0 };
  const textCalls: LanguageId[] = [];
  const applied: RoomsMessages[] = [];
  let pendingModule: Promise<RoomsModule> | null = null;
  const pendingTexts = new Map<LanguageId, Promise<RoomsMessages>>();
  const deps: RoomsLoading = {
    loadModule: () => {
      if (pendingModule !== null) return pendingModule;
      moduleCalls.count += 1;
      const pending = deferred<RoomsModule>();
      modules.push(pending);
      const loading = pending.promise;
      pendingModule = loading;
      void loading.catch(() => {
        if (pendingModule === loading) pendingModule = null;
      });
      return loading;
    },
    loadTexts: (language) => {
      const cached = pendingTexts.get(language);
      if (cached !== undefined) return cached;
      textCalls.push(language);
      const pending = deferred<RoomsMessages>();
      const list = texts.get(language) ?? [];
      list.push(pending);
      texts.set(language, list);
      const loading = pending.promise;
      pendingTexts.set(language, loading);
      void loading.catch(() => {
        if (pendingTexts.get(language) === loading) pendingTexts.delete(language);
      });
      return loading;
    },
    applyTexts: (rooms) => {
      applied.push(rooms);
    },
  };
  return { deps, modules, texts, moduleCalls, textCalls, applied };
}

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

const start = (fake: ReturnType<typeof fakeLoading>, language: LanguageId, results: RoomsLoadState[]) =>
  loadRooms(language, (result) => results.push(result), fake.deps);

/** Loads the Polish rooms, then cancels an English load before starting German; returns the German cancel. */
async function startGermanAfterCancelledEnglish(
  fake: ReturnType<typeof fakeLoading>,
  results: RoomsLoadState[],
): Promise<() => void> {
  const first = start(fake, "pl", results);
  fake.modules[0]?.resolve(moduleA);
  fake.texts.get("pl")?.[0]?.resolve(plRooms);
  await flush();
  first();
  const en = start(fake, "en", results);
  en();
  return start(fake, "de", results);
}

const report = vi.fn<(error: unknown) => void>();
beforeEach(() => {
  report.mockReset();
  vi.stubGlobal("reportError", report);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loading the rooms and their texts together", () => {
  it("is ready only when both the module and the texts have arrived", async () => {
    const fake = fakeLoading();
    const results: RoomsLoadState[] = [];
    const cancel = start(fake, "pl", results);
    expect(results).toEqual([]);
    fake.modules[0]?.resolve(moduleA);
    await flush();
    expect(results).toEqual([]);
    expect(fake.applied).toEqual([]);
    fake.texts.get("pl")?.[0]?.resolve(plRooms);
    await flush();
    expect(results).toEqual([{ kind: "ready", module: moduleA }]);
    expect(fake.applied).toEqual([plRooms]);
    cancel();
  });

  it("shows the failure screen when the module arrives and the texts do not, and tries the texts again", async () => {
    const fake = fakeLoading();
    const results: RoomsLoadState[] = [];
    start(fake, "pl", results);
    fake.modules[0]?.resolve(moduleA);
    fake.texts.get("pl")?.[0]?.reject(new Error("no texts"));
    await flush();
    expect(results).toEqual([{ kind: "failed" }]);
    expect(report).toHaveBeenCalledExactlyOnceWith(expect.any(Error));
    start(fake, "pl", results);
    await flush();
    fake.texts.get("pl")?.[1]?.resolve(plRooms);
    await flush();
    expect(results.at(-1)).toEqual({ kind: "ready", module: moduleA });
    expect(fake.moduleCalls.count).toBe(1);
    expect(fake.textCalls).toEqual(["pl", "pl"]);
  });

  it("shows the failure screen when the texts arrive and the module does not, and tries the module again", async () => {
    const fake = fakeLoading();
    const results: RoomsLoadState[] = [];
    start(fake, "pl", results);
    fake.texts.get("pl")?.[0]?.resolve(plRooms);
    fake.modules[0]?.reject(new Error("no module"));
    await flush();
    expect(results).toEqual([{ kind: "failed" }]);
    expect(report).toHaveBeenCalledExactlyOnceWith(expect.any(Error));
    start(fake, "pl", results);
    await flush();
    fake.modules[1]?.resolve(moduleB);
    await flush();
    expect(results.at(-1)).toEqual({ kind: "ready", module: moduleB });
    expect(fake.moduleCalls.count).toBe(2);
    expect(fake.textCalls).toEqual(["pl"]);
  });

  it("keeps the rooms open and shows the new language once it arrives", async () => {
    const fake = fakeLoading();
    const results: RoomsLoadState[] = [];
    const first = start(fake, "pl", results);
    fake.modules[0]?.resolve(moduleA);
    fake.texts.get("pl")?.[0]?.resolve(plRooms);
    await flush();
    expect(results).toEqual([{ kind: "ready", module: moduleA }]);
    first();
    const second = start(fake, "en", results);
    await flush();
    expect(results.at(-1)).toEqual({ kind: "ready", module: moduleA });
    fake.texts.get("en")?.[0]?.resolve(enRooms);
    await flush();
    expect(results.at(-1)).toEqual({ kind: "ready", module: moduleA });
    expect(fake.applied).toEqual([plRooms, enRooms]);
    second();
  });

  it("keeps the old texts when the new language cannot be fetched", async () => {
    const fake = fakeLoading();
    const results: RoomsLoadState[] = [];
    const first = start(fake, "pl", results);
    fake.modules[0]?.resolve(moduleA);
    fake.texts.get("pl")?.[0]?.resolve(plRooms);
    await flush();
    first();
    start(fake, "en", results);
    fake.texts.get("en")?.[0]?.reject(new Error("no texts"));
    await flush();
    expect(results.at(-1)).toEqual({ kind: "failed" });
    expect(fake.applied).toEqual([plRooms]);
    expect(report).toHaveBeenCalledExactlyOnceWith(expect.any(Error));
  });

  it("keeps the old texts while the new language is being fetched", async () => {
    const fake = fakeLoading();
    const results: RoomsLoadState[] = [];
    const first = start(fake, "pl", results);
    fake.modules[0]?.resolve(moduleA);
    fake.texts.get("pl")?.[0]?.resolve(plRooms);
    await flush();
    first();
    const second = start(fake, "en", results);
    await flush();
    expect(fake.applied).toEqual([plRooms]);
    fake.texts.get("en")?.[0]?.resolve(enRooms);
    await flush();
    expect(fake.applied).toEqual([plRooms, enRooms]);
    second();
  });

  it("takes the last of two quick language changes, also when the earlier file arrives later", async () => {
    const fake = fakeLoading();
    const results: RoomsLoadState[] = [];
    const de = await startGermanAfterCancelledEnglish(fake, results);
    fake.texts.get("de")?.[0]?.resolve(deRooms);
    await flush();
    expect(results.at(-1)).toEqual({ kind: "ready", module: moduleA });
    fake.texts.get("en")?.[0]?.resolve(enRooms);
    await flush();
    expect(results.at(-1)).toEqual({ kind: "ready", module: moduleA });
    expect(fake.applied).toEqual([plRooms, deRooms]);
    de();
  });

  it("ignores an earlier file that arrives while the last one is still on its way", async () => {
    const fake = fakeLoading();
    const results: RoomsLoadState[] = [];
    const de = await startGermanAfterCancelledEnglish(fake, results);
    fake.texts.get("en")?.[0]?.resolve(enRooms);
    await flush();
    expect(results.at(-1)).toEqual({ kind: "ready", module: moduleA });
    expect(fake.applied).toEqual([plRooms]);
    fake.texts.get("de")?.[0]?.resolve(deRooms);
    await flush();
    expect(results.at(-1)).toEqual({ kind: "ready", module: moduleA });
    expect(fake.applied).toEqual([plRooms, deRooms]);
    de();
  });

  it("changes nothing later when the loading screen is left before the files arrive", async () => {
    const fake = fakeLoading();
    const results: RoomsLoadState[] = [];
    const cancel = start(fake, "pl", results);
    cancel();
    fake.modules[0]?.resolve(moduleA);
    fake.texts.get("pl")?.[0]?.resolve(plRooms);
    await flush();
    expect(results).toEqual([]);
    expect(fake.applied).toEqual([]);
  });

  it("does not open the rooms in the old language when the module is slow and the new texts fail", async () => {
    const fake = fakeLoading();
    const results: RoomsLoadState[] = [];
    const pl = start(fake, "pl", results);
    fake.texts.get("pl")?.[0]?.resolve(plRooms);
    await flush();
    expect(results).toEqual([]);
    expect(fake.applied).toEqual([]);
    pl();
    const en = start(fake, "en", results);
    fake.texts.get("en")?.[0]?.reject(new Error("no English texts"));
    await flush();
    expect(results).toEqual([{ kind: "failed" }]);
    fake.modules[0]?.resolve(moduleA);
    await flush();
    expect(results).toEqual([{ kind: "failed" }]);
    expect(fake.applied).toEqual([]);
    en();
  });
});

const mocked = vi.hoisted(() => ({ failTexts: true, failModule: true, failSheet: false, sheets: 0 }));
vi.mock("./load-stylesheet", () => ({
  loadStylesheet: () => {
    mocked.sheets += 1;
    return mocked.failSheet ? Promise.reject(new Error("Stylesheet not loaded")) : Promise.resolve();
  },
}));
vi.mock("../text/rooms/fr", () => {
  if (mocked.failTexts) throw new TypeError("Failed to fetch dynamically imported module");
  return { rooms: {} };
});
vi.mock("./rooms/rooms-entry", () => {
  if (mocked.failModule) throw new TypeError("Failed to fetch dynamically imported module");
  return { RoomsApp: () => null };
});

describe("a rejected import", () => {
  it("is not kept as the answer to the next request of the room texts", async () => {
    await expect(loadRoomsTexts("fr")).rejects.toBeInstanceOf(Error);
    mocked.failTexts = false;
    await expect(loadRoomsTexts("fr")).resolves.toBeDefined();
  });

  it("is not kept as the answer to the next request of the rooms module", async () => {
    await expect(loadRoomsModule()).rejects.toBeInstanceOf(Error);
    mocked.failModule = false;
    mocked.failSheet = true;
    // The module without its stylesheet is not ready either: a screen is never drawn bare.
    await expect(loadRoomsModule()).rejects.toThrow("Stylesheet not loaded");
    mocked.failSheet = false;
    const asked = mocked.sheets;
    await expect(loadRoomsModule()).resolves.toHaveProperty("RoomsApp");
    expect(mocked.sheets).toBe(asked + 1);
  });
});
