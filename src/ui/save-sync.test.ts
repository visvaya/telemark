import { describe, expect, it } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS } from "../game/competition";
import { startRun } from "../game/competition-run";
import { keptOf } from "../game/contest-save";
import { OWN_HILLS } from "../game/hill-choice";
import { emptySave, withContest, type SaveData } from "../storage/save-data";
import { SAVE_KEY, TEAM_CONTEST_KEY, loadSave, memoryBackend, saveSave } from "../storage/save-store";
import { saveSync } from "./save-sync";

describe("reading the save another window stored", () => {
  it.each([
    ["with no write under way", false],
    ["while this window is storing", true],
  ])("forgets an unread competition that window ended, %s", async (_name, storing) => {
    const backend = memoryBackend();
    const put = (contest: unknown) => backend.set(SAVE_KEY, JSON.stringify({ ...emptySave(), contest }));
    await put({ of: "a newer game" });
    const window = await loadSave(backend);
    await put(null);
    const next = await new Promise<SaveData>((resolve) => {
      const sync = saveSync(backend, (update) => resolve(update(window)));
      if (storing) sync.saving();
      sync.refresh();
    });
    expect(next.unreadContests).toBeUndefined();
  });

  it("does not bring back an unread competition this window dropped after the read began", async () => {
    const backend = memoryBackend();
    await backend.set(SAVE_KEY, JSON.stringify({ ...emptySave(), contest: { of: "a newer game" } }));
    const next = await new Promise<SaveData>((resolve) => {
      // The window has stored a save without it since, which the read under way does not show.
      const sync = saveSync(backend, (update) => resolve(update(emptySave())));
      sync.refresh();
      sync.saving()(true);
    });
    expect(next.unreadContests).toBeUndefined();
  });

  it("brings back an unread competition only of the kinds this window still holds unread", async () => {
    const backend = memoryBackend();
    await backend.set(SAVE_KEY, JSON.stringify({ ...emptySave(), contest: { of: "a newer game" } }));
    await backend.set(TEAM_CONTEST_KEY, JSON.stringify({ of: "a newer game too" }));
    const window = await loadSave(backend);
    const next = await new Promise<SaveData>((resolve) => {
      // The window has dropped the individual one since the read began; the team one it still holds.
      const unreadContests = { team: window.unreadContests?.team };
      const sync = saveSync(backend, (update) => resolve(update({ ...window, unreadContests })));
      sync.refresh();
      sync.saving()(true);
    });
    expect(next.unreadContests).toEqual({ team: { of: "a newer game too" } });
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
