import { describe, expect, it } from "vitest";
import { emptySave, type SaveData } from "../storage/save-data";
import { SAVE_KEY, loadSave, memoryBackend } from "../storage/save-store";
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
