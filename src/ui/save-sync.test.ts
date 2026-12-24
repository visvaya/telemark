import { describe, expect, it } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS } from "../game/competition";
import { startRun } from "../game/competition-run";
import { keptOf } from "../game/contest-save";
import { OWN_HILLS } from "../game/hill-choice";
import { emptySave, withContest, withJump, withSettings, type SaveData } from "../storage/save-data";
import {
  SAVE_KEY,
  TEAM_CONTEST_KEY,
  loadSave,
  memoryBackend,
  saveSave,
  type StorageBackend,
} from "../storage/save-store";
import type { RecordWrite } from "./record-save";
import { saveSync } from "./save-sync";

/** Lets the reads, writes and notices under way finish. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A window holding `held`, as after its first read; `change` changes a setting, which begins a write. */
function windowHolding(backend: StorageBackend, held: SaveData) {
  let shown = emptySave();
  const sync = saveSync(backend, (update) => {
    shown = update(shown);
  });
  sync.loaded(held);
  const change = () => sync.update({ next: (save) => withSettings(save, { sound: false }), onStored: () => undefined });
  return { sync, change, shown: () => shown };
}

/** The save as stored with a competition this game cannot read. */
const NEWER = JSON.stringify({ ...emptySave(), contest: { of: "a newer game" } });

/** A backend whose first read of the save answers with `NEWER`, and only once `answer` is called. */
function lateRead(backend: StorageBackend) {
  const held = Promise.withResolvers<string>();
  let waiting = true;
  return {
    backend: {
      ...backend,
      get: (key: string) => {
        if (key !== SAVE_KEY || !waiting) return backend.get(key);
        waiting = false;
        return held.promise;
      },
    },
    answer: () => held.resolve(NEWER),
  };
}

describe("reading the save another window stored", () => {
  it.each([
    ["with no write under way", false],
    ["while this window is storing", true],
  ])("forgets an unread competition that window ended, %s", async (_name, storing) => {
    const backend = memoryBackend();
    await backend.set(SAVE_KEY, NEWER);
    const held = await loadSave(backend);
    await backend.set(SAVE_KEY, JSON.stringify(emptySave()));
    // A write of this window does not end here.
    const here = windowHolding({ ...backend, set: () => new Promise<void>(() => undefined) }, held);
    if (storing) here.change();
    here.sync.refresh();
    await settled();
    expect(here.shown().unreadContests).toBeUndefined();
  });

  it("does not bring back an unread competition this window dropped after the read began", async () => {
    // The window has stored a save without it since, which the read under way does not show.
    const late = lateRead(memoryBackend());
    const here = windowHolding(late.backend, emptySave());
    here.sync.refresh();
    here.change();
    await settled();
    late.answer();
    await settled();
    expect(here.shown().unreadContests).toBeUndefined();
  });

  it("brings back an unread competition only of the kinds this window still holds unread", async () => {
    const backend = memoryBackend();
    await backend.set(SAVE_KEY, NEWER);
    await backend.set(TEAM_CONTEST_KEY, JSON.stringify({ of: "a newer game too" }));
    const held = await loadSave(backend);
    // The window has dropped the individual one since the read began; the team one it still holds.
    await backend.set(SAVE_KEY, JSON.stringify(emptySave()));
    const late = lateRead(backend);
    const here = windowHolding(late.backend, { ...held, unreadContests: { team: held.unreadContests?.team } });
    here.sync.refresh();
    here.change();
    await settled();
    late.answer();
    await settled();
    expect(here.shown().unreadContests).toEqual({ team: { of: "a newer game too" } });
  });

  it("takes in another window's competition from a host that rejects a key never written", async () => {
    const memory = memoryBackend();
    const backend = {
      ...memory,
      get: async (key: string) => {
        const value = await memory.get(key);
        if (value === null) throw new Error("no such key");
        return value;
      },
    };
    const hill = OWN_HILLS[0];
    const run = hill ? startRun([hill], DEFAULT_COMPETITION_SETTINGS, 3, () => 1) : null;
    if (!run) throw new Error("no run");
    await saveSave(backend, withContest(emptySave(), "individual", keptOf(run, "board")));
    const held = withContest(emptySave(), "team", keptOf(run, "board"));
    const next = await new Promise<SaveData>((resolve) => {
      saveSync(backend, (update) => resolve(update(held))).refresh();
    });
    expect(next.contests.individual).not.toBeNull();
    // Its team competition stays: the failed read says nothing about it.
    expect(next.contests.team).toBe(held.contests.team);
  });

  it("ignores a read that arrives after the one of a later read", async () => {
    // A host storage may answer out of order.
    const answers: ((json: string) => void)[] = [];
    const get = (key: string) =>
      key === SAVE_KEY ? new Promise<string>((resolve) => answers.push(resolve)) : Promise.resolve(null);
    const backend = { ...memoryBackend(), get };
    let window = emptySave();
    const sync = saveSync(backend, (update) => {
      window = update(window);
    });
    sync.refresh();
    sync.refresh();
    answers[1]?.(JSON.stringify(emptySave()));
    answers[0]?.(JSON.stringify({ ...emptySave(), contest: { of: "a newer game" } }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(window.unreadContests).toBeUndefined();
  });
});

describe("changing the save while the stored one is being read", () => {
  const jump = { distanceM: 30, points: 40, fell: false };

  /** A window over a stored save with a setting and a record of its own. */
  async function windowOverStored() {
    const backend = memoryBackend();
    const stored = withSettings(withJump(emptySave(), "own-3", jump, new Date(0), "A"), { vibration: false });
    await saveSave(backend, stored);
    let window = emptySave();
    const sync = saveSync(backend, (update) => {
      window = update(window);
    });
    return { backend, sync, shown: () => window };
  }

  const kept = { settings: { countVisits: false, vibration: false }, records: { "own-3": { holder: "A" } } };

  it.each([
    ["before the read ends", true],
    ["after the read ends", false],
  ])("keeps what was stored and the change made %s", async (_name, early) => {
    const { backend, sync, shown } = await windowOverStored();
    const read = await loadSave(backend);
    const writes: RecordWrite[] = [];
    const change = () =>
      sync.update({
        next: (current) => withSettings(current, { countVisits: false }),
        onStored: (write) => writes.push(write),
      });
    if (early) change();
    // Shown at once, and nothing is written over the stored save before it is read.
    expect(shown().settings.countVisits).toBe(!early);
    await settled();
    expect(writes).toEqual([]);
    sync.loaded(read);
    if (!early) change();
    await settled();
    expect(writes).toEqual(["stored"]);
    expect(shown()).toMatchObject(kept);
    expect(await loadSave(backend)).toMatchObject(kept);
  });

  const soundOff = { next: (save: SaveData) => withSettings(save, { sound: false }), onStored: () => undefined };

  it("makes an early change to what another window has stored since the read", async () => {
    const { backend, sync, shown } = await windowOverStored();
    const read = await loadSave(backend);
    sync.update(soundOff);
    // Before this window's startup is over, another one stores a setting and the competition it has begun.
    const hill = OWN_HILLS[0];
    const run = hill ? startRun([hill], DEFAULT_COMPETITION_SETTINGS, 3, () => 1) : null;
    if (!run) throw new Error("no run");
    const begun = keptOf(run, "board");
    await saveSave(backend, withContest(withSettings(read, { vibration: true }), "individual", begun));
    sync.loaded(read);
    await settled();
    const both = { settings: { sound: false, vibration: true }, contests: { individual: begun } };
    expect(await loadSave(backend)).toMatchObject(both);
    expect(shown()).toMatchObject(both);
  });

  it("stores an early change with the save read at startup when storage cannot be read for the write", async () => {
    const { backend } = await windowOverStored();
    const read = await loadSave(backend);
    const sync = saveSync({ ...backend, get: () => Promise.reject(new Error("blocked")) }, () => undefined);
    sync.update(soundOff);
    sync.loaded(read);
    await settled();
    expect(await loadSave(backend)).toMatchObject({
      settings: { sound: false, vibration: false },
      records: { "own-3": { holder: "A" } },
    });
  });

  it("does not leave an older startup read over a newer save a refresh has taken in", async () => {
    const { backend, sync, shown } = await windowOverStored();
    const read = await loadSave(backend);
    // Another window stores between the startup read and its end, and this one reads that again first.
    await saveSave(backend, withSettings(read, { vibration: true }));
    sync.refresh();
    await settled();
    sync.loaded(read);
    await settled();
    expect(shown().settings.vibration).toBe(true);
  });

  it("stores a change made right after the startup read on top of what a refresh took in", async () => {
    const { backend, sync, shown } = await windowOverStored();
    const read = await loadSave(backend);
    await saveSave(backend, withSettings(read, { vibration: true }));
    sync.refresh();
    await settled();
    sync.loaded(read);
    // At once, before the save is read again.
    sync.update(soundOff);
    await settled();
    const both = { settings: { sound: false, vibration: true } };
    expect(shown()).toMatchObject(both);
    expect(await loadSave(backend)).toMatchObject(both);
  });

  it("keeps the rest of a stored group when an early change edits one value of it", async () => {
    const backend = memoryBackend();
    const { competition, outfit } = emptySave().settings;
    const cpus = competition.cpus.map((cpu, i) => (i === 7 ? { ...cpu, on: true } : cpu));
    await saveSave(backend, withSettings(emptySave(), { competition: { ...competition, doubleCup: true, cpus } }));
    let window = emptySave();
    const sync = saveSync(backend, (update) => {
      window = update(window);
    });
    // Edited on a screen that shows the defaults, as the stored save is not in yet.
    const shown = window.settings;
    const players = shown.competition.players.map((on, i) => (i === 1 ? true : on));
    const change = { competition: { ...shown.competition, players }, outfit: { ...outfit, helmet: 3 } };
    sync.update({ next: (current) => withSettings(current, change, shown), onStored: () => undefined });
    sync.loaded(await loadSave(backend));
    await settled();
    const edited = {
      competition: { ...competition, doubleCup: true, cpus, players },
      outfit: { ...outfit, helmet: 3 },
    };
    expect(window.settings).toMatchObject(edited);
    expect((await loadSave(backend)).settings).toMatchObject(edited);
  });

  it("keeps an early change on screen when the stored save is read again meanwhile", async () => {
    const { sync, shown } = await windowOverStored();
    sync.update(soundOff);
    sync.refresh();
    await settled();
    expect(shown().settings.sound).toBe(false);
  });

  it("writes nothing for an early change that leaves the stored save as it was", async () => {
    const { backend, sync, shown } = await windowOverStored();
    const writes: RecordWrite[] = [];
    // A shorter jump than the stored record.
    sync.update({
      next: (current) => withJump(current, "own-3", { distanceM: 10, points: 5, fell: false }, new Date(1), "B"),
      onStored: (write) => writes.push(write),
    });
    const read = await loadSave(backend);
    sync.loaded(read);
    await settled();
    expect(shown()).toBe(read);
    expect(writes).toEqual(["unchanged"]);
  });
});
