import { describe, expect, it, vi } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS } from "../game/competition";
import { startRun } from "../game/competition-run";
import { keptOf } from "../game/contest-save";
import { OWN_HILLS } from "../game/hill-choice";
import { emptySave, withChallenge, withContest, withJump, withSettings, type SaveData } from "../storage/save-data";
import {
  CHALLENGE_KEY,
  SAVE_KEY,
  TEAM_CONTEST_KEY,
  loadSave,
  memoryBackend,
  openSave,
  saveSave,
  type StorageBackend,
} from "../storage/save-store";
import type { RecordWrite } from "./record-save";
import { saveSync } from "./save-sync";

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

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
    const run = hill ? startRun([hill], DEFAULT_COMPETITION_SETTINGS, 3, () => 1, "dsj2") : null;
    if (!run) throw new Error("no run");
    await saveSave(backend, withContest(emptySave(), "individual", keptOf(run, "board")));
    const held = withContest(emptySave(), "team", keptOf(run, "board"));
    const here = windowHolding(backend, held);
    here.sync.refresh();
    await settled();
    const next = here.shown();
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
    const run = hill ? startRun([hill], DEFAULT_COMPETITION_SETTINGS, 3, () => 1, "dsj2") : null;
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

  it("stores no permission to count visits when the save it changes is broken", async () => {
    const backend = memoryBackend();
    await backend.set(SAVE_KEY, "{");
    const sync = saveSync(backend, () => undefined);
    sync.update({ next: (save) => withSettings(save, { sound: false }), onStored: () => undefined });
    sync.loaded(await loadSave(backend));
    await settled();
    expect((await loadSave(backend)).settings).toMatchObject({ sound: false, countVisits: false });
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

describe("the update the screen is given", () => {
  it("is not what stores a change: it may be run later, twice or never", async () => {
    const backend = memoryBackend();
    const set = vi.spyOn(backend, "set");
    const updates: ((current: SaveData) => SaveData)[] = [];
    const sync = saveSync(backend, (update) => updates.push(update));
    sync.loaded(emptySave());
    sync.update({ next: (save) => withSettings(save, { sound: false }), onStored: () => undefined });
    await settled();
    expect((await loadSave(backend)).settings.sound).toBe(false);
    const writes = set.mock.calls.length;
    for (const update of [...updates, ...updates]) update(emptySave());
    await settled();
    expect(set).toHaveBeenCalledTimes(writes);
  });
});

describe("a write the storage refuses", () => {
  it("is told as failed, stays on the screen and is stored with the next change", async () => {
    const memory = memoryBackend();
    let full = true;
    const backend: StorageBackend = {
      ...memory,
      set: (key, value) => (full ? Promise.reject(new Error("The storage is full")) : memory.set(key, value)),
    };
    const { sync, shown } = windowHolding(backend, emptySave());
    const told: RecordWrite[] = [];
    const onStored = (write: RecordWrite) => told.push(write);
    sync.update({ next: (save) => withSettings(save, { sound: false }), onStored });
    await settled();
    expect(told).toEqual(["failed"]);
    expect(shown().settings.sound).toBe(false);

    full = false;
    sync.update({ next: (save) => withSettings(save, { vibration: false }), onStored });
    await settled();
    expect(told).toEqual(["failed", "stored"]);
    expect((await loadSave(backend)).settings).toMatchObject({ sound: false, vibration: false });
  });
});

describe("a write of another window", () => {
  // Chromium and WebKit can bring the message of a write before the value in localStorage.
  it("is taken in when the storage reports it", async () => {
    const view = new EventTarget();
    vi.stubGlobal("addEventListener", view.addEventListener.bind(view));
    vi.stubGlobal("removeEventListener", view.removeEventListener.bind(view));
    const backend = memoryBackend();
    const here = windowHolding(backend, emptySave());
    const stop = here.sync.connect();
    await saveSave(backend, withSettings(emptySave(), { sound: false }));
    view.dispatchEvent(new Event("storage"));
    await settled();
    expect(here.shown().settings.sound).toBe(false);
    stop();
    vi.unstubAllGlobals();
  });
});

/** A storage kept by the browser whose first `times` reads of each of `keys` fail. */
function failingFirst(times: number, ...keys: string[]) {
  const memory = memoryBackend();
  const left = new Map(keys.map((key) => [key, times]));
  const allow = () => left.clear();
  const get = (key: string) => {
    const failures = left.get(key) ?? 0;
    if (failures === 0) return memory.get(key);
    left.set(key, failures - 1);
    return Promise.reject(new Error("read failed"));
  };
  return { memory, backend: { ...memory, name: "localStorage", get }, allow };
}

type Change = (save: SaveData) => SaveData;

/** A window over the storage, started as the game starts one. */
async function started(
  backend: StorageBackend,
  {
    early = [],
    paused = [],
    elsewhere,
    onRead,
  }: {
    /** Changes made while the save is being read. */
    early?: Change[];
    /** Changes made in the pause after a failed read. */
    paused?: Change[];
    /** What another window stores in that pause. */
    elsewhere?: () => Promise<unknown>;
    /** Runs once the read has ended. */
    onRead?: () => unknown;
  } = {},
) {
  let shown = emptySave();
  const sync = saveSync(backend, (update) => {
    shown = update(shown);
  });
  const told: RecordWrite[] = [];
  const onStored = (write: RecordWrite) => told.push(write);
  const update = (next: Change) => sync.update({ next, onStored });
  early.forEach(update);
  const read = await openSave(backend, () => {
    paused.splice(0).forEach(update);
    return Promise.resolve(elsewhere?.());
  });
  await onRead?.();
  sync.loaded(read);
  await settled();
  const change = async (next: Change) => {
    update(next);
    await settled();
  };
  return { change, told, shown: () => shown };
}

const soundOff = (save: SaveData) => withSettings(save, { sound: false });

function competition(kind: "individual" | "team") {
  const [hill] = OWN_HILLS;
  const run = hill ? startRun([hill], { ...DEFAULT_COMPETITION_SETTINGS, kind }, 3, () => 1, "dsj2") : null;
  if (!run) throw new Error("no run");
  return keptOf(run, "board");
}

describe("a window whose first read of the stored save failed", () => {
  const stored = [
    (save: SaveData) => withSettings(save, { vibration: false }),
    (save: SaveData) => withJump(save, "own-3", { distanceM: 30, points: 40, fell: false }, new Date(0), "A"),
    (save: SaveData) => withContest(save, "individual", competition("individual")),
    (save: SaveData) => withContest(save, "team", competition("team")),
    (save: SaveData) =>
      withChallenge(save, () => ({ key: "k".repeat(43), name: "Ola", days: ["2027-01-15"], pending: null })),
  ].reduce((save, next) => next(save), emptySave());

  it.each([
    ["the save", SAVE_KEY],
    ["the team competition", TEAM_CONTEST_KEY],
    ["the daily challenge", CHALLENGE_KEY],
  ])("reads again and keeps what is stored when the read of %s fails once", async (_name, key) => {
    const { memory, backend } = failingFirst(1, key);
    await saveSave(memory, stored);
    const here = await started(backend);
    expect(plain(here.shown())).toEqual(plain(stored));
    await here.change(soundOff);
    expect(here.told).toEqual(["stored"]);
    expect(plain(await loadSave(memory))).toEqual(plain(soundOff(stored)));
  });

  it("keeps the save it has read when only a later try cannot read it", async () => {
    const memory = memoryBackend();
    await saveSave(memory, stored);
    let starting = true;
    let saveReads = 0;
    const get = (key: string) => {
      const fails = starting && (key === TEAM_CONTEST_KEY || (key === SAVE_KEY && ++saveReads > 1));
      return fails ? Promise.reject(new Error("read")) : memory.get(key);
    };
    const here = await started({ ...memory, name: "localStorage", get }, { onRead: () => void (starting = false) });
    await here.change(soundOff);
    const kept = await loadSave(memory);
    expect(kept.settings).toEqual(soundOff(stored).settings);
    expect(kept.contests.individual).toEqual(stored.contests.individual);
  });

  it.each([
    ["settings", TEAM_CONTEST_KEY, (save: SaveData) => withSettings(save, { vibration: false })],
    [
      "individual competition",
      TEAM_CONTEST_KEY,
      (save: SaveData) => withContest(save, "individual", competition("individual")),
    ],
    ["team competition", SAVE_KEY, (save: SaveData) => withContest(save, "team", competition("team"))],
  ])("keeps the %s another window stores before the next try", async (_name, failing, next) => {
    const { memory, backend } = failingFirst(1, failing);
    await saveSave(memory, emptySave());
    const here = await started(backend, { elsewhere: () => saveSave(memory, next(emptySave())) });
    await here.change(soundOff);
    expect(plain(await loadSave(memory))).toEqual(plain(soundOff(next(emptySave()))));
  });

  it("stores a change made between a failed read and a good one on top of what is stored by then", async () => {
    const { memory, backend } = failingFirst(1, SAVE_KEY);
    await saveSave(memory, stored);
    const refused = withSettings(stored, { countVisits: false });
    const here = await started(backend, { paused: [soundOff], onRead: () => saveSave(memory, refused) });
    expect(here.told).toEqual(["stored"]);
    expect(plain(await loadSave(memory))).toEqual(plain(soundOff(refused)));
  });

  it("stores no to counting visits with a change made while no key can be read", async () => {
    const { memory, backend } = failingFirst(Number.POSITIVE_INFINITY, SAVE_KEY, TEAM_CONTEST_KEY, CHALLENGE_KEY);
    const here = await started(backend);
    await here.change(soundOff);
    expect(here.told).toEqual(["stored"]);
    expect((await loadSave(memory)).settings).toMatchObject({ sound: false, countVisits: false });
  });

  it("stores no to counting visits when no save is stored and the choice was out of reach", async () => {
    const { memory, backend, allow } = failingFirst(Number.POSITIVE_INFINITY, SAVE_KEY);
    const here = await started(backend, { early: [soundOff], onRead: allow });
    expect(here.told).toEqual(["stored"]);
    expect((await loadSave(memory)).settings).toMatchObject({ sound: false, countVisits: false });
  });
});

describe("a save written by a later version of the game", () => {
  it("is left in place with the keys beside it, and the change is told as not saved", async () => {
    const backend = memoryBackend();
    const later = [
      [SAVE_KEY, JSON.stringify({ ...emptySave(), schemaVersion: 3 })],
      [TEAM_CONTEST_KEY, "a later team competition"],
      [CHALLENGE_KEY, "a later challenge"],
    ] as const;
    for (const [key, text] of later) void backend.set(key, text);
    const here = await started(backend);
    await here.change(soundOff);
    expect(await Promise.all(later.map(async ([key]) => [key, await backend.get(key)]))).toEqual(later);
    expect(here.told).toEqual(["failed"]);
    expect(here.shown().settings.sound).toBe(false);
  });
});
