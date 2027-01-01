import { describe, expect, it, vi } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS, type JumpScore } from "../game/competition";
import { startRun, withNextRound, withScore } from "../game/competition-run";
import { keptOf, type SavedContest } from "../game/contest-save";
import { OWN_HILLS } from "../game/hill-choice";
import { emptySave, withContest, withSettings, type SaveData } from "../storage/save-data";
import { SAVE_KEY, loadSave, memoryBackend, saveSave, type StorageBackend } from "../storage/save-store";
import { ownContests } from "./contest-removal";
import { saveSync } from "./save-sync";

const hill = OWN_HILLS[0];

/** A competition of two players whose jumps score `points`, at the board between rounds or at its finished result. */
function sharedContest(stage: "between" | "finished", points = 100): SavedContest {
  if (!hill) throw new Error("no hill");
  const setup = {
    ...DEFAULT_COMPETITION_SETTINGS,
    players: DEFAULT_COMPETITION_SETTINGS.players.map((_on, slot) => slot < 2),
    cpus: DEFAULT_COMPETITION_SETTINGS.cpus.map((cpu) => ({ ...cpu, on: false })),
  };
  const start = startRun([hill], setup, 7, () => 1, "centimetre");
  if (start === null) throw new Error("no run");
  const score: JumpScore = { distanceM: 90, points, fell: false };
  let run = start;
  for (let played = 0; played < (stage === "finished" ? 4 : 2); played++) {
    run = withScore(played === 2 ? withNextRound(run) : run, score);
  }
  return keptOf(run, "board");
}

/** A competition of one player on one hill, at its first board. */
function ordinaryContest(): SavedContest {
  if (!hill) throw new Error("no hill");
  const run = startRun([hill], DEFAULT_COMPETITION_SETTINGS, 3, () => 1, "centimetre");
  if (run === null) throw new Error("no run");
  return keptOf(run, "board");
}

/** Lets the writes and reads under way finish. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

function windowOn(backend: StorageBackend, held: SaveData) {
  let save = held;
  const sync = saveSync(backend, (update) => {
    save = update(save);
  });
  sync.loaded(held);
  return { sync, save: () => save };
}

/** The removal by a window that has put `known` in the save. */
function removalOf(known: SavedContest) {
  const own = ownContests();
  own.put(known);
  return { ...own.remove("individual"), onStored: () => undefined };
}

/**
 * A window that holds `known`, the competition it last stored or resumed, over a storage that holds `stored` by
 * now, ends or leaves that game. Gives the individual contest's place in the window and in the storage.
 */
async function removeKnown(known: SavedContest, stored: SavedContest | null, backend = memoryBackend()) {
  await saveSave(backend, withContest(emptySave(), "individual", stored));
  const window = windowOn(backend, withContest(emptySave(), "individual", known));
  window.sync.update(removalOf(known));
  await settled();
  return { window: window.save().contests.individual, storage: (await loadSave(backend)).contests.individual };
}

describe.each(["between", "finished"] as const)("removing a competition in two windows, %s", (stage) => {
  const mine = sharedContest(stage);

  it("removes its own competition where the place still holds it", async () => {
    expect((await removeKnown(mine, mine)).storage).toBeNull();
  });

  it("keeps another competition of the same players in the storage and in the window", async () => {
    const another = sharedContest(stage, 90);
    const after = await removeKnown(mine, another);
    expect(after.storage).toEqual(another);
    expect(after.window).toEqual(another);
  });

  it("keeps an ordinary competition another window started", async () => {
    const ordinary = ordinaryContest();
    expect((await removeKnown(mine, ordinary)).storage).toEqual(ordinary);
  });
});

describe("removing a competition that went on in another window", () => {
  it("keeps the result the window has not seen", async () => {
    const finished = sharedContest("finished");
    expect((await removeKnown(sharedContest("between"), finished)).storage).toEqual(finished);
  });

  it("leaves an ordinary competition in the window when the write fails", async () => {
    const ordinary = ordinaryContest();
    const failing: StorageBackend = { ...memoryBackend(), set: () => Promise.reject(new Error("full")) };
    const window = windowOn(failing, withContest(emptySave(), "individual", ordinary));
    const mine = sharedContest("between");
    window.sync.update(removalOf(mine));
    await settled();
    expect(window.save().contests.individual).toEqual(ordinary);
  });
});

/** A window holding `mine` over a storage with `stored`, after its removal of `mine` could not be written. */
async function refusedRemoval(mine: SavedContest, stored: SavedContest) {
  const memory = memoryBackend();
  await saveSave(memory, withContest(emptySave(), "individual", stored));
  let full = true;
  let delayMs = 0;
  const late = <T>(call: () => Promise<T>): Promise<T> =>
    delayMs === 0 ? call() : new Promise((resolve) => setTimeout(resolve, delayMs)).then(call);
  const backend: StorageBackend = {
    ...memory,
    get: (key) => late(() => memory.get(key)),
    set: (key, value) => late(() => (full ? Promise.reject(new Error("The storage is full")) : memory.set(key, value))),
  };
  const window = windowOn(backend, withContest(emptySave(), "individual", mine));
  window.sync.update(removalOf(mine));
  await settled();
  const change = async (next: (save: SaveData) => SaveData) => {
    window.sync.update({ next, onStored: () => undefined });
    await settled();
  };
  return {
    window,
    change,
    recover: () => void (full = false),
    /** Makes every later call of the storage answer only after `ms`. */
    slowDown: (ms: number) => void (delayMs = ms),
    /** Another window stores `contest` in the place. */
    otherStores: async (contest: SavedContest) => {
      await saveSave(memory, withContest(emptySave(), "individual", contest));
    },
    storage: async () => (await loadSave(memory)).contests.individual,
  };
}

const soundOff = (save: SaveData) => withSettings(save, { sound: false });

describe("a removal of a competition that the storage refused", () => {
  const mine = sharedContest("between");

  it.each([
    ["another competition of the same players", sharedContest("between", 90)],
    ["an ordinary competition", ordinaryContest()],
  ])("keeps %s of another window when a later change is stored", async (_name, other) => {
    const here = await refusedRemoval(mine, other);
    here.recover();
    await here.change(soundOff);
    expect(await here.storage()).toEqual(other);
    expect(here.window.save().contests.individual).toEqual(other);
  });

  it("removes it with the next change when nothing else took its place", async () => {
    const here = await refusedRemoval(mine, mine);
    here.recover();
    await here.change(soundOff);
    expect(await here.storage()).toBeNull();
    expect(here.window.save().contests.individual).toBeNull();
  });

  it("does not bring it back when the stored save is read again first", async () => {
    const here = await refusedRemoval(mine, mine);
    here.window.sync.refresh();
    await settled();
    expect(here.window.save().contests.individual).toBeNull();
  });

  it("keeps a competition the window has started since", async () => {
    const here = await refusedRemoval(mine, mine);
    const started = ordinaryContest();
    here.recover();
    await here.change((save) => withContest(save, "individual", started));
    expect(await here.storage()).toEqual(started);
    expect(here.window.save().contests.individual).toEqual(started);
  });

  // The second change falls between the first write and the read that shows the window what it left.
  it.each([35, 40])("keeps another window's competition through two changes %i ms apart", async (apartMs) => {
    const other = ordinaryContest();
    const here = await refusedRemoval(mine, other);
    here.recover();
    here.slowDown(5);
    vi.useFakeTimers();
    here.window.sync.update({ next: soundOff, onStored: () => undefined });
    await vi.advanceTimersByTimeAsync(apartMs);
    here.window.sync.update({ next: (save) => withSettings(save, { sound: true }), onStored: () => undefined });
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    expect(await here.storage()).toEqual(other);
    expect(here.window.save().contests.individual).toEqual(other);
  });

  it("does not bring back a competition the window has taken in since, resumed and ended", async () => {
    const here = await refusedRemoval(mine, mine);
    const other = ordinaryContest();
    await here.otherStores(other);
    here.window.sync.refresh();
    await settled();
    expect(here.window.save().contests.individual).toEqual(other);
    await here.change((save) => withContest(save, "individual", other));
    here.recover();
    await here.change((save) => withContest(save, "individual", null));
    expect(await here.storage()).toBeNull();
    expect(here.window.save().contests.individual).toBeNull();
  });
});

/** One window whose writes the storage refuses while `full` is set, with what it has put in the save. */
function playingWindow() {
  const memory = memoryBackend();
  const storage = { full: false };
  const backend: StorageBackend = {
    ...memory,
    set: (key, value) => (storage.full ? Promise.reject(new Error("The storage is full")) : memory.set(key, value)),
  };
  const window = windowOn(backend, emptySave());
  const own = ownContests();
  return {
    storage,
    put: async (contest: SavedContest) => {
      window.sync.update({
        next: (save) => withContest(save, contest.settings.kind, contest),
        onStored: own.put(contest),
      });
      await settled();
    },
    remove: async (kind: SavedContest["settings"]["kind"]) => {
      window.sync.update({ ...own.remove(kind), onStored: () => undefined });
      await settled();
    },
    change: async () => {
      window.sync.update({ next: soundOff, onStored: () => undefined });
      await settled();
    },
    otherStores: (contest: SavedContest) => saveSave(memory, withContest(emptySave(), contest.settings.kind, contest)),
    owns: own.owns,
    shown: () => window.save().contests,
    stored: async () => (await loadSave(memory)).contests,
  };
}

describe("a competition one of whose writes the storage refused", () => {
  const between = sharedContest("between");
  const finished = sharedContest("finished");

  it("does not come back in its earlier state once it is ended", async () => {
    const here = playingWindow();
    await here.put(between);
    here.storage.full = true;
    await here.put(finished);
    here.storage.full = false;
    await here.remove("individual");
    expect((await here.stored()).individual).toBeNull();
    expect(here.shown().individual).toBeNull();
  });

  it("gives way to what another window stored meanwhile, even an earlier state of its own stored before", async () => {
    const here = playingWindow();
    await here.put(between);
    await here.put(finished);
    // The write of `finished` landed, so `between` in the storage is another window's doing.
    await here.otherStores(between);
    await here.remove("individual");
    expect((await here.stored()).individual).toEqual(between);
  });

  it("stays when it is opened again after a refused removal", async () => {
    const here = playingWindow();
    await here.put(between);
    here.storage.full = true;
    await here.remove("individual");
    here.storage.full = false;
    await here.put(between);
    await here.change();
    expect((await here.stored()).individual).toEqual(between);
    expect(here.shown().individual).toEqual(between);
  });

  it("is taken out when its write lands only after the removal", async () => {
    const memory = memoryBackend();
    const late = Promise.withResolvers<undefined>();
    let held = false;
    const window = windowOn(
      {
        ...memory,
        set: async (key, value) => {
          const waits = held && key === SAVE_KEY;
          if (waits) {
            held = false;
            await late.promise;
          }
          await memory.set(key, value);
        },
      },
      emptySave(),
    );
    const own = ownContests();
    held = true;
    window.sync.update({
      next: (save) => withContest(save, "individual", finished),
      onStored: own.put(finished),
    });
    await settled();
    window.sync.update({ ...own.remove("individual"), onStored: () => undefined });
    await settled();
    late.resolve(undefined);
    await settled();
    window.sync.update({ next: soundOff, onStored: () => undefined });
    await settled();
    expect((await loadSave(memory)).contests.individual).toBeNull();
    expect(window.save().contests.individual).toBeNull();
  });

  it("leaves a team competition alone", async () => {
    const run = hill && startRun([hill], { ...DEFAULT_COMPETITION_SETTINGS, kind: "team" }, 3, () => 1, "centimetre");
    if (!run) throw new Error("no run");
    const team = keptOf(run, "board");
    const here = playingWindow();
    await here.put(team);
    await here.put(between);
    await here.remove("individual");
    expect(here.shown().individual).toBeNull();
    expect(here.shown().team).toEqual(team);
  });

  it("is the window's own only in the state put last", () => {
    const own = ownContests();
    expect(own.owns(between)).toBe(false);
    own.put(between);
    own.put(finished);
    expect(own.owns(finished)).toBe(true);
    expect(own.owns(between)).toBe(false);
  });
});
