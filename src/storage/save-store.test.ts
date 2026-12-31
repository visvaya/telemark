import { DEFAULT_COMPETITION_SETTINGS } from "../game/competition";
import { startRun } from "../game/competition-run";
import { keptOf } from "../game/contest-save";
import { OWN_HILLS } from "../game/hill-choice";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  beatsRecord,
  emptySave,
  mergedSave,
  parseSave,
  saveTexts,
  withChallenge,
  withContest,
  withJump,
  withSettings,
  type Settings,
} from "./save-data";
import {
  CHALLENGE_KEY,
  SAVE_KEY,
  TEAM_CONTEST_KEY,
  detectBackend,
  loadSave,
  memoryBackend,
  openSave,
  readSave,
  saveSave,
  type StorageBackend,
} from "./save-store";

const NOW = new Date("2026-10-11T10:00:00Z");
/** The volume of the original sounds read from a save that stores `originalVolume`. */
const volume = (originalVolume: unknown) =>
  parseSave(JSON.stringify({ schemaVersion: 2, records: {}, settings: { originalVolume } })).settings.originalVolume;

describe("save data", () => {
  it("keeps the best clean jump per hill", () => {
    let save = emptySave();
    save = withJump(save, "own-1", { distanceM: 80, points: 100, fell: false }, NOW);
    save = withJump(save, "own-1", { distanceM: 75, points: 90, fell: false }, NOW);
    save = withJump(save, "own-1", { distanceM: 95, points: 120, fell: true }, NOW);
    expect(save.records["own-1"]).toEqual({ distanceM: 80, points: 100, dateIso: NOW.toISOString() });
  });

  it("counts as a record only a clean jump with a distance beyond the stored one", () => {
    const best = { distanceM: 80, points: 100, dateIso: NOW.toISOString() };
    expect(beatsRecord({ distanceM: 50, fell: false }, undefined)).toBe(true);
    expect(beatsRecord({ distanceM: 80.5, fell: false }, best)).toBe(true);
    expect(beatsRecord({ distanceM: 80, fell: false }, best)).toBe(false);
    expect(beatsRecord({ distanceM: 95, fell: true }, best)).toBe(false);
    expect(beatsRecord({ distanceM: 95, fell: true }, undefined)).toBe(false);
    expect(beatsRecord({ distanceM: 0, fell: false }, undefined)).toBe(false);
  });

  it("reads back what it writes and ignores broken or foreign data", () => {
    const save = withJump(emptySave(), "original-35", { distanceM: 89.92, points: 128.5, fell: false }, NOW);
    expect(parseSave(JSON.stringify(save))).toEqual(save);
    // The player may have said no to counting visits in a save out of reach.
    const unread = withSettings(emptySave(), { countVisits: false });
    expect(parseSave("not json")).toEqual(unread);
    expect(parseSave(JSON.stringify({ schemaVersion: 99, records: {} }))).toEqual(unread);
    expect(parseSave(JSON.stringify({ schemaVersion: 1, records: { a: { distanceM: "x" } } }))).toEqual(emptySave());
  });

  it("keeps who holds a record, and reads a record without one or with a broken one", () => {
    const save = withJump(emptySave(), "own-1", { distanceM: 80, points: 100, fell: false }, NOW, "K. Morioka");
    expect(save.records["own-1"]?.holder).toBe("K. Morioka");
    expect(parseSave(JSON.stringify(save))).toEqual(save);
    const old = { distanceM: 80, points: 100, dateIso: NOW.toISOString() };
    const broken = { ...old, holder: false };
    const read = parseSave(JSON.stringify({ schemaVersion: 2, records: { a: old, b: broken } }));
    expect(read.records).toEqual({ a: old, b: old });
  });

  it("migrates version 1 saves and keeps their records", () => {
    const v1 = { schemaVersion: 1, records: { "own-1": { distanceM: 80, points: 100, dateIso: NOW.toISOString() } } };
    const save = parseSave(JSON.stringify(v1));
    expect(save.schemaVersion).toBe(2);
    expect(save.records).toEqual(v1.records);
    expect(save.settings).toEqual(DEFAULT_SETTINGS);
  });

  it("stores settings and repairs unknown values", () => {
    const outfit = { pants: 1, sleeves: 2, gloves: 3, helmet: 4, skis: 11 };
    const chosen: Settings = {
      leanControl: "tilt",
      touchArea: "screen",
      vibration: false,
      scenery: "night",
      weather: "snowFog",
      outfit,
      sound: false,
      sensitivity: { mouse: 3, drag: 7, tilt: 9 },
      hillHints: false,
      replays: { recentCount: 10, maxAgeDays: 30, maxSizeKb: 2000, slider: false },
      recordGhost: false,
      pointsRule: "dsj2",
      competition: {
        kind: "team",
        team: { ...DEFAULT_SETTINGS.competition.team, hillIds: ["own-5"], doubleCup: true, watchCpu: true },
        hillIds: ["own-3", "own-5"],
        doubleCup: true,
        players: [true, true, false, false, false, false, false, true],
        cpus: DEFAULT_SETTINGS.competition.cpus.map((_c, i) => ({ on: i % 2 === 0, level: 5, name: `Rywal ${i}` })),
        playerDetails: DEFAULT_SETTINGS.competition.playerDetails.map(() => ({ name: "Bolek", country: null })),
        watchCpu: true,
        disqualification: "fis",
        rivalLanding: "improved",
      },
      turns: { players: [true, false, true, false, false, false, false, false], hillId: "own-7" },
      countVisits: false,
      letterShortcuts: false,
      halfMetreDistances: true,
      soundSet: "original",
      originalVolume: 0,
      ownVolume: 30,
      originalImproved: false,
      language: "ja",
      signFont: "system",
    };
    const save = withSettings(emptySave(), chosen);
    expect(parseSave(JSON.stringify(save)).settings).toEqual(chosen);
    // A save from before the sensitivity was added reads it as the default.
    const older = { ...save, settings: { leanControl: "tilt", vibration: false } };
    expect(parseSave(JSON.stringify(older)).settings.sensitivity).toEqual({ mouse: 5, drag: 5, tilt: 5 });
    expect(parseSave(JSON.stringify(older)).settings.hillHints).toBe(true);
    expect(parseSave(JSON.stringify(older)).settings.touchArea).toBe("zones");
    expect(parseSave(JSON.stringify(older)).settings.weather).toBe("varied");
    expect(parseSave(JSON.stringify(older)).settings.competition).toEqual(DEFAULT_SETTINGS.competition);
    expect(parseSave(JSON.stringify(older)).settings.turns).toEqual(DEFAULT_SETTINGS.turns);
    expect(parseSave(JSON.stringify(older)).settings.countVisits).toBe(true);
    expect(parseSave(JSON.stringify(older)).settings.letterShortcuts).toBe(true);
    expect(parseSave(JSON.stringify(older)).settings.halfMetreDistances).toBe(false);
    expect(parseSave(JSON.stringify(older)).settings.soundSet).toBe("own");
    expect(parseSave(JSON.stringify(older)).settings.originalVolume).toBe(100);
    expect(parseSave(JSON.stringify(older)).settings.ownVolume).toBe(100);
    expect(parseSave(JSON.stringify(older)).settings.originalImproved).toBe(true);
    // The choice stored under the setting's first name is kept.
    const renamed = { ...save, settings: { flightHints: false } };
    expect(parseSave(JSON.stringify(renamed)).settings.hillHints).toBe(false);
    const broken = {
      ...save,
      settings: {
        leanControl: "joystick",
        touchArea: "picture",
        vibration: "yes",
        scenery: "dawn",
        weather: "hail",
        outfit: { pants: 12, skis: 1.5, helmet: "red" },
        sound: "loud",
        replays: { recentCount: 7, maxAgeDays: 0, maxSizeKb: 1e9, slider: "yes" },
        recordGhost: 1,
        countVisits: "no",
        letterShortcuts: "",
        halfMetreDistances: 1,
        soundSet: "midi",
        originalVolume: 101,
        ownVolume: -1,
        originalImproved: 0,
        competition: { hillId: 3, players: "all", cpus: [{ on: "yes", level: 7 }], watchCpu: 0 },
      },
    };
    expect(parseSave(JSON.stringify(broken)).settings).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps team names and colours in the stored settings, with defaults for bad fields", () => {
    const teams = [
      {
        on: true,
        name: "Orły",
        outfit: { pants: 1, sleeves: 2, gloves: 3, helmet: 4, skis: 5 },
        members: [{ control: "player", level: 2, name: "Ala" }],
      },
    ];
    const stored = {
      ...emptySave(),
      settings: {
        ...DEFAULT_SETTINGS,
        competition: { ...DEFAULT_SETTINGS.competition, team: { ...DEFAULT_SETTINGS.competition.team, teams } },
      },
    };
    const read = parseSave(JSON.stringify(stored));
    expect(read.settings.competition.team.teams[0]).toMatchObject({
      name: "Orły",
      outfit: { pants: 1, sleeves: 2, gloves: 3, helmet: 4, skis: 5 },
    });
    expect(read.settings.competition.team.teams[0]?.members[0]).toEqual({ control: "player", level: 2, name: "Ala" });
    const broken = {
      ...stored,
      settings: {
        ...stored.settings,
        competition: {
          ...stored.settings.competition,
          team: {
            ...stored.settings.competition.team,
            teams: [
              {
                name: "  Al@a  ",
                outfit: { pants: 99, sleeves: 2 },
                members: [{ name: "@ \u202e", control: "player" }],
              },
            ],
          },
        },
      },
    };
    const repaired = parseSave(JSON.stringify(broken));
    expect(repaired.settings.competition.team.teams[0]?.name).toBe("Ala");
    expect(repaired.settings.competition.team.teams[0]?.outfit).toEqual({
      pants: 8,
      sleeves: 2,
      gloves: 0,
      helmet: 9,
      skis: 4,
    });
    expect(repaired.settings.competition.team.teams[0]?.members[0]).toEqual({ control: "player", level: 2 });
  });

  it("reads the volume of the original sounds as a whole number from 0 to 100", () => {
    expect(volume(77)).toBe(77);
    expect(volume(-1)).toBe(100);
    expect(volume(55.5)).toBe(100);
    expect(volume("50")).toBe(100);
  });

  it("reads a version 2 save written before the scenery setting existed", () => {
    const older = { schemaVersion: 2, records: {}, settings: { leanControl: "tilt", vibration: false } };
    expect(parseSave(JSON.stringify(older)).settings).toEqual({
      ...DEFAULT_SETTINGS,
      leanControl: "tilt",
      vibration: false,
    });
    // Written before competitions were kept: none is.
    expect(parseSave(JSON.stringify(older)).contests.individual).toBeNull();
  });

  it("keeps a competition, reads a broken one as none, and writes the last one stored", async () => {
    const hill = OWN_HILLS[0];
    const run = hill ? startRun([hill], DEFAULT_COMPETITION_SETTINGS, 3, () => 1, "dsj2") : null;
    if (!run) throw new Error("no run");
    const contest = keptOf(run, "board");
    const save = withContest(emptySave(), "individual", contest);
    expect(parseSave(saveTexts(save).save).contests.individual).toEqual(JSON.parse(JSON.stringify(contest)));
    expect(
      parseSave(JSON.stringify({ ...emptySave(), contest: { ...contest, place: "jump" } })).contests.individual,
    ).toBeNull();
    expect(withContest(save, "individual", contest)).toBe(save);
    const backend = memoryBackend();
    await saveSave(backend, save);
    expect((await saveSave(backend, withContest(save, "individual", null))).contests.individual).toBeNull();
  });

  it("keeps a stored competition it cannot read until a new one replaces it", async () => {
    const unread = { settings: { kind: "of a newer game" } };
    const backend = memoryBackend();
    await backend.set(SAVE_KEY, JSON.stringify({ ...emptySave(), contest: unread }));
    const stored = async (): Promise<unknown> => JSON.parse((await backend.get(SAVE_KEY)) ?? "null");
    const loaded = await loadSave(backend);
    expect(loaded.contests.individual).toBeNull();
    expect(loaded.unreadContests?.individual).toEqual(unread);
    // A save of something else, also by a window that never read it.
    await saveSave(backend, withSettings(loaded, { vibration: false }));
    expect(await stored()).toMatchObject({ contest: unread, settings: { vibration: false } });
    await saveSave(backend, emptySave());
    expect(await stored()).toMatchObject({ contest: unread });
    expect(await stored()).not.toHaveProperty("unreadContests");
    const hill = OWN_HILLS[0];
    const run = hill ? startRun([hill], DEFAULT_COMPETITION_SETTINGS, 3, () => 1, "dsj2") : null;
    if (!run) throw new Error("no run");
    const replaced = await saveSave(backend, withContest(await loadSave(backend), "individual", keptOf(run, "board")));
    expect(replaced.unreadContests).toBeUndefined();
    expect((await loadSave(backend)).contests.individual).not.toBeNull();
    await saveSave(backend, withContest(replaced, "individual", null));
    expect(await stored()).toMatchObject({ contest: null });
  });
});

const putContest = (backend: StorageBackend, contest: unknown) =>
  backend.set(SAVE_KEY, JSON.stringify({ ...emptySave(), contest }));

describe("save store", () => {
  it.each([
    ["ended", null],
    ["advanced", { of: "a newer game", jumps: 2 }],
  ])("never writes back an unread competition another window has since %s", async (_name, newer) => {
    const backend = memoryBackend();
    await putContest(backend, { of: "a newer game", jumps: 1 });
    const window = await loadSave(backend);
    await putContest(backend, newer);
    const written = await saveSave(backend, withSettings(window, { vibration: false }));
    expect(written.unreadContests?.individual).toEqual(newer ?? undefined);
    expect(JSON.parse((await backend.get(SAVE_KEY)) ?? "null")).toMatchObject({ contest: newer });
    // The window that goes on from the write holds what was written, not what it remembered.
    expect(mergedSave(written, window).unreadContests?.individual).toEqual(newer ?? undefined);
  });

  it.each<[string, StorageBackend["get"]]>([
    ["rejects", () => Promise.reject(new Error("read failed"))],
    [
      "throws",
      () => {
        throw new Error("read failed");
      },
    ],
  ])("writes back an unread competition the window holds when the read %s", async (_name, get) => {
    const backend = memoryBackend();
    await putContest(backend, { of: "a newer game" });
    const window = await loadSave(backend);
    const failing: StorageBackend = { ...backend, get };
    const written = await saveSave(failing, withSettings(window, { vibration: false }));
    expect(written.unreadContests?.individual).toEqual({ of: "a newer game" });
    expect(JSON.parse((await backend.get(SAVE_KEY)) ?? "null")).toMatchObject({
      contest: { of: "a newer game" },
      settings: { vibration: false },
    });
  });

  it("round-trips through a backend", async () => {
    const backend = memoryBackend();
    const save = withJump(emptySave(), "own-1", { distanceM: 70, points: 60, fell: false }, NOW);
    await saveSave(backend, save);
    expect(await loadSave(backend)).toEqual(save);
  });

  it("keeps the records another window stored, the better one per hill; the settings are the last written", async () => {
    const backend = memoryBackend();
    const elsewhere = withJump(
      withJump(emptySave(), "own-1", { distanceM: 90, points: 80, fell: false }, NOW),
      "own-2",
      { distanceM: 50, points: 40, fell: false },
      NOW,
    );
    await saveSave(backend, elsewhere);
    // This window never saw those records: it jumped a shorter own-1 and a longer own-2, and changed a setting.
    const here = withSettings(
      withJump(
        withJump(emptySave(), "own-1", { distanceM: 70, points: 60, fell: false }, NOW),
        "own-2",
        { distanceM: 60, points: 50, fell: false },
        NOW,
      ),
      { sound: false },
    );
    const merged = await saveSave(backend, here);
    expect(merged.records["own-1"]?.distanceM).toBe(90);
    expect(merged.records["own-2"]?.distanceM).toBe(60);
    expect(merged.settings.sound).toBe(false);
    expect(await loadSave(backend)).toEqual(merged);
  });

  it("prefers host storage, then localStorage, then memory", async () => {
    const host = new Map<string, string>();
    const hostStore = {
      get: (k: string) => Promise.resolve(host.has(k) ? { key: k, value: host.get(k) } : null),
      set: (k: string, v: string) => {
        host.set(k, v);
        return Promise.resolve();
      },
    };
    const viaHost = detectBackend({ storage: hostStore });
    expect(viaHost.name).toBe("window.storage");
    await viaHost.set(SAVE_KEY, "{}");
    expect(await viaHost.get(SAVE_KEY)).toBe("{}");

    const items = new Map<string, string>();
    const local = {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => void items.set(k, v),
      removeItem: (k: string) => void items.delete(k),
    };
    expect(detectBackend({ localStorage: local }).name).toBe("localStorage");

    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => undefined,
    };
    expect(detectBackend({ localStorage: broken }).name).toBe("memory");
  });
});

const keptOfKind = (kind: "individual" | "team") => {
  const hill = OWN_HILLS[0];
  const run = hill ? startRun([hill], { ...DEFAULT_COMPETITION_SETTINGS, kind }, 3, () => 1, "dsj2") : null;
  if (!run) throw new Error("no run");
  return keptOf(run, "board");
};
const json = async (backend: StorageBackend, key: string): Promise<unknown> =>
  JSON.parse((await backend.get(key)) ?? "null");
const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

const holding = (get: StorageBackend["get"]): StorageBackend => ({ ...memoryBackend(), name: "localStorage", get });
const stored = (countVisits: boolean) => JSON.stringify(withSettings(emptySave(), { countVisits }));
const allowedBy = async (backend: StorageBackend) =>
  (await openSave(backend, () => Promise.resolve())).settings.countVisits;

describe("whether visits may be counted", () => {
  it.each([
    ["the choice to be counted", () => Promise.resolve(stored(true)), true],
    ["the choice not to be", () => Promise.resolve(stored(false)), false],
    ["no save yet", () => Promise.resolve(null), true],
    ["a broken save", () => Promise.resolve("{"), false],
    ["a save of an unknown version", () => Promise.resolve('{"schemaVersion":3}'), false],
    ["a read that fails", () => Promise.reject(new Error("blocked")), false],
  ])("goes by %s", async (_, get, allowed) => {
    expect(await allowedBy(holding(get))).toBe(allowed);
  });

  it("is no when the storage is blocked", async () => {
    expect(await allowedBy(memoryBackend())).toBe(false);
  });
});

describe("the read at the start", () => {
  it.each([
    ["every read succeeds", 0, []],
    ["one read fails once", 1, [100]],
    ["a read goes on failing", Number.POSITIVE_INFINITY, [100, 100]],
  ])("waits between its tries when %s", async (_name, failures, expected) => {
    let left = failures;
    const get = () => {
      if (left === 0) return Promise.resolve(null);
      left -= 1;
      return Promise.reject(new Error("read failed"));
    };
    const waits: number[] = [];
    await openSave(holding(get), (waitMs) => Promise.resolve(void waits.push(waitMs)));
    expect(waits).toEqual(expected);
  });
});

describe("a competition of each kind", () => {
  it("keeps both, the team one under a key released versions leave alone", async () => {
    const backend = memoryBackend();
    const individual = keptOfKind("individual");
    const team = keptOfKind("team");
    await saveSave(backend, withContest(withContest(emptySave(), "individual", individual), "team", team));
    expect(await json(backend, SAVE_KEY)).toMatchObject({ contest: plain(individual) });
    expect(await json(backend, TEAM_CONTEST_KEY)).toEqual(plain(team));
    const loaded = await loadSave(backend);
    expect(plain(loaded.contests)).toEqual(plain({ individual, team }));
    await saveSave(backend, withContest(loaded, "team", null));
    expect(await json(backend, TEAM_CONTEST_KEY)).toBeNull();
    expect(await json(backend, SAVE_KEY)).toMatchObject({ contest: plain(individual) });
  });

  it("moves a team competition a released version kept in the save, which is the newer one", async () => {
    const backend = memoryBackend();
    const released = keptOfKind("team");
    await backend.set(TEAM_CONTEST_KEY, JSON.stringify({ ...released, roundStarted: false, place: "board" }));
    await backend.set(SAVE_KEY, JSON.stringify({ schemaVersion: 2, records: {}, settings: {}, contest: released }));
    const loaded = await loadSave(backend);
    expect(plain(loaded.contests)).toEqual(plain({ individual: null, team: released }));
    await saveSave(backend, loaded);
    expect(await json(backend, SAVE_KEY)).toMatchObject({ contest: null });
    expect(await json(backend, TEAM_CONTEST_KEY)).toEqual(plain(released));
  });

  it("keeps a team competition it cannot read until a new team competition replaces it", async () => {
    const backend = memoryBackend();
    const unread = { of: "a newer game" };
    await backend.set(TEAM_CONTEST_KEY, JSON.stringify(unread));
    const loaded = await loadSave(backend);
    expect(loaded.unreadContests?.team).toEqual(unread);
    const written = await saveSave(backend, withContest(loaded, "individual", keptOfKind("individual")));
    expect(await json(backend, TEAM_CONTEST_KEY)).toEqual(unread);
    await saveSave(backend, withContest(written, "team", keptOfKind("team")));
    expect((await loadSave(backend)).unreadContests).toBeUndefined();
  });
});

const failingFor = (backend: StorageBackend, failed: string): StorageBackend => ({
  ...backend,
  get: (key) => (key === failed ? Promise.reject(new Error("read failed")) : backend.get(key)),
});

describe("a failing read of one of the two keys", () => {
  it.each([
    ["the save", SAVE_KEY],
    ["the team competition", TEAM_CONTEST_KEY],
  ])("leaves an unread team competition in place when the read of %s fails", async (_name, failed) => {
    const backend = memoryBackend();
    const unread = { of: "a newer game" };
    await backend.set(TEAM_CONTEST_KEY, JSON.stringify(unread));
    const window = await loadSave(backend);
    await saveSave(failingFor(backend, failed), withSettings(window, { vibration: false }));
    expect(await json(backend, TEAM_CONTEST_KEY)).toEqual(unread);
  });

  it("does not take an individual competition under the team key for a team one", async () => {
    const backend = memoryBackend();
    const individual = keptOfKind("individual");
    await backend.set(TEAM_CONTEST_KEY, JSON.stringify(individual));
    const loaded = await loadSave(backend);
    expect(loaded.contests.team).toBeNull();
    expect(loaded.unreadContests?.team).toEqual(plain(individual));
  });
});

describe("the daily challenge under its own key", () => {
  const challenge = { key: "k".repeat(43), name: "Ola", days: ["2027-01-15"], pending: null };
  const held = withChallenge(emptySave(), () => challenge);

  it("is not part of the save, which an older game open in another tab writes as a whole", async () => {
    const backend = memoryBackend();
    await saveSave(backend, held);
    expect(await json(backend, SAVE_KEY)).not.toHaveProperty("challenge");
    await backend.set(SAVE_KEY, saveTexts(emptySave()).save);
    expect((await loadSave(backend)).challenge).toEqual(challenge);
  });

  it("comes into a window that reads the storage again", async () => {
    const backend = memoryBackend();
    await saveSave(backend, held);
    expect((await readSave(backend))?.save.challenge).toEqual(challenge);
  });

  it("is read on a device with no save", async () => {
    const backend = memoryBackend();
    await backend.set(CHALLENGE_KEY, JSON.stringify(challenge));
    expect((await loadSave(backend)).challenge).toEqual(challenge);
  });

  it("is left in place when its read fails", async () => {
    const backend = memoryBackend();
    await saveSave(backend, held);
    await saveSave(failingFor(backend, CHALLENGE_KEY), emptySave());
    expect(await json(backend, CHALLENGE_KEY)).toEqual(challenge);
  });
});
