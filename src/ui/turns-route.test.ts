import { describe, expect, it, vi } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS, type JumpScore } from "../game/competition";
import { startRun, withNextRound, withScore } from "../game/competition-run";
import { keptOf, type SavedContest } from "../game/contest-save";
import { OWN_HILLS } from "../game/hill-choice";
import { DEFAULT_TURNS_SETUP, turnsCompetitionSettings } from "../game/turns";
import { emptySave, withContest, withSettings, type SaveData } from "../storage/save-data";
import { loadSave, memoryBackend, saveSave, type StorageBackend } from "../storage/save-store";
import { saveSync } from "./save-sync";
import { clearTurns, keepStoredUnlessTurns } from "./turns-route";

const hill = OWN_HILLS[0];

/** A game of turns drawn from `seed`, kept at the board between rounds or at its finished result. */
function turnsContest(stage: "between" | "finished", seed = 7): SavedContest {
  if (!hill) throw new Error("no hill");
  const setup = turnsCompetitionSettings(DEFAULT_COMPETITION_SETTINGS, DEFAULT_TURNS_SETUP.players, hill.id);
  const start = startRun([hill], setup, seed, () => 1, "centimetre");
  if (start === null) throw new Error("no run");
  const score: JumpScore = { distanceM: 90, points: 100, fell: false };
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

/**
 * A window that holds `known`, the game of turns it last stored or resumed, over a storage that holds `stored` by
 * now, ends or leaves that game. Gives the individual contest's place in the window and in the storage.
 */
async function removeKnown(known: SavedContest, stored: SavedContest | null, backend = memoryBackend()) {
  await saveSave(backend, withContest(emptySave(), "individual", stored));
  const window = windowOn(backend, withContest(emptySave(), "individual", known));
  window.sync.update({
    next: clearTurns(known),
    keep: keepStoredUnlessTurns(known),
    onStored: () => undefined,
  });
  await settled();
  return { window: window.save().contests.individual, storage: (await loadSave(backend)).contests.individual };
}

describe.each(["between", "finished"] as const)("removing a game of turns in two windows, %s", (stage) => {
  const mine = turnsContest(stage);

  it("removes its own game where the place still holds it", async () => {
    expect((await removeKnown(mine, mine)).storage).toBeNull();
  });

  it("keeps another game of turns, though it looks the same, in the storage and in the window", async () => {
    const another = { ...mine, drawSeed: 8 };
    const after = await removeKnown(mine, another);
    expect(after.storage).toEqual(another);
    expect(after.window).toEqual(another);
  });

  it("keeps an ordinary competition another window started", async () => {
    const ordinary = ordinaryContest();
    expect((await removeKnown(mine, ordinary)).storage).toEqual(ordinary);
  });
});

describe("removing a game of turns that went on in another window", () => {
  it("keeps the result the window has not seen", async () => {
    const finished = turnsContest("finished");
    expect((await removeKnown(turnsContest("between"), finished)).storage).toEqual(finished);
  });

  it("removes an earlier state of a game whose result the window has seen", async () => {
    expect((await removeKnown(turnsContest("finished"), turnsContest("between"))).storage).toBeNull();
  });

  it("leaves an ordinary competition in the window when the write fails", async () => {
    const ordinary = ordinaryContest();
    const failing: StorageBackend = { ...memoryBackend(), set: () => Promise.reject(new Error("full")) };
    const window = windowOn(failing, withContest(emptySave(), "individual", ordinary));
    const mine = turnsContest("between");
    window.sync.update({ next: clearTurns(mine), keep: keepStoredUnlessTurns(mine), onStored: () => undefined });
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
  window.sync.update({ next: clearTurns(mine), keep: keepStoredUnlessTurns(mine), onStored: () => undefined });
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

describe("a removal of a game of turns that the storage refused", () => {
  const mine = turnsContest("between");

  it.each([
    ["another game of turns", { ...mine, drawSeed: 8 }],
    ["an ordinary competition", ordinaryContest()],
  ])("keeps %s of another window when a later change is stored", async (_name, other) => {
    const here = await refusedRemoval(mine, other);
    here.recover();
    await here.change(soundOff);
    expect(await here.storage()).toEqual(other);
    expect(here.window.save().contests.individual).toEqual(other);
  });

  it("removes the game with the next change when nothing else took its place", async () => {
    const here = await refusedRemoval(mine, mine);
    here.recover();
    await here.change(soundOff);
    expect(await here.storage()).toBeNull();
    expect(here.window.save().contests.individual).toBeNull();
  });

  it("does not bring the game back when the stored save is read again first", async () => {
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
