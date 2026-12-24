import { describe, expect, it } from "vitest";
import { detectLanguage, LANGUAGE_IDS, LANGUAGE_NAMES } from "./language";

describe("the languages", () => {
  it("are the ten of the game, each with its own name", () => {
    expect(LANGUAGE_IDS).toEqual(["pl", "en", "de", "nb", "sl", "fi", "fr", "ja", "cs", "sk"]);
    expect(LANGUAGE_IDS.map((id) => LANGUAGE_NAMES[id])).toEqual([
      "Polski",
      "English",
      "Deutsch",
      "Norsk bokmål",
      "Slovenščina",
      "Suomi",
      "Français",
      "日本語",
      "Čeština",
      "Slovenčina",
    ]);
  });

  it("takes the first preferred language the game has, by its primary subtag, in any case", () => {
    expect(detectLanguage(["sv-SE", "de-AT", "pl"])).toBe("de");
    expect(detectLanguage(["JA-jp"])).toBe("ja");
    expect(detectLanguage(["sl", "sk"])).toBe("sl");
  });

  it("reads Norwegian in any of its codes as bokmål", () => {
    expect(["no", "nn-NO", "nb-NO"].map((tag) => detectLanguage([tag]))).toEqual(["nb", "nb", "nb"]);
  });

  it("falls back to English", () => {
    expect(detectLanguage([])).toBe("en");
    expect(detectLanguage(["sv", "nob", ""])).toBe("en");
  });
});
