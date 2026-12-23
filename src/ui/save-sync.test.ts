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
    expect(next.unreadContest).toBeUndefined();
  });
});
