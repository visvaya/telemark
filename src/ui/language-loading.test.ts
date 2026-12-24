import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { textWidth } from "../render/pixel-font";
import { messages as en } from "../text/locales/en";
import { messages as ja } from "../text/locales/ja";
import { messages as pl } from "../text/locales/pl";
import { setTexts, UI_LANGUAGE, UI_TEXT } from "../text/ui-text";
import { loadLanguage, showFirstLanguage } from "./language-loading";

// A chunk the browser cannot fetch.
vi.mock("../text/locales/fr", () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});

const page = { documentElement: { lang: "" } };

beforeEach(() => {
  vi.stubGlobal("document", page);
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

  it("gives nothing to show when the language cannot be fetched", async () => {
    await expect(loadLanguage("fr")).resolves.toBeNull();
  });

  it("shows the first of the languages that loads, and tells when none does", async () => {
    await expect(showFirstLanguage(["fr", "en", "pl"])).resolves.toBe(true);
    expect(UI_LANGUAGE).toBe("en");
    await expect(showFirstLanguage(["fr"])).resolves.toBe(false);
    expect(UI_LANGUAGE).toBe("en");
  });
});
