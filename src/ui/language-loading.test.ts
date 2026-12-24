import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { textWidth } from "../render/pixel-font";
import type { LanguageChoice, SignFont } from "../storage/save-data";
import { messages as en } from "../text/locales/en";
import { messages as ja } from "../text/locales/ja";
import { messages as pl } from "../text/locales/pl";
import { setTexts, UI_LANGUAGE, UI_TEXT } from "../text/ui-text";
import { loadLanguage, showFirstLanguage, startChoices } from "./language-loading";

// A chunk the browser cannot fetch.
vi.mock("../text/locales/fr", () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});

const page = { documentElement: { lang: "" } };

beforeEach(() => {
  vi.stubGlobal("document", page);
  // A browser has it; Node does not.
  vi.stubGlobal("reportError", () => undefined);
});

afterEach(() => {
  setTexts("pl", pl);
  vi.unstubAllGlobals();
});

describe("loading a language", () => {
  it("changes nothing until it is shown, then changes the texts and the language of the page", async () => {
    const show = await loadLanguage("en");
    expect(UI_TEXT.back).toBe(pl.back);
    show?.();
    expect([UI_TEXT.back, UI_LANGUAGE, page.documentElement.lang]).toEqual([en.back, "en", "en"]);
  });

  it("gives the picture its wide glyphs along with Japanese", async () => {
    const unknown = textWidth("\u3042");
    (await loadLanguage("ja"))?.();
    expect(UI_TEXT.back).toBe(ja.back);
    expect(textWidth("\u3042")).toBeGreaterThan(unknown);
  });

  it("gives nothing to show when the language cannot be fetched, and reports why", async () => {
    const report = vi.fn<(error: unknown) => void>();
    vi.stubGlobal("reportError", report);
    await expect(loadLanguage("fr")).resolves.toBeNull();
    expect(report).toHaveBeenCalledExactlyOnceWith(expect.any(Error));
  });

  it("shows the first of the languages that loads, and tells when none does", async () => {
    await expect(showFirstLanguage(["fr", "en", "pl"])).resolves.toBe(true);
    expect(UI_LANGUAGE).toBe("en");
    await expect(showFirstLanguage(["fr"])).resolves.toBe(false);
    expect(UI_LANGUAGE).toBe("en");
  });
});

/** A wait that never ends: the save is read in time. */
const inTime = () => new Promise<void>(() => undefined);

const saved = (language: LanguageChoice, signFont: SignFont = "pixel") => Promise.resolve({ language, signFont });

describe("what the first screen is drawn by", () => {
  const browser = ["de-DE"];
  const byDefault = { language: "de", signFont: "pixel" };

  it('is what the settings saved, the browser\'s language for "auto"', async () => {
    await expect(startChoices(saved("fi", "system"), browser, inTime)).resolves.toEqual({
      language: "fi",
      signFont: "system",
    });
    await expect(startChoices(saved("auto"), browser, inTime)).resolves.toEqual(byDefault);
  });

  it("is the default when the save cannot be read", async () => {
    await expect(startChoices(Promise.reject(new Error("no storage")), browser, inTime)).resolves.toEqual(byDefault);
  });

  it("is the default when the save takes too long, so the game is not held back", async () => {
    const stuck = new Promise<never>(() => undefined);
    await expect(startChoices(stuck, browser, () => Promise.resolve())).resolves.toEqual(byDefault);
  });
});
