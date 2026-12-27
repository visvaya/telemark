import { describe, expect, it, vi } from "vitest";
import { consentStore } from "../storage/consent-store";
import { memoryBackend } from "../storage/save-store";
import { errorWatch, type SeenError } from "./error-watch";
import { reportErrors } from "./reporter";

const settled = () => new Promise((done) => setTimeout(done));

async function reporting() {
  const page = new EventTarget();
  const watch = errorWatch(page, () => 0);
  const consent = consentStore(memoryBackend(), () => "2026-05-01T10:00:00.000Z");
  await consent.load();
  const send = vi.fn<(seen: SeenError) => void>();
  const load = vi.fn<() => Promise<typeof send>>(() => Promise.resolve(send));
  const fail = (message: string) =>
    page.dispatchEvent(Object.assign(new Event("error"), { error: new Error(message) }));
  const start = () => reportErrors(watch, consent, load);
  const sent = () => send.mock.calls.map(([seen]) => seen.error.message);
  return { consent, load, sent, fail, start };
}

describe("the reports", () => {
  it("load nothing and send nothing before the answer", async () => {
    const { load, fail, start } = await reporting();
    fail("before");
    start();
    fail("after");
    await settled();
    expect(load).not.toHaveBeenCalled();
  });

  it("send what was kept once the player agrees, and what comes later", async () => {
    const { consent, load, sent, fail, start } = await reporting();
    fail("before");
    start();
    await consent.answer("reports", true);
    fail("after");
    await settled();
    expect(sent()).toEqual(["before", "after"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("load nothing for a yes with no error to report", async () => {
    const { consent, load, start } = await reporting();
    start();
    await consent.answer("reports", true);
    await settled();
    expect(load).not.toHaveBeenCalled();
  });

  it("drop what was kept at a no, also when the player agrees later", async () => {
    const { consent, load, sent, fail, start } = await reporting();
    start();
    fail("before");
    await consent.answer("reports", false);
    fail("refused");
    await consent.answer("reports", true);
    await settled();
    expect(load).not.toHaveBeenCalled();
    fail("agreed");
    await settled();
    expect(sent()).toEqual(["agreed"]);
  });

  it("try to load the sender again after it could not be loaded, without failing themselves", async () => {
    const { consent, load, sent, fail, start } = await reporting();
    load.mockRejectedValueOnce(new Error("offline"));
    await consent.answer("reports", true);
    start();
    fail("lost");
    await settled();
    fail("sent");
    await settled();
    expect(sent()).toEqual(["sent"]);
  });

  it("stop trying to load the sender after a few failures, for as long as the page is open", async () => {
    const { consent, load, fail, start } = await reporting();
    load.mockRejectedValue(new Error("gone"));
    await consent.answer("reports", true);
    start();
    for (const attempt of ["a", "b", "c", "d", "e"]) {
      fail(attempt);
      // oxlint-disable-next-line no-await-in-loop -- each attempt must have failed before the next error
      await settled();
    }
    expect(load).toHaveBeenCalledTimes(3);
  });
});
