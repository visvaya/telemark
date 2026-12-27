import { describe, expect, it, vi } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS } from "../game/competition";
import { startRun } from "../game/competition-run";
import { keptOf } from "../game/contest-save";
import { OWN_HILLS } from "../game/hill-choice";
import { BorlandRandom } from "../sim/borland-random";
import { withKey } from "../storage/challenge-save";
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

/** Lets the reads, writes and notices under way finish. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

/** A window holding `held`, as after its first read; `change` changes a setting, which begins a write. */
function windowHolding(backend: StorageBackend, held: SaveData) {
  let shown = emptySave();
  const sync = saveSync(
    backend,
    (update) => {
      shown = update(shown);
    },
    () => undefined,
  );
  sync.loaded(held, true);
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
    const next = await new Promise<SaveData>((resolve) => {
      saveSync(
        backend,
        (update) => resolve(update(held)),
        () => undefined,
      ).refresh();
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
    const sync = saveSync(
      backend,
      (update) => {
        window = update(window);
      },
      () => undefined,
    );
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
    const sync = saveSync(
      backend,
      (update) => {
        window = update(window);
      },
      () => undefined,
    );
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
    sync.loaded(read, true);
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
    sync.loaded(read, true);
    await settled();
    const both = { settings: { sound: false, vibration: true }, contests: { individual: begun } };
    expect(await loadSave(backend)).toMatchObject(both);
    expect(shown()).toMatchObject(both);
  });

  it("stores an early change with the save read at startup when storage cannot be read for the write", async () => {
    const { backend } = await windowOverStored();
    const read = await loadSave(backend);
    const blocked = { ...backend, get: () => Promise.reject(new Error("blocked")) };
    const sync = saveSync(
      blocked,
      () => undefined,
      () => undefined,
    );
    sync.update(soundOff);
    sync.loaded(read, true);
    await settled();
    expect(await loadSave(backend)).toMatchObject({
      settings: { sound: false, vibration: false },
      records: { "own-3": { holder: "A" } },
    });
  });

  it("stores no permission to count visits when the save it changes is broken", async () => {
    const backend = memoryBackend();
    await backend.set(SAVE_KEY, "{");
    const sync = saveSync(
      backend,
      () => undefined,
      () => undefined,
    );
    sync.update({ next: (save) => withSettings(save, { sound: false }), onStored: () => undefined });
    sync.loaded(await loadSave(backend), true);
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
    sync.loaded(read, true);
    await settled();
    expect(shown()).toBe(read);
    expect(writes).toEqual(["unchanged"]);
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

/** A storage kept by a host or the browser, unlike the memory one, whose reads of `keys` fail once when `fail` says. */
function failingOnce(name = "localStorage") {
  const memory = memoryBackend();
  const waiting = new Set<string>();
  const backend: StorageBackend = {
    ...memory,
    name,
    get: (key) => (waiting.delete(key) ? Promise.reject(new Error("read failed")) : memory.get(key)),
  };
  const fail = (...keys: string[]) => keys.forEach((key) => waiting.add(key));
  return { memory, backend, fail };
}

/** A window over the storage, started as the game starts one, with `early` changed while the save was being read. */
async function started(backend: StorageBackend, ...early: ((save: SaveData) => SaveData)[]) {
  let shown = emptySave();
  let failed = false;
  const sync = saveSync(
    backend,
    (update) => {
      shown = update(shown);
    },
    (now) => {
      failed = now;
    },
  );
  const told: RecordWrite[] = [];
  const onStored = (write: RecordWrite) => told.push(write);
  for (const next of early) sync.update({ next, onStored });
  const { save, complete } = await openSave(backend);
  sync.loaded(save, complete);
  await settled();
  const change = async (next: (save: SaveData) => SaveData) => {
    sync.update({ next, onStored });
    await settled();
  };
  return { sync, change, told, shown: () => shown, failed: () => failed };
}

const soundOff = (save: SaveData) => withSettings(save, { sound: false });
const choose = (countVisits: boolean) => (save: SaveData) => withSettings(save, { countVisits });
const KEYS = [SAVE_KEY, TEAM_CONTEST_KEY, CHALLENGE_KEY];

/** `failingOnce`, which also refuses every write while `refuse(true)`. */
function faulty(name?: string) {
  const storage = failingOnce(name);
  let full = false;
  const set = (key: string, value: string) =>
    full ? Promise.reject(new Error("The storage is full")) : storage.backend.set(key, value);
  const refuse = (on: boolean) => {
    full = on;
  };
  return { ...storage, backend: { ...storage.backend, set }, refuse };
}

describe("a window whose read of the stored save failed", () => {
  const [hill] = OWN_HILLS;
  const competition = (kind: "individual" | "team") => {
    const run = hill ? startRun([hill], { ...DEFAULT_COMPETITION_SETTINGS, kind }, 3, () => 1, "dsj2") : null;
    if (!run) throw new Error("no run");
    return keptOf(run, "board");
  };
  const individual = competition("individual");
  const team = competition("team");
  const challenge = { key: "k".repeat(43), name: "Ola", days: ["2027-01-15"], pending: null };
  const jump = { distanceM: 30, points: 40, fell: false };
  const stored = [
    (save: SaveData) => withSettings(save, { vibration: false }),
    (save: SaveData) => withJump(save, "own-3", jump, new Date(0), "A"),
    (save: SaveData) => withContest(save, "individual", individual),
    (save: SaveData) => withContest(save, "team", team),
    (save: SaveData) => withChallenge(save, () => challenge),
  ].reduce((save, next) => next(save), emptySave());
  const kept = soundOff(stored);

  async function overStored() {
    const storage = failingOnce();
    await saveSave(storage.backend, stored);
    return storage;
  }

  it.each([
    ["the save", [SAVE_KEY]],
    ["the team competition", [TEAM_CONTEST_KEY]],
    ["every key", [SAVE_KEY, TEAM_CONTEST_KEY, CHALLENGE_KEY]],
  ])("keeps what is stored when the first read of %s failed", async (_name, keys) => {
    const { backend, fail } = await overStored();
    fail(...keys);
    const here = await started(backend);
    await here.change(soundOff);
    expect(await loadSave(backend)).toEqual(kept);
    expect(here.shown()).toEqual(kept);
  });

  it("keeps the stored key of the daily challenge", async () => {
    const { backend, fail } = await overStored();
    fail(CHALLENGE_KEY);
    const here = await started(backend);
    await here.change((save) => withChallenge(save, (held) => ({ ...withKey(held, "n".repeat(43)), name: "Ela" })));
    expect((await loadSave(backend)).challenge).toEqual({ ...challenge, name: "Ela" });
  });

  it.each([
    ["made while the save was being read", true],
    ["made after it", false],
  ])("stores a refused change %s with the next one", async (_name, early) => {
    const { backend, fail } = await overStored();
    let full = true;
    const set = (key: string, value: string) =>
      full ? Promise.reject(new Error("The storage is full")) : backend.set(key, value);
    fail(SAVE_KEY);
    const here = await started({ ...backend, set }, ...(early ? [soundOff] : []));
    if (!early) await here.change(soundOff);
    full = false;
    await here.change((save) => withSettings(save, { hillHints: false }));
    expect(here.told).toEqual(["failed", "stored"]);
    expect((await loadSave(backend)).settings).toEqual({ ...kept.settings, hillHints: false });
  });

  it.each([
    ["nothing is stored", null],
    ["the host fails for a key never written", "read failed"],
  ])("stores no permission to count visits when %s", async (_name, missing) => {
    const { backend, fail } = failingOnce(missing === null ? "localStorage" : "window.storage");
    const get = async (key: string) => {
      const value = await backend.get(key);
      if (value === null && missing !== null) throw new Error(missing);
      return value;
    };
    fail(SAVE_KEY);
    const here = await started({ ...backend, get });
    await here.change(soundOff);
    await here.change((save) => withSettings(save, { vibration: false }));
    const settings = { sound: false, vibration: false, countVisits: false };
    expect((await loadSave(backend)).settings).toMatchObject(settings);
  });

  it("does not make a stored change again over a later one of another window", async () => {
    const { backend } = failingOnce();
    await saveSave(backend, emptySave());
    // A read of the team competition's key that always fails keeps this window from writing its whole save.
    const get = (key: string) =>
      key === TEAM_CONTEST_KEY ? Promise.reject(new Error("no such key")) : backend.get(key);
    const here = await started({ ...backend, get });
    await here.change(soundOff);
    await saveSave(backend, emptySave());
    await here.change((save) => withSettings(save, { vibration: false }));
    expect((await loadSave(backend)).settings).toMatchObject({ sound: true, vibration: false });
  });

  it("writes its whole save again once a read has succeeded", async () => {
    const { backend, fail } = await overStored();
    fail(SAVE_KEY);
    const here = await started(backend);
    here.sync.refresh();
    await settled();
    await backend.set(SAVE_KEY, "{");
    await here.change(soundOff);
    expect((await loadSave(backend)).settings).toEqual(kept.settings);
  });

  it.each([
    ["every read after it succeeds", []],
    ["the team competition's key cannot be read", [TEAM_CONTEST_KEY]],
  ])("does not replay a refused yes over the stored no it has shown since, when %s", async (_name, keys) => {
    const { backend, fail, refuse } = faulty();
    await saveSave(backend, choose(false)(emptySave()));
    const here = await started(backend);
    refuse(true);
    await here.change(choose(true));
    refuse(false);
    fail(...keys);
    here.sync.refresh();
    await settled();
    expect(here.shown().settings.countVisits).toBe(false);
    fail(SAVE_KEY);
    here.sync.refresh();
    await settled();
    await here.change(soundOff);
    expect((await loadSave(backend)).settings).toMatchObject({ sound: false, countVisits: false });
  });

  it("stores a refused record with the next whole write after a refresh", async () => {
    const { backend, refuse } = faulty();
    const here = await started(backend);
    refuse(true);
    await here.change((save) => withJump(save, "own-3", jump, new Date(0), "A"));
    refuse(false);
    here.sync.refresh();
    await settled();
    await here.change(soundOff);
    expect((await loadSave(backend)).records["own-3"]?.holder).toBe("A");
  });

  it("stores a refused team competition after a refresh that could not read its key", async () => {
    const { backend, refuse } = faulty("window.storage");
    // A host that fails for a key never written.
    const get = async (key: string) => {
      const value = await backend.get(key);
      if (value === null) throw new Error("no such key");
      return value;
    };
    const here = await started({ ...backend, get });
    await here.change(soundOff);
    refuse(true);
    await here.change((save) => withContest(save, "team", team));
    refuse(false);
    here.sync.refresh();
    await settled();
    await here.change((save) => withSettings(save, { vibration: false }));
    expect(JSON.stringify((await loadSave(backend)).contests.team)).toBe(JSON.stringify(team));
  });

  it("stays behind after a failed refresh during the startup read", async () => {
    const { backend, fail } = await overStored();
    let shown = emptySave();
    const sync = saveSync(
      backend,
      (update) => {
        shown = update(shown);
      },
      () => undefined,
    );
    const { save, complete } = await openSave(backend);
    await saveSave(backend, choose(false)(stored));
    fail(SAVE_KEY);
    sync.refresh();
    await settled();
    sync.loaded(save, complete);
    sync.update({ next: soundOff, onStored: () => undefined });
    await settled();
    expect((await loadSave(backend)).settings).toMatchObject({ sound: false, countVisits: false });
    expect(shown.settings.countVisits).toBe(false);
  });

  it("writes nothing to the browser's storage while the save cannot be read", async () => {
    const { backend, fail } = await overStored();
    fail(...KEYS);
    const here = await started(backend);
    fail(SAVE_KEY);
    await here.change(soundOff);
    expect(here.told).toEqual(["failed"]);
    expect(await loadSave(backend)).toEqual(stored);
    await here.change((save) => withSettings(save, { hillHints: false }));
    expect(await loadSave(backend)).toEqual(withSettings(kept, { hillHints: false }));
  });

  it("keeps the team competition a host's storage can read when the save's read fails again", async () => {
    const { backend, fail } = faulty("window.storage");
    await saveSave(backend, stored);
    fail(...KEYS);
    const here = await started(backend);
    fail(SAVE_KEY);
    await here.change(soundOff);
    expect(here.told).toEqual(["stored"]);
    expect((await loadSave(backend)).contests.team).toEqual(stored.contests.team);
  });

  it("keeps a no to counting visits that another window stored before a failed read", async () => {
    const { backend, fail } = await overStored();
    const here = await started(backend);
    await saveSave(backend, withSettings(stored, { countVisits: false }));
    fail(SAVE_KEY);
    here.sync.refresh();
    await settled();
    await here.change(soundOff);
    expect((await loadSave(backend)).settings).toMatchObject({ sound: false, countVisits: false });
  });
});

describe("saying that a change could not be saved", () => {
  it("ends once a later write has stored everything", async () => {
    const { backend, refuse } = faulty();
    const here = await started(backend);
    refuse(true);
    await here.change(soundOff);
    expect(here.failed()).toBe(true);
    refuse(false);
    await here.change((save) => withSettings(save, { vibration: false }));
    expect(here.failed()).toBe(false);
  });

  it("goes on while an earlier write succeeds after a later one was refused", async () => {
    const memory = memoryBackend();
    const first = Promise.withResolvers<undefined>();
    let writes = 0;
    const set = async (key: string, value: string) => {
      if (key === SAVE_KEY) {
        writes += 1;
        if (writes > 1) throw new Error("The storage is full");
        await first.promise;
      }
      return memory.set(key, value);
    };
    const here = await started({ ...memory, set });
    await here.change(soundOff);
    await here.change((save) => withSettings(save, { vibration: false }));
    first.resolve(undefined);
    await settled();
    expect(here.told).toEqual(["failed", "stored"]);
    expect(here.failed()).toBe(true);
  });
});

const SESSIONS = 300;
const STEPS = 12;

/**
 * One window through failed reads, refused writes, refreshes and another window's writes, drawn from the seed; gives
 * back the steps that turned a stored no to counting visits into yes with no yes chosen or on the screen.
 */
async function turnedToYes(seed: number): Promise<string[]> {
  const random = new BorlandRandom(seed * 7919);
  const oneIn = (n: number) => random.below(n) === 0;
  const { memory, backend, fail, refuse } = faulty(oneIn(2) ? "localStorage" : "window.storage");
  const allowed = async () => (await loadSave(memory)).settings.countVisits;
  const elsewhere = async () => saveSave(memory, choose(false)(await loadSave(memory)));
  const breakSome = () => {
    fail(...KEYS.filter(() => oneIn(4)));
    refuse(oneIn(3));
  };
  const changes = [
    choose(true),
    choose(false),
    (save: SaveData) => withSettings(save, { sound: !save.settings.sound }),
  ];
  const broken: string[] = [];
  await saveSave(memory, choose(oneIn(3))(emptySave()));

  let shown = emptySave();
  const sync = saveSync(
    backend,
    (update) => {
      shown = update(shown);
    },
    () => undefined,
  );
  const change = (which: number) => {
    const next = changes[which];
    if (next) sync.update({ next, onStored: () => undefined });
  };
  breakSome();
  const early = oneIn(2) ? random.below(changes.length) : null;
  if (early !== null) change(early);
  const { save, complete } = await openSave(backend);
  if (oneIn(3)) await elsewhere();
  breakSome();
  if (oneIn(3)) sync.refresh();
  await settled();
  const beforeLoad = await allowed();
  sync.loaded(save, complete);
  await settled();
  if (!beforeLoad && (await allowed()) && early !== 0 && !save.settings.countVisits)
    broken.push(`seed ${seed} at the start`);

  const from = async (step: number): Promise<string[]> => {
    if (step === STEPS) return broken;
    breakSome();
    // Refreshes come more often than one change: a defect here needs two of them between a refusal and a write.
    const which = random.below(changes.length + 4);
    const before = await allowed();
    const seen = shown.settings.countVisits;
    if (which < changes.length) change(which);
    else if (which === changes.length) await elsewhere();
    else sync.refresh();
    await settled();
    if (!before && (await allowed()) && which !== 0 && !seen) broken.push(`seed ${seed} at step ${step}`);
    return from(step + 1);
  };
  return from(0);
}

describe("the choice not to count visits", () => {
  it("turns to yes only when the player chose it or saw it on", async () => {
    const sessions = Array.from({ length: SESSIONS }, (_, index) => turnedToYes(index + 1));
    expect((await Promise.all(sessions)).flat()).toEqual([]);
  });
});

describe("a save written by a later version of the game", () => {
  const later = JSON.stringify({ ...emptySave(), schemaVersion: 3 });

  it("is left in place, and the change is told as not saved", async () => {
    const { backend } = failingOnce();
    await backend.set(SAVE_KEY, later);
    const here = await started(backend);
    await here.change(soundOff);
    expect(await backend.get(SAVE_KEY)).toBe(later);
    expect(here.told).toEqual(["failed"]);
    expect(here.shown().settings.sound).toBe(false);
  });
});
