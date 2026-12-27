import { describe, expect, it, vi } from "vitest";
import { saveSync } from "../ui/save-sync";
import { CONSENT_KEY, CONSENT_TEXT_VERSION, consentStore, parseConsent } from "./consent-store";
import { emptySave, withSettings, type SaveData } from "./save-data";
import { loadSave, memoryBackend, SAVE_KEY, type StorageBackend } from "./save-store";

const NOW = "2026-05-01T10:00:00.000Z";
const NOTHING = { reports: null, visits: null };
const saveWith = (countVisits: boolean) => JSON.stringify(withSettings(emptySave(), { countVisits }));
const given = (allowed: boolean) => ({ allowed, dateIso: NOW, textVersion: CONSENT_TEXT_VERSION });
const carriedRefusal = { allowed: false, dateIso: "", textVersion: 0 };
const older = (allowed: boolean) => ({ allowed, dateIso: NOW, textVersion: CONSENT_TEXT_VERSION - 1 });

async function backendWith(entries: Record<string, string>): Promise<StorageBackend> {
  const backend = memoryBackend();
  await Promise.all(Object.entries(entries).map(([key, value]) => backend.set(key, value)));
  return backend;
}

async function loaded(backend: StorageBackend) {
  const store = consentStore(backend, () => NOW);
  await store.load();
  return store;
}

describe("reading the answers", () => {
  it("has none with nothing stored", () => {
    expect(parseConsent(null, null)).toEqual(NOTHING);
  });

  it("does not take the old default of counting visits for a yes", () => {
    expect(parseConsent(null, saveWith(true))).toEqual(NOTHING);
  });

  it("keeps a refusal to count visits made in an older save, and only that one", () => {
    expect(parseConsent(null, saveWith(false))).toEqual({ reports: null, visits: carriedRefusal });
  });

  it.each(["{", "17", JSON.stringify({ schemaVersion: 99, settings: { countVisits: true } })])(
    "takes the save %s for no answer",
    (save) => {
      expect(parseConsent(null, save)).toEqual(NOTHING);
    },
  );

  it("lets a refusal in the save win over a stored yes: an older release turned the counting off", () => {
    const stored = JSON.stringify({ reports: null, visits: given(true) });
    expect(parseConsent(stored, saveWith(false)).visits).toEqual(carriedRefusal);
  });

  it("keeps the date of a no that the save agrees with", () => {
    const stored = JSON.stringify({ reports: null, visits: given(false) });
    expect(parseConsent(stored, saveWith(false)).visits).toEqual(given(false));
  });

  it.each([
    ["failed to read", undefined],
    ["is broken text", "{"],
    ["is of a later version", JSON.stringify({ schemaVersion: 99, settings: { countVisits: true } })],
  ])("does not count visits after a yes while the save %s: it may hold a refusal", (_, save) => {
    const stored = JSON.stringify({ reports: given(true), visits: given(true) });
    expect(parseConsent(stored, save)).toEqual({ reports: given(true), visits: carriedRefusal });
  });

  it("keeps a no, and a question not answered, while the save cannot be read", () => {
    const refused = JSON.stringify({ visits: given(false) });
    expect(parseConsent(refused, undefined).visits).toEqual(given(false));
    expect(parseConsent(null, undefined)).toEqual(NOTHING);
  });

  it("asks again after a yes to an older text, and keeps a no to it", () => {
    const stored = JSON.stringify({ reports: older(true), visits: older(false) });
    expect(parseConsent(stored, null)).toEqual({ reports: null, visits: older(false) });
  });

  it.each(["{", "null", "[]", JSON.stringify({ reports: { allowed: "yes" }, visits: true })])(
    "takes %s for no answer",
    (stored) => {
      expect(parseConsent(stored, null)).toEqual(NOTHING);
    },
  );

  it("takes an answer without its date or text version for none", () => {
    const stored = JSON.stringify({ reports: { allowed: true }, visits: { allowed: true, dateIso: NOW } });
    expect(parseConsent(stored, null)).toEqual(NOTHING);
  });
});

describe("the store", () => {
  it("knows nothing until the storage is read", async () => {
    const store = consentStore(memoryBackend(), () => NOW);
    expect(store.get()).toBeNull();
    await store.load();
    expect(store.get()).toEqual(NOTHING);
  });

  it("keeps each answer with its date and the version of the text, under a key of its own", async () => {
    const backend = memoryBackend();
    const store = await loaded(backend);
    const heard = vi.fn<() => void>();
    store.subscribe(heard);

    const written = store.answer("reports", true);
    expect(store.get()).toEqual({ reports: given(true), visits: null });
    expect(heard).toHaveBeenCalled();
    await written;

    expect(parseConsent(await backend.get(CONSENT_KEY), null)).toEqual({ reports: given(true), visits: null });
    expect(await backend.get(SAVE_KEY)).toBeNull();
  });

  it("keeps both of two answers given at once", async () => {
    const backend = memoryBackend();
    const store = await loaded(backend);
    await Promise.all([store.answer("reports", false), store.answer("visits", true)]);
    const both = { reports: given(false), visits: given(true) };
    expect(store.get()).toEqual(both);
    expect((await loaded(backend)).get()).toEqual(both);
  });

  it("never shows an answer that was taken back since, while the writes catch up", async () => {
    const store = await loaded(memoryBackend());
    const seen: (boolean | undefined)[] = [];
    store.subscribe(() => seen.push(store.get()?.reports?.allowed));
    await Promise.all([store.answer("reports", true), store.answer("reports", false)]);
    expect(seen.slice(seen.indexOf(false))).not.toContain(true);
    expect(store.get()?.reports?.allowed).toBe(false);
  });

  it("takes in what another window answered", async () => {
    const backend = memoryBackend();
    const [here, there] = [await loaded(backend), await loaded(backend)];
    await here.answer("reports", true);
    await there.answer("reports", false);
    await here.load();
    expect(here.get()?.reports?.allowed).toBe(false);
    await here.answer("visits", true);
    expect(here.get()?.reports?.allowed).toBe(false);
  });

  it("holds an answer for the visit when it cannot be stored", async () => {
    const backend: StorageBackend = { ...memoryBackend(), set: () => Promise.reject(new Error("full")) };
    const store = await loaded(backend);
    await store.answer("reports", false);
    await store.load();
    expect(store.get()?.reports).toEqual(given(false));
  });

  it("stores no refusal for a save it could not read, or took from a save", async () => {
    const yes = JSON.stringify({ reports: null, visits: given(true) });
    const inner = await backendWith({ [CONSENT_KEY]: yes });
    const get = (key: string) => (key === SAVE_KEY ? Promise.reject(new Error("read failed")) : inner.get(key));
    const unread = await loaded({ ...inner, get });
    expect(unread.get()?.visits?.allowed).toBe(false);
    await unread.answer("reports", false);
    expect(unread.get()?.visits?.allowed).toBe(false);
    expect(parseConsent(await inner.get(CONSENT_KEY), null)).toEqual({ reports: given(false), visits: given(true) });

    await inner.set(SAVE_KEY, saveWith(false));
    const refused = await loaded(inner);
    await refused.answer("reports", true);
    expect(refused.get()?.visits).toEqual(carriedRefusal);
    expect(parseConsent(await inner.get(CONSENT_KEY), null)).toEqual({ reports: given(true), visits: given(true) });
  });

  it("takes a storage that fails to read for no answer", async () => {
    const backend: StorageBackend = { ...memoryBackend(), get: () => Promise.reject(new Error("blocked")) };
    expect((await loaded(backend)).get()).toEqual(NOTHING);
  });
});

const LATER = "2026-05-02T10:00:00.000Z";
const later = (allowed: boolean) => JSON.stringify({ reports: { ...given(allowed), dateIso: LATER } });

describe("an answer not stored yet", () => {
  it("gives way to a newer one stored meanwhile", async () => {
    const inner = memoryBackend();
    const store = await loaded({ ...inner, set: () => Promise.reject(new Error("full")) });
    await store.answer("reports", false);
    await inner.set(CONSENT_KEY, later(true));
    await store.load();
    expect(store.get()?.reports?.allowed).toBe(true);
  });

  it("is not written over a newer one stored meanwhile", async () => {
    const backend = memoryBackend();
    const store = await loaded(backend);
    await backend.set(CONSENT_KEY, later(false));
    await store.answer("reports", true);
    expect(await backend.get(CONSENT_KEY)).toBe(later(false));
    expect(store.get()?.reports?.allowed).toBe(false);
  });

  it("takes back a yes dated ahead, as a clock set wrong leaves it", async () => {
    const backend = await backendWith({ [CONSENT_KEY]: later(true) });
    const store = await loaded(backend);
    await store.answer("reports", false);
    expect((await loaded(backend)).get()?.reports?.allowed).toBe(false);
  });
});

const hearing = async (backend: StorageBackend) => {
  const store = await loaded(backend);
  const heard = vi.fn<(topic: string, allowed: boolean) => void>();
  store.onAnswer(heard);
  return { store, heard };
};

describe("who keeps the answers elsewhere", () => {
  it("hears a yes once it is stored", async () => {
    const backend = memoryBackend();
    const { store, heard } = await hearing(backend);
    const written = store.answer("visits", true);
    expect(heard).not.toHaveBeenCalled();
    await written;
    expect(heard.mock.calls).toEqual([["visits", true]]);
  });

  it("hears no yes that could not be stored, and every no at once", async () => {
    const { store, heard } = await hearing({ ...memoryBackend(), set: () => Promise.reject(new Error("full")) });
    await store.answer("visits", true);
    expect(heard).not.toHaveBeenCalled();
    void store.answer("visits", false);
    expect(heard.mock.calls).toEqual([["visits", false]]);
  });

  it("hears no yes that was taken back before it was stored", async () => {
    const { store, heard } = await hearing(memoryBackend());
    await Promise.all([store.answer("visits", true), store.answer("visits", false)]);
    expect(heard.mock.calls).toEqual([["visits", false]]);
  });
});

describe("a broken save", () => {
  it("gives no consent, and no later change of a setting turns it into one", async () => {
    const backend = await backendWith({ [SAVE_KEY]: "{" });
    let save: SaveData = emptySave();
    const sync = saveSync(backend, (update) => (save = update(save)));
    // A setting changed while the broken save is still being read.
    sync.update({ next: (now) => withSettings(now, { sound: false }), onStored: () => undefined });
    expect((await loaded(backend)).get()).toEqual(NOTHING);
    sync.loaded(await loadSave(backend));
    await vi.waitFor(async () => expect(await backend.get(SAVE_KEY)).not.toBe("{"));

    const after = (await loaded(backend)).get();
    expect(after?.reports).toBeNull();
    expect(after?.visits?.allowed ?? false).toBe(false);
  });
});
